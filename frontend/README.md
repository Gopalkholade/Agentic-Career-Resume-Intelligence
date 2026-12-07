# Agentic Resume Intelligence — Frontend

A TypeUI-guided, dark-first, three-pane **human-in-the-loop workbench** for the FastAPI
backend in this repository. Built for reviewing agent output, not for hiding it: every
rewrite is a diff, every placeholder must be replaced, and export stays locked until a
human approves.

- **Stack:** Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS v4 · TypeUI/Enterprise tokens
- **Backend:** FastAPI on `http://127.0.0.1:8000`, reached through a server-side proxy
- **Mode:** ships with a fully populated local demo; live runs replace it when the API is up

---

## Quick start

```bash
cd frontend
cp .env.example .env.local     # set BACKEND_URL / optional BACKEND_API_KEY
npm install
npm run dev                    # http://localhost:3000
```

Start the backend in a second terminal (from the repo root):

```bash
python -m agent.api.app        # or: uvicorn agent.api.app:app --port 8000
```

The UI works without the backend. The demo session (`Anthropic · Staff AI Engineer`) renders
the full review surface; the header shows `API OFFLINE` until `/health` succeeds.

### Environment

| Variable | Purpose |
| --- | --- |
| `BACKEND_URL` | FastAPI base URL used by the proxy (default `http://127.0.0.1:8000`) |
| `BACKEND_API_KEY` | Optional; forwarded as `X-API-Key` when the backend sets `APP_API_KEY` |

Both are **server-side only**. The browser never calls the backend directly, so no CORS
configuration is needed, and the key is never exposed via `NEXT_PUBLIC_*`.

---

## What the workspace does

**Left — Context & Inputs**
- Upload or paste a master resume. `app/api/extract/route.ts` extracts PDF (`unpdf`),
  DOCX (`mammoth`), JSON, TXT, and Markdown; JSON is flattened recursively.
- Maintain a structured **candidate fact ledger** with source, kind, evidence URL, and
  verified/claimed toggles. Facts are sent as `candidate_facts` and merged by the backend with
  facts derived from the resume text.
- Paste a job description or provide a job URL.
- Pick target seniority and optimization mode; both are appended to the JD as
  **candidate-tailoring hints** and explicitly labelled as *not job requirements*.
- `Analyze & Tailor Resume` streams the pipeline; `Stop Generation` aborts the fetch.
- Session history, backend/session stats, requirement education/certifications, and truth
  guardrails including grounded fact IDs.

**Center — Agent Workbench**
- Collapsible 4-stage timeline: JD Deconstructor → Gap Mapper → STAR Rewrite Agent →
  Hallucination & ATS Auditor.
- Keyword gap matrix (`matched` / `partial` / `missing`) filterable by status, with retrieved
  matcher evidence snippets (`fact_id`, source, score) for the selected keyword.
- Git-style bullet diff cards with rationale, word-level LCS highlighting, `[X]` placeholder
  verification, and per-bullet Accept / Reject / Edit / Reset.
- Bulk `Accept All Verified` (skips unresolved placeholders) and `Reset all diffs`.
- Once the server records an approve/reject decision, the review surface freezes so local
  DOCX/Markdown/LaTeX exports cannot drift from the server-rendered PDF.
- Sticky steering bar: refinement chips + free-form instruction. Steering starts a **new**
  `/analyze` run with the instruction appended; it never pretends to patch server state.
- Approved cover letter accordion and backend warning/error list.

**Right — Document**
- **Visual** preview of a true US-Letter page (816 × 1056 CSS px) scaled to the pane, so
  font sizes stay honest at any width.
- **ATS X-Ray** monospace parse buffer with contact/section detection, keyword highlighting,
  line numbers, and parser warnings.
- Typeface selector (Lato default, Carlito, PT Serif, Crimson Text) and template selector
  (`modern` / `executive` / `academic`), font scale 9.5–11pt, zoom, and `Auto-Fit to 1 Page`.
  Fonts are bundled TTFs served from `public/fonts/` (with SIL OFL licenses) and mirrored in
  `src/agent/assets/fonts/`, so the preview and the ReportLab PDF use the same glyphs.
- Page-cutoff line and page count derived from measured content height; click a bullet to
  jump to its diff.
- Export menu: PDF (`/finalize`), DOCX (`docx`), Markdown, LaTeX, clipboard, print.
  Every path is gated behind human approval.

---

## Architecture

```
app/
  layout.tsx                     Inter + JetBrains Mono, metadata
  page.tsx                       Workspace entry
  globals.css                    TypeUI tokens, paper/X-Ray/print styles
  api/backend/[...path]/route.ts server-side proxy (optional X-API-Key)
  api/extract/route.ts           PDF/DOCX/JSON/TXT/MD extraction
components/
  ui/                            button, badge, card, input, select, switch,
                                 slider, segmented, accordion, dropdown, …
  workspace/
    Workspace.tsx                3-pane split + condensed mobile switcher
    HeaderBar.tsx                session switcher, live ATS pill, health, export
    ContextSidebar.tsx           inputs, run/stop, guardrails, history
    CandidateFactEditor.tsx      structured candidate_facts ledger
    AgentWorkbench.tsx           timeline, gap matrix, evidence, diffs, steering
    ResumePaper.tsx              printable page renderer
    AtsXRay.tsx                  ATS parser view
    DocumentPreviewPane.tsx      Visual/X-Ray + page controls
lib/
  types.ts                       spec interfaces + backend/workspace types
  store.tsx                      reducer/context, analyze/approve, localStorage + backend sync
  api.ts                         typed backend client + proxy paths
  utils.ts                       parsing, gap/diff derivation, scoring, Markdown/LaTeX
  demo.ts                        demo + blank session factories
  export.ts                      PDF/DOCX/Markdown/LaTeX/clipboard/print
  diff.ts                        LCS word diff + placeholder helpers
```

### Backend contract

| Call | Use |
| --- | --- |
| `POST /analyze` | Runs the graph with `resume_text`, optional `candidate_facts`, and the JD; may block on `interrupt()` pending approval |
| `POST /approve` | Resumes with `approved`, optional `edits`, `reviewer`; one decision per trace |
| `GET /trace/{id}` | Events / next node / approval status |
| `GET /finalize/{id}` | Approved PDF; `409` before approval |
| `GET /sessions` | Durable workspace history (SQLite locally, Postgres in production) |
| `PUT /sessions/{id}` · `GET` · `DELETE` | Load / save / delete a workspace snapshot |
| `GET /artifacts/{id}` | Stored PDF export metadata + bytes |
| `GET /health` | Header status pill |

The backend returns `{trace_id, approval_status, interrupted, requirements, match, generation, errors}`.
It does **not** return diff-level data, so the workbench derives:

- `KeywordGap[]` from `match.matched_skills` / `partial_skills` / `missing_skills`
- `BulletDiff[]` by pairing `generation.resume_json` sections against the parsed master resume

Pending and rejected diffs intentionally fall back to the **original** bullet in both previews,
so the rendered page never shows unapproved text as if it were final. Accepted/edited bullets
drive the live ATS estimate (baseline + verified progress, capped).

### Human-in-the-loop semantics

- Placeholders such as `[X]` block `Accept All Verified` and the approve action.
- Demo sessions approve locally only; live sessions require a `trace_id` and call `/approve`.
- After approval or rejection, review mutations are locked (UI and reducer) until a new
  `/analyze` run starts. The server also rejects a second decision for the same trace with `409`.
- PDF export requires an approved live session; DOCX/Markdown/LaTeX are built from the same
  accepted text and remain behind the same UI gate.

### Persistence

Two layers, with an honest source-of-truth split:

- **`localStorage`** (`acri.workspace.v1`) is the instant offline cache and always hydrates first.
- **Backend sessions** are merged in once `/health` succeeds, so history survives a cleared
  browser or a different device. Local snapshots win for ids already present, preserving any
  unsynced edits; backend-only sessions are appended.
- Active non-demo sessions are saved with a 900 ms debounce to `PUT /sessions/{id}`. Demo
  sessions never leave the browser. Deleting a non-demo session also deletes the server copy.
- The Graph itself checkpoints to SQLite locally (`data/acri.sqlite3`) and can switch to
  Postgres with `ACRI_DB_BACKEND=postgres` + `ACRI_DATABASE_URL`; see the root README.

The demo can be reset from the session switcher; live runs replace the demo workspace fields
only when a response arrives.

---

## Verification

```bash
npm run typecheck     # tsc --noEmit
npm run build         # Next.js production build
```

Backend checks (from the repo root, using the project venv):

```bash
ruff check . && ruff format --check .
mypy src
pytest -q            # 61 tests
```

All of the above pass in this environment. The preview was also exercised in-browser at a
simulated 1200px viewport: left pane 24%, center 46%, right 30%, zero outer page scroll,
paper scaled to `0.406` inside the 360px pane, overflow/page-cutoff detection verified.
The structured fact ledger, persisted `candidate_facts` request body, matcher evidence panel,
and post-approval review freeze were exercised in-browser as well.

---

## Design system

See [`DESIGN.md`](./DESIGN.md) for the TypeUI adoption note, tokens, typography, layout
behavior, and the spec-conformance checklist.

---

## Known limitations (honest)

- **TypeUI hosted MCP was unavailable** (`https://mcp.typeui.sh/mcp` returned `401`, and the
  CLI no-ops without a TTY). The UI follows the open-source TypeUI Enterprise registry guidance
  and the repo spec tokens instead; no TypeUI package is vendored.
- **Demo ≠ live generation.** Demo diffs and scores are fixtures; live output depends on the
  backend and its grounded generation.
- **`/analyze` is synchronous and slow.** The UI advances stages on a timer for feedback and
  supports abort, but there is no server-side streaming. Abort cancels the browser request only;
  the FastAPI/LangGraph run is not cancelled server-side.
- **Durable persistence is single-service by default.** SQLite checkpoints and the local
  artifact directory survive restarts and are fine for one host, but they are not shared between
  replicas. Set `ACRI_DB_BACKEND=postgres`, `ACRI_CHECKPOINTER_BACKEND=postgres`, and
  `ACRI_STORAGE_BACKEND=r2` before scaling horizontally.
- **Schema management is startup `create_all`.** Appropriate for this single-service phase;
  add Alembic before running multi-version migrations.
- **Session merge is local-wins.** If the same session id exists in both `localStorage` and the
  backend, the local copy wins; backend-only sessions are appended to history.
- **Reviewer identity is fixed.** The frontend sends `reviewer: "web-workbench"`; there is no
  authenticated reviewer identity to send.
- **`/trace` is only partially surfaced.** Events and Langfuse status are shown; `next` and the
  trace-level `approval_status` are not rendered as separate controls.
- **PDF export** relies on the backend `/finalize` for live sessions and browser print for the
  demo; DOCX/Markdown/LaTeX are generated locally, so their pagination can differ from the
  server PDF. The review freeze prevents content drift after approval.
- **No authentication.** Put the proxy behind your own auth/reverse proxy before exposing it.
- Docker, Langfuse runtime, live LLM providers, QLoRA fine-tuning, CI, and cloud deploy remain
  unverified in this environment (see the root `README.md`).
