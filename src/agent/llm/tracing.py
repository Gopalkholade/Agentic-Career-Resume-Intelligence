from __future__ import annotations

import os
from typing import Any


def make_tracer() -> Any:
    """Create a Langfuse tracer if configured; otherwise a no-op tracer.

    Langfuse is LLMOps tracing (separate from MLflow). Wrapping is done in LLMClient.
    """
    public_key = os.environ.get("LANGFUSE_PUBLIC_KEY")
    secret_key = os.environ.get("LANGFUSE_SECRET_KEY")
    host = os.environ.get("LANGFUSE_HOST", "http://localhost:3000")
    if not public_key or not secret_key:
        return _NoOpTracer()
    try:
        from langfuse import Langfuse

        return Langfuse(public_key=public_key, secret_key=secret_key, host=host)
    except Exception:
        return _NoOpTracer()


class _NoOpTracer:
    def trace(self, *args: Any, **kwargs: Any) -> _NoOpTrace:
        return _NoOpTrace()


class _NoOpTrace:
    def generation(self, *args: Any, **kwargs: Any) -> _NoOpGeneration:
        return _NoOpGeneration()


class _NoOpGeneration:
    def end(self, *args: Any, **kwargs: Any) -> None:
        return None
