"""LoRA-adapter inference for job-description -> skill JSON. Merged or adapter serving supported.

Heavy deps optional (`.[finetune]`). Does not fabricate; output is parsed JSON (schema-validated by caller).
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

PROMPT = "### Job Description\n{jd}\n### Skills JSON\n"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default="Qwen/Qwen2.5-3B-Instruct")
    parser.add_argument(
        "--adapter", type=Path, default=None, help="LoRA adapter dir; omit for base model."
    )
    parser.add_argument(
        "--merged", type=Path, default=None, help="Merged model dir; takes precedence."
    )
    parser.add_argument("--job-description", required=True)
    parser.add_argument("--max-new-tokens", type=int, default=256)
    args = parser.parse_args()

    try:
        import torch
        from transformers import AutoModelForCausalLM, AutoTokenizer
    except ImportError as exc:
        raise SystemExit("Install fine-tuning deps: pip install '.[finetune]'.") from exc

    if args.merged:
        model_id = str(args.merged)
        model = AutoModelForCausalLM.from_pretrained(model_id, device_map="auto")
        tokenizer = AutoTokenizer.from_pretrained(model_id)
    else:
        tokenizer = AutoTokenizer.from_pretrained(args.model)
        model = AutoModelForCausalLM.from_pretrained(args.model, device_map="auto")
        if args.adapter:
            from peft import PeftModel

            model = PeftModel.from_pretrained(model, str(args.adapter))  # LoRA-adapter inference
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token

    prompt = PROMPT.format(jd=args.job_description)
    inputs = tokenizer(prompt, return_tensors="pt").to(model.device)
    with torch.no_grad():
        out = model.generate(**inputs, max_new_tokens=args.max_new_tokens, do_sample=False)
    text = tokenizer.decode(
        out[0][inputs["input_ids"].shape[1] :], skip_special_tokens=True
    ).strip()
    # Return raw generation; caller validates against JobRequirements/skill schema.
    print(json.dumps({"raw": text}))


if __name__ == "__main__":
    main()
