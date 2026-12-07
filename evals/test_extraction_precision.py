from __future__ import annotations

import json
from pathlib import Path

from agent.nodes.job_requirement_extractor import extract_job_requirements
from eval.metrics import precision_recall_f1

GOLD = json.loads(
    (Path(__file__).parent / "datasets" / "extraction_gold.json").read_text(encoding="utf-8")
)


def test_extraction_precision_recall_f1() -> None:
    precisions: list[float] = []
    recalls: list[float] = []
    for case in GOLD:
        req = extract_job_requirements(case["job_description"])
        gold = case["gold"]
        pred_required = req.required_skills
        p, r, _ = precision_recall_f1(pred_required, gold["required_skills"])
        precisions.append(p)
        recalls.append(r)
        # no extra/wrong items beyond tolerance; no invented skills
        assert p >= 0.8, (case["job_description"], pred_required, gold["required_skills"])
    avg_p = sum(precisions) / len(precisions)
    avg_r = sum(recalls) / len(recalls)
    assert avg_p >= 0.8
    assert avg_r >= 0.8


def test_no_invented_items() -> None:
    req = extract_job_requirements("We need great communication.")
    assert req.required_skills == []
    assert req.preferred_skills == []
