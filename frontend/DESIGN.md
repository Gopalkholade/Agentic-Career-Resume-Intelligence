# Design note — TypeUI-guided workspace

This note records how the frontend applies the TypeUI approach from
`Guide/frontend_architecture_typeui_specification.md`, the tokens it uses, and the
interaction rules that protect the product's core promise: **grounded output, human approval,
no fabricated facts.**

---

## 1. TypeUI adoption

The specification asked for a TypeUI-registry-driven build. The hosted MCP endpoint
(`https://mcp.typeui.sh/mcp`) returned `401 Unauthorized`, and the `typeui.sh` CLI silently
no-ops without a TTY, so no components could be pulled automatically.

Instead the build adopts the **open-source TypeUI Enterprise registry guidance** that the spec
is based on:

- dark-first neutral canvas + layered surfaces
- a single accent reserved for agent activity
- semantic status colors for match / warn / destructive
- 1px hairline borders, subtle elevation, restrained motion
- dense, keyboard-friendly controls sized for an IDE-style workspace

The spec's exact colors and interaction model override the generic registry defaults. No
TypeUI package is vendored or claimed; this is a faithful implementation of the guidance.

---

## 2. Tokens

Defined once in `app/globals.css` (`@theme`) and consumed through Tailwind utilities.

| Token | Value | Role |
| --- | --- | --- |
| `canvas` | `#09090B` | app background |
| `panel` | `#121215` | left/right panes |
| `panel-2` | `#111827` | elevated surfaces / cards |
| `line` | `#27272A` | borders and separators |
| `agent` | `#6366F1` | agent activity, focus, primary action |
| `agent-soft` | `#A5B4FC` | agent text on dark |
| `match` | `#10B981` | matched / accepted / approved |
| `warn` | `#F59E0B` | partial / pending / review |
| `danger` | `#F43F5E` | missing / rejected / destructive |
| `paper` | `#FFFFFF` | document surface |
| `ink` | `#111827` | document text |

Semantic mapping is consistent across the app:

- **Accepted** → emerald dot + emerald diff insertion
- **Pending** → amber dot; preview shows the original text
- **Rejected** → rose dot; preview shows the original text
- **Edited** → indigo dot (human change, not agent change)
- **Placeholder** → amber inline chip (`[X]`), never silently removed

---

## 3. Typography

- **UI:** Inter (`--font-sans`) with tighter tracking for headings and labels.
- **Data / ATS / X-Ray:** JetBrains Mono (`--font-mono`) for scores, keyword pills, trace
  timings, parser line numbers, and metadata readouts.
- **Document:** the paper renders at the selected `9.5–11pt`; the surrounding preview scales
  the whole page rather than faking the font size, so what you see is what prints.

---

## 4. Layout

```
┌──────────────────────────────────────────────────────────────┐
│ HeaderBar — session switcher · ATS baseline→live · export    │  auto
├───────────────┬──────────────────────────┬───────────────────┤
│ Context 24%   │ Agent Workbench 46%      │ Document 30%      │  100vh
│ (inputs)      │ (trace · gaps · diffs)   │ (visual / X-Ray)  │  no outer scroll
└───────────────┴──────────────────────────┴───────────────────┘
```

- The shell is exactly `100vh`; only inner panes scroll.
- Pane dividers are draggable (`pointer` capture, clamped widths).
- Below `1024px` the shell switches to a condensed single-pane switcher
  (Context / Workbench / Preview) instead of stacking three scrolling columns.
- The document pane uses a fixed 816 × 1056px letter page with fit-to-width scaling, so the
  30% pane stays proportional. Page-cutoff lines are positioned in scaled space and hidden
  in print.

---

## 5. Component behavior

| Surface | Behavior |
| --- | --- |
| ATS pill | Animates baseline → live; live score rises only with accepted diffs and accepted keyword coverage, capped to avoid false precision |
| Timeline | Four stages; progress is simulated while `/analyze` is in flight, with an explicit `Stop Generation` abort |
| Gap matrix | Filter by all / missing / partial / matched; selecting a keyword scrolls to related diffs and surfaces retrieved matcher evidence (`fact_id`, source, score) |
| Fact ledger | Structured candidate facts with source, kind, evidence URL, and verified/claimed toggles; sent as `candidate_facts` |
| Diff card | Word-level LCS insert/delete highlighting; rationale; placeholder input; Accept / Reject / Edit / Reset; all review controls freeze after the server records a decision |
| Bulk actions | `Accept All Verified` refuses to accept bullets containing unresolved placeholders; `Reset all diffs` restores pending |
| Steering | Chips and free text start a *new* analysis with hints appended to the JD; the UI never edits backend state in place |
| Preview | Visual ↔ X-Ray; template, font scale, zoom, auto-fit; overflow warning with page count |
| Export | Locked until approval; PDF proxied to `/finalize`; DOCX/Markdown/LaTeX generated locally from accepted text |

Keyboard and accessibility details: real buttons for actions, `aria-label`s on icon controls,
visible focus rings, `role="separator"` on draggable dividers, Enter/Space activation on
preview bullets, and `prefers-reduced-motion` collapsing animation.

---

## 6. Conformance checklist

- [x] Dark-first 3-pane IDE workspace, `100vh`, zero outer scroll
- [x] Exact spec palette, Inter + JetBrains Mono
- [x] Header session switcher, animated ATS pill, export menu (PDF/DOCX/MD/LaTeX)
- [x] Master resume upload/select, structured candidate facts, JD paste/URL, seniority + optimization mode
- [x] `Analyze & Tailor Resume` / `Stop Generation`
- [x] Collapsible 4-stage timeline
- [x] Keyword gap pills (matched / partial / missing) with retrieved evidence snippets
- [x] Git-style bullet diffs with rationale, `[X]` verification, Accept/Reject/Edit, bulk verified accept
- [x] Post-decision review freeze so approved exports cannot drift
- [x] Sticky steering bar with chips + instruction input
- [x] Visual print preview vs ATS X-Ray toggle
- [x] Page-cutoff line + overflow/page-count detection
- [x] Template selector, 9.5–11pt font scale, `Auto-Fit to 1 Page`
- [x] Spec TypeScript interfaces (`DiffStatus`, `AgentStep`, `KeywordGap`, `BulletDiff`, `ResumeIntelligenceState`)
- [x] Approval gating for export and placeholder-safe acceptance

Known deviations are listed in [`README.md`](./README.md#known-limitations-honest): the hosted
TypeUI MCP was unreachable, and the backend does not expose diff-level events, so gap/diff
views are derived client-side from the real response. Structured facts, matcher evidence,
requirement education/certifications, and grounded fact IDs use the real backend contract.
