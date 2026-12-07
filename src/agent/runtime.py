from __future__ import annotations

import asyncio
from contextlib import AsyncExitStack
from dataclasses import dataclass
from typing import Any

from agent.checkpointer import open_checkpointer
from agent.config import Settings
from agent.graph import build_graph
from agent.persistence import Database, Repository
from agent.storage import ArtifactStore, create_artifact_store


@dataclass
class Runtime:
    settings: Settings
    database: Database
    repository: Repository
    artifact_store: ArtifactStore
    checkpointer: Any
    graph: Any
    _stack: AsyncExitStack

    @classmethod
    async def start(cls) -> Runtime:
        settings = Settings.from_env()
        settings.ensure_directories()
        database = Database(settings.sqlalchemy_url)
        await database.initialize()
        stack = AsyncExitStack()
        try:
            checkpointer = await stack.enter_async_context(open_checkpointer(settings))
            artifact_store = create_artifact_store(settings)
        except Exception:
            await stack.aclose()
            await database.close()
            raise
        return cls(
            settings=settings,
            database=database,
            repository=Repository(database),
            artifact_store=artifact_store,
            checkpointer=checkpointer,
            graph=build_graph(checkpointer=checkpointer),
            _stack=stack,
        )

    async def close(self) -> None:
        await self._stack.aclose()
        await self.database.close()


_runtime: Runtime | None = None
_runtime_lock = asyncio.Lock()


async def get_runtime() -> Runtime:
    global _runtime
    if _runtime is not None:
        return _runtime
    async with _runtime_lock:
        if _runtime is None:
            _runtime = await Runtime.start()
    return _runtime


async def close_runtime() -> None:
    global _runtime
    if _runtime is None:
        return
    runtime = _runtime
    _runtime = None
    await runtime.close()


async def reset_runtime() -> None:
    """Test helper: drop the process-global runtime and close its resources."""
    await close_runtime()
