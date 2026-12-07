from __future__ import annotations

from pathlib import Path

import pytest

from agent.storage.base import validate_object_key
from agent.storage.local import LocalArtifactStore


@pytest.mark.parametrize(
    "object_key",
    ["../secret.txt", "/etc/passwd", "traces/../../secret", "a/./b", "a\\b", "", "a//b"],
)
def test_validate_object_key_rejects_unsafe_keys(object_key: str) -> None:
    with pytest.raises(ValueError, match="Invalid artifact object key"):
        validate_object_key(object_key)


async def test_local_store_contains_object_keys(tmp_path: Path) -> None:
    store = LocalArtifactStore(tmp_path / "artifacts")
    key = await store.put("traces/abc/resume.pdf", b"%PDF-1.4", "application/pdf")
    assert await store.get(key) == b"%PDF-1.4"

    with pytest.raises(ValueError):
        await store.put("../outside.txt", b"secret", "text/plain")
    assert not (tmp_path / "outside.txt").exists()
