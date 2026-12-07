from __future__ import annotations

import re
from typing import Protocol

_OBJECT_KEY_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._/\-]*$")


def validate_object_key(object_key: str) -> str:
    """Reject traversal, absolute paths, and non-portable object keys."""
    if not object_key or not _OBJECT_KEY_RE.fullmatch(object_key):
        raise ValueError("Invalid artifact object key")
    if any(part in {"", ".", ".."} for part in object_key.split("/")):
        raise ValueError("Invalid artifact object key")
    return object_key


class ArtifactStore(Protocol):
    """Storage boundary for generated files.

    Local disk is the zero-cost default. The R2 implementation uses the same interface so
    production can switch without touching API code.
    """

    @property
    def backend_name(self) -> str: ...

    async def put(self, object_key: str, content: bytes, content_type: str) -> str: ...

    async def get(self, object_key: str) -> bytes: ...

    async def delete(self, object_key: str) -> None: ...
