from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Settings:
    """Runtime configuration for persistence and artifact storage.

    Local development defaults to SQLite on disk. Production switches to Postgres/R2 by
    environment variables only; no application code changes are required.
    """

    db_backend: str
    sqlite_path: Path
    database_url: str | None
    checkpointer_backend: str
    storage_backend: str
    local_storage_dir: Path
    r2_endpoint: str | None
    r2_bucket: str | None
    r2_access_key: str | None
    r2_secret_key: str | None
    r2_region: str
    r2_public_base_url: str | None
    style_pass: bool = False

    @classmethod
    def from_env(cls) -> Settings:
        db_backend = os.environ.get("ACRI_DB_BACKEND", "sqlite").strip().lower()
        checkpointer = os.environ.get("ACRI_CHECKPOINTER_BACKEND", "auto").strip().lower()
        if checkpointer == "auto":
            checkpointer = db_backend
        return cls(
            db_backend=db_backend,
            sqlite_path=Path(os.environ.get("ACRI_SQLITE_PATH", "data/acri.sqlite3")),
            database_url=os.environ.get("ACRI_DATABASE_URL") or None,
            checkpointer_backend=checkpointer,
            storage_backend=os.environ.get("ACRI_STORAGE_BACKEND", "local").strip().lower(),
            local_storage_dir=Path(os.environ.get("ACRI_LOCAL_STORAGE_DIR", "data/artifacts")),
            r2_endpoint=os.environ.get("R2_ENDPOINT") or None,
            r2_bucket=os.environ.get("R2_BUCKET") or None,
            r2_access_key=os.environ.get("R2_ACCESS_KEY_ID") or None,
            r2_secret_key=os.environ.get("R2_SECRET_ACCESS_KEY") or None,
            r2_region=os.environ.get("R2_REGION", "auto"),
            r2_public_base_url=os.environ.get("R2_PUBLIC_BASE_URL") or None,
            style_pass=os.environ.get("ACRI_STYLE_PASS", "").strip().lower()
            in {"1", "true", "yes", "on"},
        )

    @property
    def sqlalchemy_url(self) -> str:
        if self.db_backend == "sqlite":
            return f"sqlite+aiosqlite:///{self.sqlite_path.as_posix()}"
        if self.db_backend == "postgres":
            if not self.database_url:
                raise RuntimeError("ACRI_DATABASE_URL is required when ACRI_DB_BACKEND=postgres")
            return self.database_url
        raise RuntimeError(f"Unsupported ACRI_DB_BACKEND: {self.db_backend}")

    @property
    def postgres_conninfo(self) -> str:
        """libpq connection string for LangGraph's Postgres checkpointer.

        LangGraph expects a plain ``postgresql://`` DSN, while SQLAlchemy needs the
        ``postgresql+psycopg://`` driver prefix. Accept either form from the environment.
        """
        if not self.database_url:
            raise RuntimeError("ACRI_DATABASE_URL is required when using Postgres")
        return self.database_url.replace("postgresql+psycopg://", "postgresql://", 1)

    def ensure_directories(self) -> None:
        if self.db_backend == "sqlite":
            self.sqlite_path.parent.mkdir(parents=True, exist_ok=True)
        if self.storage_backend == "local":
            self.local_storage_dir.mkdir(parents=True, exist_ok=True)
