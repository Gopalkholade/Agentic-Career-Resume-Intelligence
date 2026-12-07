from __future__ import annotations

from agent.retrieval.bm25_index import BM25Index
from agent.retrieval.hybrid import HybridRetriever, reciprocal_rank_fusion
from agent.retrieval.vector_index import (
    HashingEmbedder,
    VectorIndex,
    default_embedder,
    make_embedder,
)
from agent.schemas import CandidateFact


def test_rrf_merge() -> None:
    merged = reciprocal_rank_fusion([["a", "b", "c"], ["b", "a", "d"]])
    ids = [x[0] for x in merged]
    assert ids[0] in {"a", "b"}
    assert set(ids) == {"a", "b", "c", "d"}


def test_vector_and_bm25_hybrid_recall() -> None:
    facts = [
        CandidateFact(
            fact_id="1", source="resume", kind="skill", text="Python FastAPI Docker", verified=True
        ),
        CandidateFact(
            fact_id="2", source="resume", kind="skill", text="Java Spring Kubernetes", verified=True
        ),
        CandidateFact(
            fact_id="3",
            source="github",
            kind="project",
            text="LangGraph RAG hybrid BM25 vector",
            verified=True,
        ),
    ]
    r = HybridRetriever(facts, embedder=HashingEmbedder(dim=128))
    hits = r.retrieve("Python FastAPI", k=3)
    assert hits and hits[0].fact_id == "1"
    # BM25 keyword recall
    hits2 = r.retrieve("LangGraph RAG BM25", k=3)
    assert any(h.fact_id == "3" for h in hits2)
    # No lexical/semantic overlap -> no fabricated evidence.
    assert r.retrieve("") == []


def test_bm25_keyword() -> None:
    idx = BM25Index()
    idx.add("a", "Python FastAPI")
    idx.add("b", "Java Spring")
    idx.build()
    assert idx.search("Python", k=1)[0][0] == "a"


def test_bm25_empty_corpus_does_not_crash() -> None:
    idx = BM25Index()
    idx.add("a", "")
    idx.add("b", "   ")
    idx.build()
    assert idx.search("python") == []
    assert idx.search("") == []


def test_vector_cosine() -> None:
    e = HashingEmbedder(dim=64)
    v = VectorIndex(e)
    v.add("x", "python fastapi")
    v.add("y", "kubernetes docker")
    assert v.search("python", k=1)[0][0] == "x"


def test_make_embedder_defaults_to_hashing(monkeypatch) -> None:
    monkeypatch.delenv("EMBEDDING_MODEL", raising=False)
    assert isinstance(make_embedder(), HashingEmbedder)


def test_default_embedder_is_cached(monkeypatch) -> None:
    monkeypatch.delenv("EMBEDDING_MODEL", raising=False)
    default_embedder.cache_clear()
    assert default_embedder() is default_embedder()
