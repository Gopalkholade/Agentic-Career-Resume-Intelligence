"""QLoRA / PEFT fine-tune a compact open-weights model for job-description -> skill JSON.

Reproducible: fixed seed. Heavy deps are OPTIONAL (`.[finetune]`) and imported lazily.
Not executed in CI by default. Saves LoRA adapter. Tracks with MLflow if available.
NOTE: no metrics are produced here; run benchmark.py for base-vs-fine-tuned numbers.
"""

from __future__ import annotations

import argparse
import json
import os
import random
from pathlib import Path

SEED = 42
DEFAULT_MODEL = "Qwen/Qwen2.5-3B-Instruct"


def set_seed(seed: int) -> None:
    random.seed(seed)
    os.environ["PYTHONHASHSEED"] = str(seed)
    try:
        import numpy as np

        np.random.seed(seed)
    except Exception:
        pass
    try:
        import torch

        torch.manual_seed(seed)
        torch.cuda.manual_seed_all(seed)
    except Exception:
        pass


def _format_example(row: dict[str, object]) -> str:
    target = json.dumps(
        {
            "required_skills": row.get("required_skills", []),
            "preferred_skills": row.get("preferred_skills", []),
            "responsibilities": row.get("responsibilities", []),
        },
        ensure_ascii=False,
    )
    return f"### Job Description\n{row['job_description']}\n### Skills JSON\n{target}"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default=DEFAULT_MODEL)
    parser.add_argument("--data-dir", type=Path, default=Path(__file__).parent / "data")
    parser.add_argument("--out", type=Path, default=Path(__file__).parent / "adapter")
    parser.add_argument("--seed", type=int, default=SEED)
    parser.add_argument("--epochs", type=int, default=1)
    parser.add_argument("--mlflow", action="store_true")
    args = parser.parse_args()

    set_seed(args.seed)

    try:
        import torch
        from peft import LoraConfig
        from transformers import AutoModelForCausalLM, AutoTokenizer, TrainingArguments
        from trl import SFTTrainer

        from datasets import Dataset
    except ImportError as exc:
        raise SystemExit(
            "Install fine-tuning deps: pip install '.[finetune]' (transformers, peft, trl, bitsandbytes, accelerate, mlflow)."
        ) from exc

    train_rows = [
        json.loads(line)
        for line in (args.data_dir / "train.jsonl").read_text(encoding="utf-8").splitlines()
        if line
    ]
    train_texts = [_format_example(r) for r in train_rows]

    tokenizer = AutoTokenizer.from_pretrained(args.model)
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token

    quantization_config = None
    try:
        from transformers import BitsAndBytesConfig

        quantization_config = BitsAndBytesConfig(
            load_in_4bit=True,
            bnb_4bit_quant_type="nf4",
            bnb_4bit_compute_dtype=torch.bfloat16,
            bnb_4bit_use_double_quant=True,
        )
    except Exception:
        quantization_config = None

    model = AutoModelForCausalLM.from_pretrained(
        args.model,
        quantization_config=quantization_config,
        device_map="auto",
    )

    peft_config = LoraConfig(
        r=16,
        lora_alpha=32,
        lora_dropout=0.05,
        bias="none",
        task_type="CAUSAL_LM",
        target_modules=[
            "q_proj",
            "k_proj",
            "v_proj",
            "o_proj",
            "gate_proj",
            "up_proj",
            "down_proj",
        ],
    )

    dataset = Dataset.from_dict({"text": train_texts})
    training_args = TrainingArguments(
        output_dir=str(args.out),
        per_device_train_batch_size=1,
        gradient_accumulation_steps=4,
        num_train_epochs=args.epochs,
        learning_rate=2e-4,
        logging_steps=10,
        save_strategy="epoch",
        seed=args.seed,
        report_to=[],
        bf16=bool(torch.cuda.is_available()),
    )

    mlflow_ctx = None
    if args.mlflow:
        import mlflow

        mlflow.set_experiment("agentic-resume-job-skill-qlora")
        mlflow_ctx = mlflow.start_run()
        mlflow.log_params(
            {"model": args.model, "seed": args.seed, "epochs": args.epochs, "lora_r": 16}
        )

    trainer = SFTTrainer(
        model=model,
        args=training_args,
        train_dataset=dataset,
        peft_config=peft_config,
        dataset_text_field="text",
    )
    trainer.train()
    trainer.model.save_pretrained(args.out)  # saves LoRA adapter
    tokenizer.save_pretrained(args.out)

    if mlflow_ctx is not None:
        import mlflow

        mlflow.end_run()

    print(json.dumps({"adapter_dir": str(args.out), "seed": args.seed, "model": args.model}))


if __name__ == "__main__":
    main()
