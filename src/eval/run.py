from __future__ import annotations

import json
from pathlib import Path

from agent.nodes.job_requirement_extractor import extract_job_requirements
from agent.nodes.tailored_resume_cover_letter_generator import generate_tailored
from agent.profile.facts import facts_from_resume_text
from agent.schemas import JobRequirements, MatchResult
from eval.metrics import precision_recall_f1


def _dataset_path() -> Path:
    # src/eval/run.py -> repo root / evals/datasets
    root = Path(__file__).resolve().parents[2]
    return root / "evals" / "datasets" / "extraction_gold.json"


def run() -> dict[str, object]:
    gold_cases = json.loads(_dataset_path().read_text(encoding="utf-8"))
    per_case: list[dict[str, object]] = []
    precisions: list[float] = []
    recalls: list[float] = []
    f1s: list[float] = []
    for case in gold_cases:
        req = extract_job_requirements(case["job_description"])
        gold = case["gold"]
        p, r, f1 = precision_recall_f1(req.required_skills, gold["required_skills"])
        precisions.append(p)
        recalls.append(r)
        f1s.append(f1)
        per_case.append(
            {
                "title": req.title,
                "predicted_required_skills": req.required_skills,
                "gold_required_skills": gold["required_skills"],
                "precision": p,
                "recall": r,
                "f1": f1,
            }
        )

    # Hallucination check on generated output grounded in verified facts.
    facts = facts_from_resume_text("Jane\nSkills\nPython, FastAPI, Docker\nExperience\nAcme")
    req = JobRequirements(
        title="Python Engineer",
        company="Acme",
        required_skills=["Python", "Kubernetes"],
        keywords=[],
    )
    match = MatchResult(matched_skills=["Python"], missing_skills=["Kubernetes"], match_score=0.5)
    gen = generate_tailored(req, match, facts)
    output = gen.resume_markdown + gen.cover_letter_markdown
    forbidden = ["Google", "Microsoft", "Kubernetes expert", "PhD", "10 years"]
    hallucinated = [f for f in forbidden if f in output]
    hallucination_rate = len(hallucinated) / len(forbidden)

    report: dict[str, object] = {
        "extraction": {
            "precision": sum(precisions) / len(precisions),
            "recall": sum(recalls) / len(recalls),
            "f1": sum(f1s) / len(f1s),
            "cases": per_case,
        },
        "hallucination": {"rate": hallucination_rate, "hallucinated_terms": hallucinated},
        "note": "Deterministic offline eval. Numbers reproducible; no LLM keys required.",
    }
    print(json.dumps(report, indent=2))
    return report


def main() -> None:
    run()


if __name__ == "__main__":
    main()
