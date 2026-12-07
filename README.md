# Agentic Career & Resume Intelligence

Single production-grade repository upgrading **Resumekit / ATS-Resume-Scanner / autobotjob-main** into an **agentic multi-agent** system:
ingest job descriptions, extract structured requirements, match against a candidate profile with **hybrid retrieval (dense vector + BM25 + RRF)**,
identify **skill gaps**, generate a **tailored resume + cover letter** grounded only in verified facts, with **human-in-the-loop approval**.

Follows `Guide/copilot-instructions.md` + `Guide/project-flow.md`. Achievements ledger: `Guide/updates.txt`.

## Status (honest)

- **Built:** typed Pydantic v2 schemas; LangGraph `StateGraph`; 4 required nodes; `interrupt()` human-in-the-loop; **durable checkpoints, app database, and artifact storage**; pure testable nodes; hybrid retrieval; no-fabrication grounding; FastAPI (`/analyze`, `/approve`, `/finalize/{id}`, `/trace/{id}`, `/sessions`, `/artifacts/{id}`, `/health`); job ingestion (Greenhouse/Lever + text, ported `safe_filename`/`extract_job_id`/`clean_text`/`html_to_text`/atomic-write); CandidateFact store; optional LLM client + Langfuse wrapper; QLoRA/PEFT scripts; offline evals; Docker; CI.
- **Verified in this environment:** `ruff check`, `ruff format --check`, `mypy src`, `pytest -q` (81 tests incl. evals), `python -m eval.run`. No secrets committed.
- **NOT verified here:** Docker build (no Docker daemon checked), `docker compose up`, self-hosted Langfuse runtime, real LLM calls (no keys), **QLoRA fine-tuning was NOT run** (no GPU + no `.[finetune]` + no model download); **no fine-tuned-vs-base numbers are fabricated**. `fine_tuning/results.md` says NOT_RUN. CI YAML added but not run on GitHub.

## Architecture

```
JobRequirementExtractor → SkillGapSemanticMatcher → TailoredResumeCoverLetterGenerator → HumanInTheLoopApproval
        structured JSON                hybrid dense+BM25 RRF                 grounded only in verified facts       interrupt()
        (no invented fields)            matched/missing/partial + evidence    Markdown + structured JSON + PDF      checkpoint + edit-and-resume
```

- **JobRequirementExtractor** output schema: `{ title, company, required_skills[], preferred_skills[], responsibilities[], seniority, years_experience, education[], certifications[], keywords[], domain }`, `extra="forbid"`, schema-validated, no invented fields. **Provider-backed + wired** in graph (`job_requirement_extractor_async`): any major provider (see LLM providers); `JOB_EXTRACTOR_PROVIDER` / `JOB_EXTRACTOR_MODEL` / `JOB_EXTRACTOR_BASE_URL`; optional QLoRA-served; schema-validate + one retry; **deterministic fallback** `job_requirement_extractor` when unconfigured or invalid. Fine-tuned model id honored.
- **SkillGapSemanticMatcher** hybrid retrieval over `CandidateFact[]`; Reciprocal Rank Fusion; emits `matched_skills`, `missing_skills`, `partial_skills`, `match_score`, `evidence`. Matches require evidence; nothing invented. Verified facts are preferred; claimed facts are used only when no verified facts exist. Set `EMBEDDING_MODEL` + install `.[semantic]` to use real sentence-transformer embeddings; otherwise it uses a deterministic hashing embedder.
- **TailoredResumeCoverLetterGenerator** uses **verified** facts + retrieved evidence only; no invented experience/employers/skills; `ungrounded_flags`; structured JSON → Markdown → PDF (`render_pdf_bytes`). Skill bullets are relevance-filtered to the matched requirements. PDF layout uses ReportLab Platypus with **embedded SIL OFL typefaces** (Lato default, plus Carlito, PT Serif, Crimson Text); ligature substitution is disabled so ATS text extraction stays exact.
- **HumanInTheLoopApproval** `interrupt()` before final output / file writes / external APIs; explicit approval; edit-and-resume; durable checkpoints (SQLite locally, Postgres in production). Final PDF is gated by `GET /finalize/{id}` and returns `409` until approval.

## Run

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate
pip install -e ".[dev]"
cp .env.example .env   # no real secrets

python -m agent.api.app                 # FastAPI on :8000  (also `uvicorn agent.api.app:app`)
```

`POST /analyze` `{job_description|job_url, resume_text|candidate_facts}` → runs graph → **waits for approval**.
`POST /approve` `{trace_id, approved, edits?, reviewer?}` → resumes.
`GET /finalize/{id}` → approved PDF (`409` before approval). Optional layout query params (never content): `font=lato|carlito|pt-serif|crimson-text` (default `lato`), `template=modern|executive|academic` (default `modern`), `scale=8.5..13` (default `10`). Also `GET /trace/{id}`, `GET /health`.
`GET|PUT|DELETE /sessions[/{id}]` → durable workspace snapshots; `GET /artifacts/{id}` → stored exports.

Set `APP_API_KEY` to require `X-API-Key` on every endpoint except `/health`. `/analyze` rejects non-HTTP(S), localhost, private-IP, and single-label job URLs, and revalidates redirects.

On first start the app creates `data/acri.sqlite3` and `data/artifacts/` (git-ignored). The frontend keeps `localStorage` as an instant offline cache and syncs non-demo sessions with the backend when `/health` succeeds.

Frontend: `frontend/` is a Next.js + TypeScript + Tailwind workbench that calls `/analyze` with resume text plus structured `candidate_facts`, renders the trace/match/evidence/preview, freezes review after the server records a decision, posts `/approve`, and gates PDF export behind `/finalize`. See `frontend/README.md` and `frontend/DESIGN.md`.

## Optional style pass (fact-preserving)

`ACRI_STYLE_PASS=true` enables a deterministic, offline pass that varies the cover letter's **boilerplate** phrasing (opening, skill/project prefix, closing). Resume bullets, `grounded_fact_ids`, and `ungrounded_flags` are never touched. `apply_cosmetic_pass(generation, proposed_cover_letter_markdown=...)` also accepts an external rewrite, but only if it introduces no new proper noun/number and preserves the cover-letter structure; otherwise the original text is returned unchanged. This is a readability pass, **not** an AI-detector evader — detectors are unreliable and are not a standard resume screening step.

Rendering fixes in the same generator: multi-line resume blobs are flattened into single bullets with bare section labels removed, comma-separated skill facts become one skill per bullet (deduped), and a missing company produces `Dear Hiring Team,` instead of `Dear your team hiring team,`.

## Persistence, checkpoints & artifacts

Local development is zero-cost and durable across restarts. Production uses the same code with environment-only switches:

| Concern | Local default | Production switch | Notes |
| --- | --- | --- | --- |
| App data (traces, events, sessions, artifact metadata) | SQLite `data/acri.sqlite3` via SQLAlchemy | `ACRI_DB_BACKEND=postgres` + `ACRI_DATABASE_URL` | Use a dedicated app database/role, separate from Langfuse's DB |
| LangGraph checkpoints (HITL resume) | SQLite file via `AsyncSqliteSaver` | `ACRI_CHECKPOINTER_BACKEND=postgres` + `ACRI_DATABASE_URL` | Persists pending approvals across restarts and workers |
| Generated artifacts (PDF) | Local `data/artifacts/` | `ACRI_STORAGE_BACKEND=r2` + `R2_*` | S3-compatible API; install `.[storage]` |

```bash
pip install -e ".[dev]"                 # SQLite path is included
pip install -e ".[postgres,storage]"    # production Postgres + R2 drivers
```

Postgres URLs may use the SQLAlchemy driver form (`postgresql+psycopg://...`); the checkpointer converts it to a libpq DSN automatically. `ACRI_CHECKPOINTER_BACKEND=auto` follows `ACRI_DB_BACKEND`; set it to `memory` only for tests. Tables are created on startup (`create_all`) for this single-service deployment; introduce Alembic before multi-version migrations.

When reusing the Compose Postgres server (or any shared server), keep the app separate from Langfuse's own database:

```bash
docker compose exec langfuse-db psql -U langfuse -c "CREATE ROLE acri_app LOGIN PASSWORD '<strong-password>'"
docker compose exec langfuse-db psql -U langfuse -c "CREATE DATABASE acri_app OWNER acri_app"
# .env
# ACRI_DB_BACKEND=postgres
# ACRI_DATABASE_URL=postgresql+psycopg://acri_app:<strong-password>@langfuse-db:5432/acri_app
```

## Verify

```bash
ruff check . && ruff format --check .
mypy src
pytest -q                 # unit + eval
python -m eval.run        # extraction precision + hallucination report
```

Coverage target ≥85%; no mocks hiding real failure modes. Evals in `evals/`. Offline, no network/keys needed.

## LLM providers (major providers supported)

Provider-agnostic `LLMClient` (`src/agent/llm/client.py`), select `LLM_PROVIDER` (or `JOB_EXTRACTOR_PROVIDER`):

**OpenAI-compatible** (`/v1/chat/completions`, Bearer): `openai`, `openai-compatible`, `ollama`, `vllm`, `lmstudio`, `openrouter`, `groq`, `together`, `fireworks`, `mistral`, `deepseek`, `perplexity`, `litellm`. Set `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`. Local/keyless: Ollama/vLLM/LM Studio/LiteLLM; local LoRA serving works via `JOB_EXTRACTOR_BASE_URL`. 

**Native adapters** (HTTP via httpx; no provider SDK required): 
- `anthropic` (`/v1/messages`, `x-api-key`, `ANTHROPIC_API_KEY`, `anthropic-version`)
- `gemini` (`/v1beta/models/{model}:generateContent`, `GEMINI_API_KEY`/`GOOGLE_API_KEY`)
- `azure-openai` (`/openai/deployments/{deployment}/chat/completions?api-version=...`, `api-key`, `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_API_KEY`, `AZURE_OPENAI_API_VERSION`)
- `bedrock` (AWS Bedrock `converse`; optional `boto3` `.[providers]`; `AWS_REGION` + IAM/keys; `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`)
- `cohere` (`/v2/chat`, `COHERE_API_KEY`)
- `litellm` (optional `litellm` `.[providers]`, `litellm.acompletion`, falls back to OpenAI-compatible LiteLLM proxy)

Provider key env vars (see `.env.example`); `LLM_API_KEY` overrides. **No secrets committed; prod uses Key Vault/Secrets Manager.** 

**Honesty:** adapters are implemented; **not tested against live provider keys here**. `JobRequirementExtractor` validates output and falls back deterministically. **"all major providers" = major APIs + any OpenAI-compatible/LiteLLM; not literally every model on earth.** 

## LLMOps (Langfuse) + MLflow

- **Langfuse** self-hosted via Docker (`docker-compose.yml`); trace every LLM call (prompt, latency, tokens, cost, output); `LANGFUSE_*` env. `agent.llm.client.LLMClient` wraps calls; `agent.llm.tracing.make_tracer`. No-op when unconfigured. Optional LLM deterministic fallback when no provider key.
- **MLflow** for fine-tuning tracking (separate); `MLFLOW_TRACKING_URI`.
- **Not committed:** API keys / model weights with secrets. `.env.example` only. Secrets in prod via **Azure Key Vault** / **AWS Secrets Manager**.

## Fine-tuning proof (QLoRA / PEFT) — reproducible, NOT fabricated

```bash
pip install -e ".[finetune]"          # transformers, peft, trl, bitsandbytes, accelerate, mlflow, datasets; Unsloth optional
python fine_tuning/build_dataset.py --out fine_tuning/data           # synthetic + curated job→skill JSON; held-out train/val/test; seed=42
python fine_tuning/train_qlora.py --model Qwen/Qwen2.5-3B-Instruct --out fine_tuning/adapter --mlflow   # QLoRA 4-bit; saves LoRA adapter; fixed seed
python fine_tuning/infer.py --model Qwen/Qwen2.5-3B-Instruct --adapter fine_tuning/adapter --job-description "..."   # LoRA-adapter inference; --merged for merged serving
python fine_tuning/benchmark.py --adapter fine_tuning/adapter --test fine_tuning/data/test.jsonl --out fine_tuning/results
```

Benchmark **base vs fine-tuned**: extraction **precision/recall/F1** on held-out test **and** latency **p50/p95** + **tokens/sec**; `results.md` + `metrics.json` + plot. Saved adapter; serve merged or LoRA. **Currently NOT_RUN here; no numbers invented.** See `fine_tuning/results.md`.

## Docker

```bash
docker build -t agentic-resume .
docker run --rm -p 8000:8000 agentic-resume     # GET :8000/health
# production drivers (Postgres + R2) baked into the image
docker build --build-arg EXTRAS=postgres,storage -t agentic-resume .
# app + self-hosted Langfuse + Postgres (set secrets in .env; no real secrets committed)
docker compose up
```

For Compose, set `ACRI_EXTRAS=postgres,storage` in `.env` to pass the same build arg.

Multi-stage, non-root, pinned. `.env.example`. Compose passes provider config + all `JOB_EXTRACTOR_*` overrides, and has a `/health` healthcheck. The API persists to the `acri-data` volume (`/app/data`). Compose Langfuse needs `NEXTAUTH_SECRET`, `SALT`, `LANGFUSE_DB_PASSWORD`, `LANGFUSE_ENCRYPTION_KEY` (32-byte hex), `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`. To use the shared Postgres server for app data, create a separate `acri_app` database/role and set `ACRI_DB_BACKEND=postgres` + `ACRI_DATABASE_URL`.

## CI

`.github/workflows/ci.yml`: on push/PR → checkout → install → `ruff` + `ruff format --check` → `mypy src` → `pytest` (unit + evals) → `python -m eval.run` → `docker build`. Fail on any error. Optional publish on tag. (Added; not run on GitHub here.)

## Cloud deploy (Azure Container Apps preferred / AWS)

Build image → push to registry → deploy. **Azure Container Apps**: `az containerapp create --image ... --target-port 8000 --env-vars ...`; secrets via **Key Vault** `--secrets` + `keyvaultref`. **AWS**: App Runner / ECS Fargate; secrets via **Secrets Manager**. Expose `/health`. Env: see `.env.example`. **Not executed here; documented.**

## Reused vs new

**Reused (ported logic; no secrets copied):**
- `nascript/extract_job_descriptions.py` + `nascript/generate_resumes.py`: job ingestion, **Greenhouse/Lever** APIs + strict scraping, **job-id**, `safe_filename_part`, UTF-8, CSV patterns, **atomic writes**, Gemini/ResumeKit ideas.
- `Resumekit/resumekit-api`: FastAPI + PDF compile + `/api/v1/ingest/job-description` + `/audit` patterns; resume parsing/targeted resume.
- `Resumekit/resumekit-client` (Kotlin): reference.
- `ATS-Resume-Scanner`: Gemini ATS scanner + Streamlit prompts/UI ideas.
- `autobotjob-main`: Telegram job-URL source (optional).
- Candidate facts source: resume + GitHub repos/profile; verified-vs-claimed flags. (e.g. `nascript/Job_skills_extracted.md`, `github_gopalkholade_dump.md`, `github_repos.json`.)

**New:** LangGraph multi-agent orchestration + HITL, typed `AgentState`, hybrid RRF retrieval, no-fabrication grounding, FastAPI `/analyze`/`/approve`/`/trace`, Langfuse wrapper, QLoRA proof + benchmark, pytest evals (precision + hallucination), Docker + compose + CI. Mark reused/new honestly. No secrets.

## Coding standards

Python 3.11+; `from __future__ import annotations`; type hints; Pydantic v2; `src/` layout; pinned deps; `.env.example`; ruff + mypy; pytest + pytest-asyncio; deterministic seeds; no hallucination; honest reporting; scoped changes.
