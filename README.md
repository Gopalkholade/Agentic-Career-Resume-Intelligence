# Agentic Career & Resume Intelligence

An agentic, fact-grounded resume tailoring system that combines LangGraph orchestration,
hybrid retrieval, structured LLM extraction, durable human approvals, and a Next.js
TypeUI-style workbench.

The system turns a job description or job URL and a candidate resume/fact ledger into:

- structured job requirements;
- matched, partially matched, and missing skills;
- evidence-backed skill-gap analysis;
- a tailored resume and cover letter;
- a reviewable PDF export gated by human approval.

Candidate output is grounded in verified or claimed candidate facts supplied to the system.
The generator records ungrounded fields rather than silently inventing experience or employers.

## Repository layout

| Path | Purpose |
| --- | --- |
| `src/agent/` | LangGraph pipeline, schemas, retrieval, LLM clients, persistence, storage, and API |
| `frontend/` | Next.js/React/TypeScript human-in-the-loop workbench |
| `tests/` | Unit and integration tests |
| `evals/` | Extraction, hallucination, schema, and regression evaluations |
| `fine_tuning/` | QLoRA dataset, training, inference, and benchmark scripts |
| `Guide/` | Architecture, implementation, and project guidance |
| `Dockerfile` | Multi-stage, non-root Python 3.11 backend image |
| `docker-compose.yml` | Backend, self-hosted Langfuse, and Langfuse Postgres |

## Pipeline

```text
Job description or URL
        |
        v
JobRequirementExtractor
        |
        v
SkillGapSemanticMatcher  <--- CandidateFact ledger / resume facts
        |                       dense vectors + BM25 + RRF
        v
TailoredResumeCoverLetterGenerator
        |
        v
HumanInTheLoopApproval
        |
        +-- pending: LangGraph interrupt() waits for a decision
        +-- rejected: trace remains rejected
        +-- approved: PDF export becomes available
```

### Processing stages

1. **JobRequirementExtractor** normalizes the posting into Pydantic-validated
   `JobRequirements`. A provider-backed extractor is used when configured; otherwise the
   deterministic fallback is used.
2. **SkillGapSemanticMatcher** searches candidate facts with BM25 and optional dense
   embeddings, merges rankings with reciprocal rank fusion, and records evidence.
3. **TailoredResumeCoverLetterGenerator** produces structured resume/cover-letter JSON,
   Markdown, grounded fact IDs, and ungrounded flags.
4. **HumanInTheLoopApproval** pauses before completion or export using `interrupt()`.
   Approval, rejection, and reviewer edits are resumed through the same persisted graph state.

### Grounding and rendering

- `CandidateFact` records can be verified or claimed.
- Retrieval prefers verified evidence and falls back to claimed evidence only when needed.
- Generated resume bullets are relevance-filtered against matched requirements.
- The optional `ACRI_STYLE_PASS` changes cover-letter boilerplate only; it does not modify
  facts, resume bullets, grounded IDs, or ungrounded flags.
- ReportLab PDF rendering is fact-neutral with respect to approved content. Layout choices
  include Lato, Carlito, PT Serif, and Crimson Text, with modern, executive, or academic
  templates.

## Backend quick start

Requirements:

- Python 3.11+
- Git
- Optional Node.js/npm 20+ for the frontend

```bash
python -m venv .venv
# Windows
.venv\Scripts\activate
# macOS/Linux
# source .venv/bin/activate

python -m pip install --upgrade pip
python -m pip install -e ".[dev]"
copy .env.example .env       # Windows
# cp .env.example .env       # macOS/Linux

python -m agent.api.app
```

The API listens on `http://127.0.0.1:8000` by default. Interactive documentation is available
at `http://127.0.0.1:8000/docs`.

On first startup, the local runtime creates `data/acri.sqlite3` and `data/artifacts/`.

## Frontend quick start

In a second terminal:

```bash
cd frontend
copy .env.example .env.local       # Windows
# cp .env.example .env.local       # macOS/Linux
npm install
npm run dev
```

Open `http://localhost:3000`. The workbench includes a local demo and uses the FastAPI proxy
under `app/api/backend/[...path]`. Demo sessions are browser-only; live sessions are persisted
through the backend.

Useful frontend checks:

```bash
npm run typecheck
npm run build
```

The browser-facing proxy variables are `BACKEND_URL` and `BACKEND_API_KEY`; they are server-side
variables and must not be renamed with a `NEXT_PUBLIC_` prefix.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Liveness check; always exempt from API-key authentication |
| `POST` | `/analyze` | Start or resume a tailoring run and create a server-issued trace ID |
| `POST` | `/approve` | Approve/reject a pending trace or submit reviewer edits |
| `GET` | `/trace/{trace_id}` | Read trace events, next graph nodes, status, and Langfuse configuration |
| `GET` | `/finalize/{trace_id}` | Download the approved PDF |
| `GET` | `/sessions` | List durable workspace snapshots |
| `GET` | `/sessions/{session_id}` | Read a snapshot |
| `PUT` | `/sessions/{session_id}` | Create or update a snapshot |
| `DELETE` | `/sessions/{session_id}` | Delete a snapshot |
| `GET` | `/artifacts/{artifact_id}` | Download a stored artifact |

Set `APP_API_KEY` to protect non-health endpoints. Send it as `X-API-Key`.

### Analyze example

```bash
curl -X POST http://127.0.0.1:8000/analyze ^
  -H "Content-Type: application/json" ^
  -d "{\"job_description\":\"Senior Python engineer with FastAPI, PostgreSQL, and LangGraph experience.\",\"resume_text\":\"Python engineer with FastAPI and PostgreSQL experience. Built distributed APIs and reviewable data pipelines.\"}"
```

PowerShell users can avoid shell escaping with `Invoke-RestMethod` or an API client. The
request accepts either `job_description` or `job_url`, plus `resume_text`,
`candidate_facts`, optional `hints`, and a trace ID is always generated by the server.

### Approval and export

```json
{
  "trace_id": "<trace-id>",
  "approved": true,
  "edits": null,
  "reviewer": "reviewer-name"
}
```

```text
POST /approve
GET  /finalize/{trace-id}?font=lato&template=modern&scale=10
```

`/finalize` returns `409` until the trace is approved. PDF layout parameters:

- `font`: `lato`, `carlito`, `pt-serif`, or `crimson-text`
- `template`: `modern`, `executive`, or `academic`
- `scale`: `8.5` through `13`

## Configuration

### Extraction and embeddings

| Variable | Purpose |
| --- | --- |
| `LLM_PROVIDER` | Provider adapter, default `openai` |
| `LLM_API_KEY` | Default provider API key |
| `LLM_BASE_URL` | OpenAI-compatible base URL |
| `LLM_MODEL` | Default model |
| `JOB_EXTRACTOR_*` | Optional provider/model/base URL/API key override for extraction |
| `EMBEDDING_MODEL` | Sentence-transformer model; blank uses deterministic hashing |
| `ACRI_STYLE_PASS` | Enables the fact-preserving cover-letter style pass |

With no provider configured, the pipeline uses deterministic fallback extraction and generation.
To use semantic embeddings, install `.[semantic]`.

### Supported provider families

The LLM client supports OpenAI-compatible APIs and native adapters for Anthropic, Gemini,
Azure OpenAI, AWS Bedrock, and Cohere. OpenAI-compatible targets include Ollama, vLLM,
LM Studio, OpenRouter, Groq, Together, Fireworks, Mistral, DeepSeek, Perplexity, LiteLLM,
and custom `/v1/chat/completions` endpoints.

Use provider-specific keys from `.env.example` or `LLM_*` as the common override. Provider
integration is code-complete, but live credentials and live provider behavior are not validated
unless the operator runs them.

## Persistence

| Concern | Local default | Production switch |
| --- | --- | --- |
| Application database | SQLite `data/acri.sqlite3` | `ACRI_DB_BACKEND=postgres` + `ACRI_DATABASE_URL` |
| LangGraph checkpoints | SQLite checkpointer | `ACRI_CHECKPOINTER_BACKEND=postgres` |
| Generated artifacts | `data/artifacts/` | `ACRI_STORAGE_BACKEND=r2` + `R2_*` |
| Browser snapshots | `localStorage` | `/sessions` backend API |

```bash
python -m pip install -e ".[postgres,storage]"
```

Postgres database URLs may use `postgresql+psycopg://...`; the checkpointer also accepts
`postgresql://...`. `ACRI_CHECKPOINTER_BACKEND=auto` follows `ACRI_DB_BACKEND`.
SQLite and local artifacts are suitable for a single host, not horizontally shared replicas.

Startup creates the required SQLAlchemy tables. Before multi-version migrations, add an
explicit migration tool such as Alembic.

## LLMOps

Langfuse tracing is optional and is activated through `LANGFUSE_PUBLIC_KEY`,
`LANGFUSE_SECRET_KEY`, and `LANGFUSE_HOST`. `make_tracer()` is a no-op unless configured.
The Docker Compose stack runs self-hosted Langfuse v2 and a separate Langfuse Postgres database.

MLflow is separate and is used for optional fine-tuning run tracking via
`MLFLOW_TRACKING_URI`.

Keep API keys, Langfuse secrets, database passwords, and model credentials outside source control.

## Fine-tuning

QLoRA scripts are available for building a job-to-skills dataset, training a compact model,
running LoRA or merged inference, and benchmarking base versus fine-tuned extraction.

```bash
python -m pip install -e ".[finetune]"

python fine_tuning/build_dataset.py --out fine_tuning/data
python fine_tuning/train_qlora.py ^
  --model Qwen/Qwen2.5-3B-Instruct ^
  --out fine_tuning/adapter ^
  --mlflow

python fine_tuning/infer.py ^
  --model Qwen/Qwen2.5-3B-Instruct ^
  --adapter fine_tuning/adapter ^
  --job-description "..."

python fine_tuning/benchmark.py ^
  --adapter fine_tuning/adapter ^
  --test fine_tuning/data/test.jsonl ^
  --out fine_tuning/results
```

Fine-tuning benchmarks should report held-out precision, recall, F1, p50/p95 latency, and
tokens/sec. The benchmark is not run in this environment, and [fine_tuning/results.md](./fine_tuning/results.md)
explicitly records `NOT RUN` rather than inventing metrics.

## Verification

Backend:

```bash
ruff check .
ruff format --check .
mypy src
pytest -q
python -m eval.run
```

Frontend:

```bash
cd frontend
npm run typecheck
npm run build
```

There is no need for live API keys or network access for the deterministic/offline test paths.
The test suite and evaluation commands describe the project baseline, but pass status should
be rechecked in a prepared environment after dependency installation.

## Docker

Build and run the backend directly:

```bash
docker build -t agentic-resume .
docker run --rm -p 8000:8000 agentic-resume
```

Build production persistence/storage extras:

```bash
docker build --build-arg EXTRAS=postgres,storage -t agentic-resume .
```

Run the application plus Langfuse:

```bash
copy .env.example .env       # Windows
# cp .env.example .env       # macOS/Linux
docker compose up --build
```

Set `ACRI_EXTRAS=postgres,storage` in `.env` to include optional Python drivers in the Compose
build. Compose requires Langfuse database/password/encryption values listed in `.env.example`.

For a fresh deployment, also configure `APP_API_KEY`, persistence variables, provider credentials,
and secret-storage integration appropriate to the target platform.

## CI and deployment

The GitHub Actions workflow at `.github/workflows/ci.yml` is intended to run linting, formatting,
type checks, tests, evaluation, and a Docker build. It should be treated as repository automation
that requires a successful run on GitHub as a verification step.

The container can be deployed to Azure Container Apps, AWS App Runner, ECS/Fargate, or another
container platform. Production deployments should:

- use a secret manager rather than plain environment files;
- expose `/health` for platform probes;
- run Postgres and R2/object storage for shared replicas;
- put authentication around the frontend/backend if publicly exposed;
- add database migrations before schema evolution;
- pin models and provider endpoints for reproducible behavior.

Live Docker builds, Langfuse runtime, live LLM calls, fine-tuning, GitHub Actions, and cloud
deployments are environment-dependent and should not be reported as complete until they are
actually exercised.

## Known boundaries

- `/analyze` is synchronous; the frontend does not receive server-side progress streaming.
- Abort in the browser cancels the client request and is not guaranteed to cancel the server run.
- SQLite and local artifact storage survive restarts on one host but do not share state across
  replicas.
- Session synchronization uses backend-only snapshots plus local-wins merging for IDs that exist
  in both storage locations.
- `/trace` exposes trace events and status; it is not an authenticated audit or user-management
  system.
- The frontend proxy is not a substitute for application authentication.
- The fact-grounding and evaluation mechanisms reduce hallucinations but do not mathematically
  guarantee that every provider, user edit, or browser display is factually correct..
