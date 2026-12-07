from __future__ import annotations

from agent.retrieval.bm25_index import BM25Index
from agent.retrieval.vector_index import Embedder, VectorIndex
from agent.schemas import CandidateFact, Evidence

RRF_K = 60


def reciprocal_rank_fusion(
    ranked_lists: list[list[str]],
    *,
    k: int = RRF_K,
) -> list[tuple[str, float]]:
    """Merge ranked id lists with Reciprocal Rank Fusion. Higher is better."""
    scores: dict[str, float] = {}
    for ranked in ranked_lists:
        for rank, doc_id in enumerate(ranked):
            scores[doc_id] = scores.get(doc_id, 0.0) + 1.0 / (k + rank + 1)
    merged = sorted(scores.items(), key=lambda x: x[1], reverse=True)
    return merged


class HybridRetriever:
    """Dense vector + BM25 merged with RRF over candidate facts."""

    def __init__(self, facts: list[CandidateFact], embedder: Embedder | None = None) -> None:
        self._facts = {f.fact_id: f for f in facts}
        self.vector = VectorIndex(embedder)
        self.bm25 = BM25Index()
        for f in facts:
            self.vector.add(f.fact_id, f.text)
            self.bm25.add(f.fact_id, f.text)
        self.bm25.build()

    def retrieve(self, query: str, k: int = 5, *, per_source_k: int = 10) -> list[Evidence]:
        # Drop zero-score hits so unrelated queries do not produce fabricated evidence.
        dense = [
            doc_id for doc_id, score in self.vector.search(query, k=per_source_k) if score > 0.0
        ]
        sparse = [
            doc_id for doc_id, score in self.bm25.search(query, k=per_source_k) if score > 0.0
        ]
        merged = reciprocal_rank_fusion([dense, sparse])[:k]
        evidence: list[Evidence] = []
        for doc_id, score in merged:
            fact = self._facts.get(doc_id)
            if not fact:
                continue
            evidence.append(
                Evidence(fact_id=doc_id, source=fact.source, snippet=fact.text[:500], score=score)
            )
        return evidence
