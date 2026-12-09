# Planorama Architecture

## Architectural Boundaries

Planorama uses a single-origin, modular ES-Module architecture with three cleanly separated layers and zero third-party runtime dependencies:

| Layer                              | Directory                                               | Responsibility                                                                                                                                                                                                         | Runs On                  |
| ---------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| **Isomorphic Domain & Validation** | [`shared/`](../shared)                                  | Constants, INR integer-paise arithmetic, deterministic intake parsing, event/plan normalization, deterministic validator, readiness calculator, deterministic demo engine                                              | Browser + Node.js server |
| **Backend Services & Agents**      | [`src/server/`](../src/server)                          | HTTP routing, security middleware, Gemini Interactions API adapter (`v1/interactions`), Mastermind / Workhorse / Devil's Advocate prompts & schemas, bounded orchestrator, A4 PDF generator                            | Node.js server           |
| **Accessible Frontend Studio**     | [`public/`](../public) & [`src/client/`](../src/client) | Semantic HTML, CSS design tokens (`Forest`, `Teal`, `Sage`, `Amber`, `Jade`, `Ivory`, `Ink`), DOM helpers, state & `localStorage` v3 migration, Web Speech voice controller, landing + 7-tab workspace + library views | Browser                  |

Keeping domain math and validation in `shared/` prevents drift between live browser edits (e.g., changing a line item or schedule slot triggers instant deterministic checks) and server-side orchestrator validation.

## Orchestration Pipeline Overview

```mermaid
flowchart TD
  U[Voice, Text, or Manual Intake] --> V{All 4 Required Fields Valid & Confirmed?}
  V -- Missing, Ambiguous, or Invalid --> Q[Targeted Follow-up Question]
  Q --> U
  V -- Confirmed Brief --> M[Agent 1: Mastermind\nDecompose steps, budget targets & acceptance criteria]
  M --> W[Agent 2: Workhorse\nGenerate tailored budget, schedule, checklist & risks]
  W --> D[Deterministic Validator\nMinor-unit paise math, overlaps & dependency cycles]
  D --> DA[Agent 3: Devil's Advocate\nAudit feasibility, safety, capacity & costs]
  DA --> C{Blocking Issues == 0\nand Approved?}
  C -- Yes: Early Stop --> R[Reviewed Plan Returned]
  C -- No & Round < Max --> W
  C -- Max Rounds Reached --> B[Best Draft Returned\nUnresolved Blockers Highlighted]
```

## Detailed Agent Collaboration Sequence

Each Gemini execution makes distinct `POST https://generativelanguage.googleapis.com/v1/interactions` invocations per stage with stage-specific `system_instruction` and JSON Schema (`response_format`). Observable progress events stream to the client as `application/x-ndjson` lines (`stage`, `trace`, `draft`, `result`, `error`) without exposing private chain-of-thought.

```mermaid
sequenceDiagram
  autonumber
  actor User as Organizer (Browser)
  participant Orch as Orchestrator (src/server/agents)
  participant MM as Mastermind Agent
  participant WH as Workhorse Agent
  participant Val as Deterministic Validator (shared/)
  participant DA as Devil's Advocate Agent

  User->>Orch: Confirmed event brief + maxIterations (1..5, default 3)
  Orch-->>User: NDJSON stage: Mastermind analyzing constraints
  Orch->>MM: Compact event brief + acceptance objectives
  MM-->>Orch: Structured blueprint (steps, category caps, schedule bounds)
  Orch-->>User: NDJSON trace: Mastermind completed

  loop Round 1 to maxIterations (early stop on pass)
    Orch-->>User: NDJSON stage: Workhorse drafting / revising round R
    Orch->>WH: Blueprint + brief + prior correction requests (if R > 1)
    WH-->>Orch: Structured draft (budget, schedule, checklist, risks)
    Orch->>Val: validatePlan(draft, event)
    Val-->>Orch: Blocking errors + warnings (paise math, overlaps, cycles)
    Orch-->>User: NDJSON draft + validation findings
    Orch-->>User: NDJSON stage: Devil's Advocate auditing round R
    Orch->>DA: Blueprint + draft + authoritative deterministic findings
    DA-->>Orch: Structured audit (approved bool + actionable corrections)
    Orch-->>User: NDJSON trace: audit summary & blockers

    alt approved == true AND deterministic blockingCount == 0
      Orch-->>User: NDJSON result: Approved reviewed plan (early stop)
    else blocking issues remain AND Round == maxIterations
      Orch-->>User: NDJSON result: Best draft with unresolved blockers flagged
    end
  end
```

## Key Architectural Decisions

- **Direct Gemini Interactions API (`POST /v1/interactions`) via native `fetch`:** Eliminates external SDK runtime dependencies while enforcing JSON Schemas (`TextResponseFormat` with `mime_type: 'application/json'`), passing `store: false`, capturing exact `usage` tokens, classifying `401` / `400` / `429` (rate vs quota) / `503` / timeout errors, and honoring `AbortSignal` cancellation.
- **Minor-unit integer paise arithmetic ([`shared/money.mjs`](../shared/money.mjs)):** Every INR calculation operates in integer paise (`1 INR = 100 paise`) to prevent floating-point drift.
- **Deterministic authority & edit invalidation ([`shared/validation.mjs`](../shared/validation.mjs)):** Deterministic validation is authoritative for arithmetic, ceiling overruns, time ranges, overlaps, checklist phases, and task dependency cycles. Any manual edit in the workspace immediately clears the prior AI approval badge, marks `edited: true`, reruns deterministic validation, recalculates 6-criterion deterministic readiness (`0..6`), and offers a manual **Re-review with AI** pass.
- **Standalone A4 PDF Playbook ([`src/server/pdf/playbook-pdf.mjs`](../src/server/pdf/playbook-pdf.mjs)):** Emits multi-page selectable PDF documents directly from validated event/plan JSON with native vector brand geometry, repeated section/table headers, line wrapping, page numbers, actual review status disclosure, and redacted secret patterns.
- **Versioned browser persistence ([`src/client/state.js`](../src/client/state.js)):** Persists multiple events in `localStorage` (`planorama.events.v3` with automatic migration from `v1`/`v2`), validates imported JSON backups (`max 2 MB`, allowlisted fields, secret stripping), and falls back cleanly to memory-only mode on `QuotaExceededError` or disabled storage.
