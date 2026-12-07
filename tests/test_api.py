from __future__ import annotations

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from agent.api.app import app


@pytest.fixture(scope="module")
def client() -> Iterator[TestClient]:
    # Entering the lifespan keeps the async SQLite checkpointer on one event loop.
    with TestClient(app) as test_client:
        yield test_client


def test_health(client: TestClient) -> None:
    r = client.get("/health")
    assert r.status_code == 200 and r.json()["status"] == "ok"


def test_analyze_interrupt_approve_flow(client: TestClient) -> None:
    r = client.post(
        "/analyze",
        json={
            "job_description": "Python Engineer\nRequired: Python, FastAPI",
            "resume_text": "Jane\nSkills\nPython, FastAPI, Docker\nExperience\nAcme",
        },
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["interrupted"] is True
    assert body["approval_status"] == "pending"
    assert body["requirements"]["required_skills"]
    assert body["match"]["matched_skills"]
    assert body["generation"]["resume_markdown"]
    trace_id = body["trace_id"]

    tr = client.get(f"/trace/{trace_id}")
    assert tr.status_code == 200
    assert tr.json()["trace_id"] == trace_id
    assert tr.json()["next"] == ["HumanInTheLoopApproval"]
    assert tr.json()["status"] == "pending"
    assert any(event["event"] == "analyze_start" for event in tr.json()["events"])

    # no final artifact before approval
    f_before = client.get(f"/finalize/{trace_id}")
    assert f_before.status_code == 409

    ap = client.post(
        "/approve", json={"trace_id": trace_id, "approved": True, "reviewer": "tester"}
    )
    assert ap.status_code == 200, ap.text
    assert ap.json()["approval_status"] == "approved"
    assert ap.json()["interrupted"] is False

    f_after = client.get(f"/finalize/{trace_id}")
    assert f_after.status_code == 200
    assert f_after.headers["content-type"] == "application/pdf"
    assert f_after.content.startswith(b"%PDF")

    artifact_id = f_after.headers["x-artifact-id"]
    stored = client.get(f"/artifacts/{artifact_id}")
    assert stored.status_code == 200
    assert stored.content == f_after.content

    # layout choices are re-render options, not new approvals
    styled = client.get(f"/finalize/{trace_id}?font=crimson-text&template=academic&scale=10.5")
    assert styled.status_code == 200, styled.text
    assert styled.content.startswith(b"%PDF")

    bad_font = client.get(f"/finalize/{trace_id}?font=comic-sans")
    assert bad_font.status_code == 400
    bad_scale = client.get(f"/finalize/{trace_id}?scale=20")
    assert bad_scale.status_code == 422

    # no pending approval after completion
    again = client.post("/approve", json={"trace_id": trace_id, "approved": True})
    assert again.status_code == 409


def test_session_snapshot_crud(client: TestClient) -> None:
    session_id = "test-session-1"
    payload = {
        "title": "Anthropic — Staff AI Engineer",
        "company": "Anthropic",
        "role": "Staff AI Engineer",
        "trace_id": None,
        "snapshot": {"id": session_id, "phase": "review", "diffs": []},
    }
    created = client.put(f"/sessions/{session_id}", json=payload)
    assert created.status_code == 200, created.text
    assert created.json()["snapshot"] == payload["snapshot"]

    fetched = client.get(f"/sessions/{session_id}")
    assert fetched.status_code == 200
    assert fetched.json()["title"] == payload["title"]

    listed = client.get("/sessions")
    assert listed.status_code == 200
    assert session_id in {record["id"] for record in listed.json()}

    deleted = client.delete(f"/sessions/{session_id}")
    assert deleted.status_code == 200
    assert deleted.json() == {"deleted": True}
    assert client.get(f"/sessions/{session_id}").status_code == 404


def test_invalid_session_id_is_rejected(client: TestClient) -> None:
    assert client.put("/sessions/bad id", json={"snapshot": {}}).status_code == 422
    assert client.delete("/sessions/bad id").status_code == 422


def test_analyze_requires_job(client: TestClient) -> None:
    r = client.post("/analyze", json={"resume_text": "x"})
    assert r.status_code == 422


def test_invalid_trace_id_is_rejected(client: TestClient) -> None:
    assert client.get("/trace/bad%20id").status_code == 422
    r = client.post("/approve", json={"trace_id": "bad id", "approved": True})
    assert r.status_code == 422


def test_api_key_required_when_configured(monkeypatch, client: TestClient) -> None:
    monkeypatch.setenv("APP_API_KEY", "secret")
    r = client.get("/trace/nonexistent")
    assert r.status_code == 401
    r = client.get("/trace/nonexistent", headers={"X-API-Key": "secret"})
    assert r.status_code == 200


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("get", "/sessions"),
        ("get", "/trace/nonexistent"),
        ("get", "/artifacts/nonexistent"),
        ("post", "/analyze"),
        ("post", "/approve"),
        ("put", "/sessions/auth-test"),
        ("delete", "/sessions/auth-test"),
    ],
)
def test_api_key_wrong_on_every_protected_route(
    monkeypatch: pytest.MonkeyPatch, client: TestClient, method: str, path: str
) -> None:
    monkeypatch.setenv("APP_API_KEY", "secret")
    kwargs: dict[str, object] = {"headers": {"X-API-Key": "wrong"}}
    if method in {"post", "put"}:
        kwargs["json"] = {}
    response = getattr(client, method)(path, **kwargs)
    assert response.status_code == 401


def test_snapshot_size_is_bounded(client: TestClient) -> None:
    response = client.put("/sessions/big", json={"snapshot": {"blob": "x" * 300_000}})
    assert response.status_code == 422


def test_session_trace_id_is_validated(client: TestClient) -> None:
    response = client.put("/sessions/bad-trace-link", json={"trace_id": "bad id", "snapshot": {}})
    assert response.status_code == 422


def test_approve_edits_size_is_bounded(client: TestClient) -> None:
    response = client.post(
        "/approve",
        json={"trace_id": "a" * 32, "approved": True, "edits": "x" * 200_001},
    )
    assert response.status_code == 422


def test_main_uses_app_host_and_port(monkeypatch) -> None:
    import uvicorn

    from agent.api.app import main

    calls: dict[str, object] = {}

    def fake_run(app: object, *, host: str, port: int) -> None:
        calls.update({"app": app, "host": host, "port": port})

    monkeypatch.setattr(uvicorn, "run", fake_run)
    monkeypatch.setenv("APP_HOST", "127.0.0.1")
    monkeypatch.setenv("APP_PORT", "9999")
    main()
    assert calls["host"] == "127.0.0.1"
    assert calls["port"] == 9999
