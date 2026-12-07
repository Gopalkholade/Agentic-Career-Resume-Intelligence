from __future__ import annotations

import asyncio
from pathlib import Path

from agent.storage.base import validate_object_key


class LocalArtifactStore:
    backend_name = "local"

    def __init__(self, root: Path) -> None:
        self._root = root
        self._root.mkdir(parents=True, exist_ok=True)

    def _path(self, object_key: str) -> Path:
        object_key = validate_object_key(object_key)
        candidate = (self._root / object_key).resolve()
        root = self._root.resolve()
        if candidate != root and root not in candidate.parents:
            raise ValueError("Artifact key escapes the storage root")
        return candidate

    async def put(self, object_key: str, content: bytes, content_type: str) -> str:
        del content_type
        path = self._path(object_key)

        def write() -> None:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(content)

        await asyncio.to_thread(write)
        return object_key

    async def get(self, object_key: str) -> bytes:
        path = self._path(object_key)
        return await asyncio.to_thread(path.read_bytes)

    async def delete(self, object_key: str) -> None:
        path = self._path(object_key)
        await asyncio.to_thread(path.unlink, missing_ok=True)
