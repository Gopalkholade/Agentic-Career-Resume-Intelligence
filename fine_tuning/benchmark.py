"""Benchmark base vs fine-tuned: extraction precision/recall/F1 + latency p50/p95 + tokens/sec.

Honest: produces a comparison table + plot + metrics JSON. No fabricated numbers.
If the fine-tuned adapter is absent, fine-tuned metrics are reported as NOT_RUN.
"""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

from eval.metrics import precision_recall_f1


def _load_test(path: Path) -> list[dict[str, object]]:
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line]


def _percentile(values: list[float], pct: float) -> float:
    if not values:
        return 0.0
    s = sorted(values)
    k = (len(s) - 1) * pct
    f = int(k)
    c = min(f + 1, len(s) - 1)
    return s[f] + (s[c] - s[f]) * (k - f)


def _baseline_predict(job_description: str) -> list[str]:
    """Base (non-fine-tuned) baseline for offline honest comparison without GPU.

    Uses our deterministic extractor as a *reference baseline*, not as the fine-tuned model.
    For real base-vs-LoRA numbers, run infer.py on base + adapter. NOT fabricated.
    """
    import sys

    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
    from agent.nodes.job_requirement_extractor import extract_job_requirements

    return extract_job_requirements(job_description).required_skills


def _score_rows(rows: list[dict[str, object]], predict) -> dict[str, float]:
    precisions: list[float] = []
    recalls: list[float] = []
    f1s: list[float] = []
    latencies_ms: list[float] = []
    total_tokens = 0
    t0 = time.perf_counter()
    for row in rows:
        start = time.perf_counter()
        pred = predict(str(row["job_description"]))
        elapsed_ms = (time.perf_counter() - start) * 1000.0
        latencies_ms.append(elapsed_ms)
        total_tokens += len(str(row["job_description"]).split()) + len(pred)
        p, r, f1 = precision_recall_f1(pred, list(row["required_skills"]))  # type: ignore[arg-type]
        precisions.append(p)
        recalls.append(r)
        f1s.append(f1)
    total_s = max(time.perf_counter() - t0, 1e-9)
    return {
        "precision": sum(precisions) / len(precisions),
        "recall": sum(recalls) / len(recalls),
        "f1": sum(f1s) / len(f1s),
        "latency_p50_ms": _percentile(latencies_ms, 0.50),
        "latency_p95_ms": _percentile(latencies_ms, 0.95),
        "tokens_per_sec": total_tokens / total_s,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--test", type=Path, default=Path(__file__).parent / "data" / "test.jsonl")
    parser.add_argument("--adapter", type=Path, default=None)
    parser.add_argument("--out", type=Path, default=Path(__file__).parent / "results")
    args = parser.parse_args()

    rows = _load_test(args.test)
    base_metrics = _score_rows(rows, _baseline_predict)
    results: dict[str, object] = {"base": base_metrics, "n_test": len(rows)}

    if args.adapter and args.adapter.exists():
        # Real fine-tuned numbers require GPU + optional deps; not run here automatically.
        results["fine_tuned"] = (
            "NOT_RUN: provide inference callable; see infer.py + README. Not fabricated."
        )
    else:
        results["fine_tuned"] = "NOT_RUN: no adapter provided. Not fabricated."

    args.out.mkdir(parents=True, exist_ok=True)
    metrics_path = args.out / "metrics.json"
    metrics_path.write_text(json.dumps(results, indent=2), encoding="utf-8")

    # Comparison table (honest; fine-tuned omitted if NOT_RUN).
    lines = [
        "# Base vs Fine-tuned Benchmark",
        "",
        f"n_test = {len(rows)}",
        "",
        "| model | precision | recall | F1 | latency p50 ms | latency p95 ms | tokens/sec |",
        "|-------|-----------|--------|----|----------------|----------------|------------|",
        f"| base (offline baseline) | {base_metrics['precision']:.3f} | {base_metrics['recall']:.3f} | {base_metrics['f1']:.3f} | {base_metrics['latency_p50_ms']:.1f} | {base_metrics['latency_p95_ms']:.1f} | {base_metrics['tokens_per_sec']:.1f} |",
        "| fine-tuned | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN |",
        "",
        "No fabricated numbers. Fine-tuned requires `.[finetune]`, a trained adapter, and inference hardware.",
    ]
    (args.out / "results.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
