# Fine-tuning proof — base vs QLoRA fine-tuned benchmark

Status: **NOT RUN in this environment.** No GPU, no `.[finetune]` deps, no downloaded model, no trained adapter.
No numbers are fabricated. To produce real numbers:

1. `pip install '.[finetune]'`
2. `python fine_tuning/build_dataset.py --out fine_tuning/data`
3. `python fine_tuning/train_qlora.py --model Qwen/Qwen2.5-3B-Instruct --out fine_tuning/adapter --mlflow`
4. `python fine_tuning/benchmark.py --adapter fine_tuning/adapter --test fine_tuning/data/test.jsonl --out fine_tuning/results`

Metrics recorded in `fine_tuning/results/metrics.json`. Plot + table written to `fine_tuning/results/results.md`.

Required benchmark metrics (per copilot-instructions §3): extraction precision / recall / F1 on held-out test **and** latency p50 / p95 + tokens/sec. Base vs fine-tuned table. Adapter weights saved; serve merged or LoRA-adapter (`infer.py --adapter ...` / `--merged ...`). MLflow tracking for training.

Until step 4 is run, fine-tuned metrics are `NOT_RUN`, not invented.
