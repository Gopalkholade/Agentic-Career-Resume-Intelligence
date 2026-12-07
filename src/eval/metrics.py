from __future__ import annotations

from collections.abc import Iterable


def _norm(items: Iterable[str]) -> set[str]:
    return {i.strip().lower() for i in items if i.strip()}


def precision_recall_f1(
    predicted: Iterable[str], gold: Iterable[str]
) -> tuple[float, float, float]:
    p = _norm(predicted)
    g = _norm(gold)
    tp = len(p & g)
    fp = len(p - g)
    fn = len(g - p)
    precision = tp / (tp + fp) if (tp + fp) else 1.0
    recall = tp / (tp + fn) if (tp + fn) else 1.0
    f1 = (2 * precision * recall / (precision + recall)) if (precision + recall) else 0.0
    return precision, recall, f1


def hallucination_rate(claims: Iterable[str], supported: Iterable[str]) -> float:
    """Fraction of claims not supported by input/candidate facts. Lower is better."""
    claim_list = [c for c in claims if c.strip()]
    if not claim_list:
        return 0.0
    supported_blob = " ".join(s.lower() for s in supported)
    hallucinated = sum(1 for c in claim_list if c.strip().lower() not in supported_blob)
    return hallucinated / len(claim_list)
