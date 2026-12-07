from __future__ import annotations

from rank_bm25 import BM25Okapi

from agent.retrieval.vector_index import tokenize


class BM25Index:
    """Keyword BM25 index over candidate facts/resume chunks."""

    def __init__(self) -> None:
        self._ids: list[str] = []
        self._corpus: list[list[str]] = []
        self._bm25: BM25Okapi | None = None

    def add(self, doc_id: str, text: str) -> None:
        self._ids.append(doc_id)
        self._corpus.append(tokenize(text))

    def build(self) -> None:
        if not self._corpus or not any(self._corpus):
            self._bm25 = None
            return
        # BM25Okapi can fail on empty token lists; normalize to a placeholder token.
        corpus = [tokens if tokens else ["__empty__"] for tokens in self._corpus]
        try:
            self._bm25 = BM25Okapi(corpus)
        except Exception:
            self._bm25 = None

    def search(self, query: str, k: int = 5) -> list[tuple[str, float]]:
        if not self._bm25 or not self._ids:
            return []
        tokens = tokenize(query)
        if not tokens:
            return []
        scores = self._bm25.get_scores(tokens)
        ranked = sorted(zip(self._ids, scores, strict=True), key=lambda x: x[1], reverse=True)
        return [(doc_id, float(score)) for doc_id, score in ranked[:k]]
