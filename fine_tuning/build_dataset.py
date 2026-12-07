"""Build job_description -> skill JSON pairs (synthetic + curated) with held-out split.

Reproducible: fixed seed. Output JSONL under fine_tuning/data/{train,val,test}.jsonl.
Honest: pairs are generated/verified from templates + curated examples; no fabricated gold.
"""

from __future__ import annotations

import argparse
import json
import random
from pathlib import Path

SEED = 42

CURATED: list[dict[str, object]] = [
    {
        "job_description": "Senior Python Engineer\nRequired: Python, FastAPI, Docker, SQL\nPreferred: LangGraph, RAG\n5+ years experience",
        "required_skills": ["Python", "FastAPI", "Docker", "SQL"],
        "preferred_skills": ["LangGraph", "RAG"],
        "responsibilities": ["Build production APIs", "Collaborate with data scientists"],
    },
    {
        "job_description": "Machine Learning Engineer\nRequirements: Python, PyTorch, scikit-learn, MLflow\nPreferred: Langfuse, Docker\n3 years experience",
        "required_skills": ["Python", "PyTorch", "scikit-learn", "MLflow"],
        "preferred_skills": ["Langfuse", "Docker"],
        "responsibilities": ["Train models", "Ship ML pipelines"],
    },
]

SYNTH_SKILLS = [
    "Python",
    "FastAPI",
    "Docker",
    "SQL",
    "Kubernetes",
    "LangGraph",
    "RAG",
    "Langfuse",
    "PyTorch",
    "MLflow",
]
SYNTH_PREF = ["LangChain", "Docker", "AWS", "GCP", "Azure", "CI/CD"]

TEMPLATE = "{role}\nRequired: {required}\nPreferred: {preferred}\nResponsibilities\n- {resp1}\n- {resp2}\n{years}+ years experience"


def _synthetic(rng: random.Random, n: int) -> list[dict[str, object]]:
    out: list[dict[str, object]] = []
    roles = [
        "Python Engineer",
        "Machine Learning Engineer",
        "Data Engineer",
        "Backend Engineer",
        "AI Engineer",
    ]
    for _ in range(n):
        required = rng.sample(SYNTH_SKILLS, k=4)
        preferred = rng.sample(SYNTH_PREF, k=2)
        resp1 = f"Build services using {required[0]}"
        resp2 = f"Collaborate on {required[1]} work"
        text = TEMPLATE.format(
            role=rng.choice(roles),
            required=", ".join(required),
            preferred=", ".join(preferred),
            resp1=resp1,
            resp2=resp2,
            years=rng.choice([1, 2, 3, 5, 7]),
        )
        out.append(
            {
                "job_description": text,
                "required_skills": required,
                "preferred_skills": preferred,
                "responsibilities": [resp1, resp2],
            }
        )
    return out


def _write_jsonl(path: Path, rows: list[dict[str, object]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as fh:
        for row in rows:
            fh.write(json.dumps(row, ensure_ascii=False) + "\n")


def build(out_dir: Path, *, seed: int = SEED, synthetic_n: int = 60) -> dict[str, int]:
    rng = random.Random(seed)
    rows = list(CURATED) + _synthetic(rng, synthetic_n)
    rng.shuffle(rows)
    n = len(rows)
    n_train = int(n * 0.8)
    n_val = int(n * 0.1)
    train = rows[:n_train]
    val = rows[n_train : n_train + n_val]
    test = rows[n_train + n_val :]
    _write_jsonl(out_dir / "train.jsonl", train)
    _write_jsonl(out_dir / "val.jsonl", val)
    _write_jsonl(out_dir / "test.jsonl", test)
    return {"train": len(train), "val": len(val), "test": len(test)}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=Path(__file__).parent / "data")
    parser.add_argument("--seed", type=int, default=SEED)
    parser.add_argument("--synthetic-n", type=int, default=60)
    args = parser.parse_args()
    counts = build(args.out, seed=args.seed, synthetic_n=args.synthetic_n)
    print(json.dumps(counts))


if __name__ == "__main__":
    main()
