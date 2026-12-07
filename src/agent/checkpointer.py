from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from agent.config import Settings


@asynccontextmanager
async def open_checkpointer(settings: Settings) -> AsyncIterator[Any]:
    """Open a durable LangGraph checkpointer.

    SQLite is the local default. Production switches to Postgres by setting
    ACRI_CHECKPOINTER_BACKEND=postgres and ACRI_DATABASE_URL.
    """
    backend = settings.checkpointer_backend
    if backend == "memory":
        from langgraph.checkpoint.memory import MemorySaver

        yield MemorySaver()
        return

    if backend == "sqlite":
        from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver

        settings.ensure_directories()
        async with AsyncSqliteSaver.from_conn_string(str(settings.sqlite_path)) as checkpointer:
            await checkpointer.setup()
            yield checkpointer
        return

    if backend == "postgres":
        if not settings.database_url:
            raise RuntimeError(
                "ACRI_DATABASE_URL is required when ACRI_CHECKPOINTER_BACKEND=postgres"
            )
        from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver

        async with AsyncPostgresSaver.from_conn_string(settings.postgres_conninfo) as checkpointer:
            await checkpointer.setup()
            yield checkpointer
        return

    raise RuntimeError(f"Unsupported ACRI_CHECKPOINTER_BACKEND: {backend}")
