from __future__ import annotations

import asyncio
from typing import Any

from agent.storage.base import validate_object_key


class R2ArtifactStore:
    backend_name = "r2"

    def __init__(
        self,
        *,
        endpoint: str,
        bucket: str,
        access_key: str,
        secret_key: str,
        region: str = "auto",
    ) -> None:
        try:
            import boto3
        except ImportError as exc:  # pragma: no cover - optional production dependency
            raise RuntimeError(
                "Install the storage extra to use R2: pip install '.[storage]'"
            ) from exc

        self._bucket = bucket
        self._client: Any = boto3.client(
            "s3",
            endpoint_url=endpoint,
            aws_access_key_id=access_key,
            aws_secret_access_key=secret_key,
            region_name=region,
        )

    async def put(self, object_key: str, content: bytes, content_type: str) -> str:
        object_key = validate_object_key(object_key)
        await asyncio.to_thread(
            self._client.put_object,
            Bucket=self._bucket,
            Key=object_key,
            Body=content,
            ContentType=content_type,
        )
        return object_key

    async def get(self, object_key: str) -> bytes:
        object_key = validate_object_key(object_key)

        def read() -> bytes:
            response = self._client.get_object(Bucket=self._bucket, Key=object_key)
            body: bytes = response["Body"].read()
            return body

        return await asyncio.to_thread(read)

    async def delete(self, object_key: str) -> None:
        object_key = validate_object_key(object_key)
        await asyncio.to_thread(self._client.delete_object, Bucket=self._bucket, Key=object_key)
