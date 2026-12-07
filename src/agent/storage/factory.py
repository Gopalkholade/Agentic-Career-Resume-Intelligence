from __future__ import annotations

from agent.config import Settings

from .base import ArtifactStore
from .local import LocalArtifactStore
from .r2 import R2ArtifactStore


def create_artifact_store(settings: Settings) -> ArtifactStore:
    if settings.storage_backend == "local":
        return LocalArtifactStore(settings.local_storage_dir)
    if settings.storage_backend == "r2":
        missing = [
            name
            for name, value in (
                ("R2_ENDPOINT", settings.r2_endpoint),
                ("R2_BUCKET", settings.r2_bucket),
                ("R2_ACCESS_KEY_ID", settings.r2_access_key),
                ("R2_SECRET_ACCESS_KEY", settings.r2_secret_key),
            )
            if not value
        ]
        if missing:
            raise RuntimeError(f"R2 storage is missing: {', '.join(missing)}")
        assert settings.r2_endpoint is not None
        assert settings.r2_bucket is not None
        assert settings.r2_access_key is not None
        assert settings.r2_secret_key is not None
        return R2ArtifactStore(
            endpoint=settings.r2_endpoint,
            bucket=settings.r2_bucket,
            access_key=settings.r2_access_key,
            secret_key=settings.r2_secret_key,
            region=settings.r2_region,
        )
    raise RuntimeError(f"Unsupported ACRI_STORAGE_BACKEND: {settings.storage_backend}")
