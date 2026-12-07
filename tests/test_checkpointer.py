from __future__ import annotations

from dataclasses import replace
from pathlib import Path

from langgraph.types import Command

from agent.checkpointer import open_checkpointer
from agent.config import Settings
from agent.graph import build_graph
from agent.profile.facts import facts_from_resume_text


def _settings(sqlite_path: Path) -> Settings:
    return Settings(
        db_backend="sqlite",
        sqlite_path=sqlite_path,
        database_url=None,
        checkpointer_backend="sqlite",
        storage_backend="local",
        local_storage_dir=sqlite_path.parent / "artifacts",
        r2_endpoint=None,
        r2_bucket=None,
        r2_access_key=None,
        r2_secret_key=None,
        r2_region="auto",
        r2_public_base_url=None,
    )


async def test_checkpoint_survives_reopen(tmp_path: Path) -> None:
    settings = _settings(tmp_path / "checkpoints.sqlite3")
    config = {"configurable": {"thread_id": "restart-test"}}
    initial = {
        "job_description": "Python Engineer\nRequired: Python, FastAPI",
        "candidate_facts": facts_from_resume_text("Jane\nSkills\nPython, FastAPI"),
        "trace_id": "restart-test",
    }

    async with open_checkpointer(settings) as checkpointer:
        graph = build_graph(checkpointer=checkpointer)
        await graph.ainvoke(initial, config)
        snapshot = await graph.aget_state(config)
        assert snapshot.next == ("HumanInTheLoopApproval",)

    # A new saver instance models a process restart and must see the interrupt.
    async with open_checkpointer(settings) as reopened:
        graph = build_graph(checkpointer=reopened)
        snapshot = await graph.aget_state(config)
        assert snapshot.next == ("HumanInTheLoopApproval",)
        result = await graph.ainvoke(Command(resume={"approved": True}), config)
        assert result["approval_status"] == "approved"


def test_postgres_conninfo_accepts_sqlalchemy_driver_url() -> None:
    settings = replace(
        _settings(Path("unused.sqlite3")),
        db_backend="postgres",
        checkpointer_backend="postgres",
        database_url="postgresql+psycopg://acri:secret@postgres:5432/acri_app",
    )
    assert settings.postgres_conninfo == "postgresql://acri:secret@postgres:5432/acri_app"
