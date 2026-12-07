from __future__ import annotations

import hashlib
import math
import os
import re
import warnings
from functools import lru_cache
from typing import Protocol

_TOKEN = re.compile(r"[a-zA-Z0-9+#.\-]+")


def tokenize(text: str) -> list[str]:
    return [t.lower() for t in _TOKEN.findall(text)]


class Embedder(Protocol):
    dim: int

    def embed(self, text: str) -> list[float]: ...


class HashingEmbedder:
    """Deterministic dense embedder; no network/model. Useful for tests + offline.

    This is a dense vector (hashing trick) but NOT a semantic model. For production
    semantic search install `.[semantic]` and use SentenceTransformerEmbedder.
    """

    def __init__(self, dim: int = 256) -> None:
        self.dim = dim

    def embed(self, text: str) -> list[float]:
        vec = [0.0] * self.dim
        for tok in tokenize(text):
            h = int(hashlib.md5(tok.encode("utf-8")).hexdigest(), 16)
            idx = h % self.dim
            sign = 1.0 if (h >> 8) & 1 else -1.0
            vec[idx] += sign
        norm = math.sqrt(sum(v * v for v in vec))
        if norm == 0.0:
            return vec
        return [v / norm for v in vec]


class SentenceTransformerEmbedder:
    """Dense semantic embeddings. Requires optional `sentence-transformers`."""

    def __init__(self, model_name: str = "all-MiniLM-L6-v2") -> None:
        try:
            from sentence_transformers import SentenceTransformer
        except ImportError as exc:  # pragma: no cover
            raise ImportError("Install sentence-transformers: pip install '.[semantic]'") from exc
        self._model = SentenceTransformer(model_name)
        self.dim = int(self._model.get_sentence_embedding_dimension() or 384)

    def embed(self, text: str) -> list[float]:  # pragma: no cover
        vec = self._model.encode(text, normalize_embeddings=True)
        return [float(x) for x in vec]


def make_embedder(model_name: str | None = None) -> Embedder:
    """Best available embedder. Set EMBEDDING_MODEL to enable semantic search."""
    name = (model_name or os.environ.get("EMBEDDING_MODEL", "")).strip()
    if name:
        try:
            return SentenceTransformerEmbedder(name)
        except Exception as exc:  # pragma: no cover - depends on optional deps/network
            warnings.warn(
                f"EMBEDDING_MODEL={name!r} could not be loaded ({exc}); "
                "falling back to deterministic HashingEmbedder.",
                RuntimeWarning,
                stacklevel=2,
            )
    return HashingEmbedder()


@lru_cache(maxsize=1)
def default_embedder() -> Embedder:
    """Cached process-wide embedder; avoids reloading the model per request."""
    return make_embedder()


def cosine(a: list[float], b: list[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b, strict=True))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return dot / (na * nb)


class VectorIndex:
    """In-memory dense vector store (cosine). FAISS/Chroma/pgvector can be swapped in."""

    def __init__(self, embedder: Embedder | None = None) -> None:
        self.embedder = embedder or HashingEmbedder()
        self._ids: list[str] = []
        self._vecs: list[list[float]] = []

    def add(self, doc_id: str, text: str) -> None:
        self._ids.append(doc_id)
        self._vecs.append(self.embedder.embed(text))

    def search(self, query: str, k: int = 5) -> list[tuple[str, float]]:
        q = self.embedder.embed(query)
        scored = [
            (doc_id, cosine(q, vec)) for doc_id, vec in zip(self._ids, self._vecs, strict=True)
        ]
        scored.sort(key=lambda x: x[1], reverse=True)
        return scored[:k]
