<h1 align="center">
  <img
    src="./docs/assets/readme-hero.svg"
    alt="Planorama — Big ideas. Brilliantly planned."
    width="100%"
  />
</h1>

<p align="center">
  <a href="https://github.com/slightlybroke/planorama/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/slightlybroke/planorama/ci.yml?branch=main&label=Planorama%20CI&style=flat-square&logo=githubactions&logoColor=white&color=0f5c54" alt="Planorama CI" /></a>
  <a href="package.json"><img src="https://img.shields.io/badge/Node.js-%3E%3D20-102b22?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js >= 20" /></a>
  <a href="#technology-stack"><img src="https://img.shields.io/badge/JavaScript-ES%20Modules-131b26?style=flat-square&logo=javascript&logoColor=e2b776" alt="JavaScript ES Modules" /></a>
  <a href="#gemini-byok-and-demo-mode"><img src="https://img.shields.io/badge/AI-Google%20Gemini-0f5c54?style=flat-square&logo=googlegemini&logoColor=white" alt="Google Gemini" /></a>
  <a href="#agent-revision-workflow"><img src="https://img.shields.io/badge/Orchestration-3--Agent%20Loop-234721?style=flat-square" alt="Three-Agent Loop" /></a>
  <a href="#gemini-byok-and-demo-mode"><img src="https://img.shields.io/badge/Auth-Zero%20Login%20%C2%B7%20BYOK-124c3b?style=flat-square" alt="Zero Login and BYOK" /></a>
  <a href="package.json"><img src="https://img.shields.io/badge/Runtime%20Deps-0%20Packages-102b22?style=flat-square" alt="Zero Runtime Dependencies" /></a>
  <a href="https://try-planorama.onrender.com/"><img src="https://img.shields.io/badge/Live%20App-try--planorama.onrender.com-0f5c54?style=flat-square&logo=render&logoColor=white" alt="Live Demo on Render" /></a>
</p>

<p align="center">
  <strong>Three minds. One master plan.</strong> A conversational AI event planning studio that transforms event ideas into practical schedules, smart INR budgets, and actionable checklists through collaborative multi-agent planning, independent review, and iterative refinement.
</p>

<p align="center">
  <a href="https://try-planorama.onrender.com/"><strong>Live App</strong></a> ·
  <a href="#how-it-works">How It Works</a> ·
  <a href="#meet-the-agents">Agents</a> ·
  <a href="#agent-revision-workflow">Revision Loop</a> ·
  <a href="#system-architecture">Architecture</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#event-playbook-pdf">Sample PDF</a> ·
  <a href="docs/EVALUATION.md">Evaluation Matrix</a>
</p>

---

## Product Preview

![Planorama Desktop Workspace Overview](./docs/screenshots/desktop-workspace.png)

<details>
<summary>Explore additional screens: landing page, guided intake, agent collaboration trace, live budget alerts, and mobile view</summary>

| Landing Experience                                                   | Guided Voice & Text Intake                                                |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| ![Planorama Desktop Landing](./docs/screenshots/desktop-landing.png) | ![Planorama Conversational Intake](./docs/screenshots/desktop-intake.png) |

| Agent Collaboration & Audit Trace                                 | Live Budget Overrun Validation                                         | Mobile Workspace (390px Reflow)                                         |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| ![Agent Activity Timeline](./docs/screenshots/desktop-agents.png) | ![Budget Planner Overrun Guard](./docs/screenshots/desktop-budget.png) | ![Mobile Responsive Workspace](./docs/screenshots/mobile-workspace.png) |

</details>

---

## Problem and Solution

### Why Event Planning Breaks Down

Planning a college hackathon, workshop, summit, or celebration requires juggling fixed budgets, non-overlapping schedules, safety checks, and phased responsibilities. Single-prompt AI assistants frequently fabricate line items that fail arithmetic, create overlapping setup and check-in windows, forget safety walkthroughs, or hide unverified assumptions inside walls of chat prose.

### How Planorama Solves It

Users supply four required details (**Event Type**, **Event Date**, **Total Budget in INR**, and **Number of Guests**) along with optional constraints through voice, natural-language text, or direct editing. Once the brief is validated and confirmed, **Mastermind**, **Workhorse**, and **Devil's Advocate** collaborate across a bounded revision cycle backed by an independent deterministic validator before producing an editable workspace and a standalone **Planorama Event Playbook** PDF.

Planorama prioritizes rigorous planning mechanics and transparent risk disclosure; it does not verify live real-world vendor pricing, venue availability, or permit compliance.

---

## Key Features

- **Conversational & Voice-First Intake:** Handles Indian currency scales (`80k`, `1.5 lakh`, `2 crore`), spoken numbers, relative local dates, ambiguous-date candidate clarification, invalid past dates, and multi-field updates — with optional Web Speech API dictation and manual form parity.
- **Genuine Three-Agent Collaboration:** Separate agent prompts, JSON Schemas, and API invocations for **Mastermind**, **Workhorse**, and **Devil's Advocate**, orchestrated with streamed NDJSON trace updates.
- **Deterministic Authority & Minor-Unit Math:** Computes INR totals in integer paise (`1 INR = 100 paise`), detects schedule overlaps, validates task deadlines and dependency DAGs, and immediately invalidates stale AI approval whenever you edit a plan manually.
- **Seven-View Planning Workspace:** Interactive **Overview** (with 6-criterion deterministic readiness), **Agent Activity**, **Budget**, **Schedule**, **Checklist**, **Risk & Review**, and **AI Refinement** tabs.
- **Zero-Login Browser Persistence:** Stores multiple events in `localStorage` (`v3` schema with automatic `v1`/`v2` migration), supports rename, duplicate, filter, and delete, and includes validated 2 MB-capped JSON backup export/import with secret stripping.
- **Standalone A4 Event Playbook PDF:** Generates selectable multi-page A4 PDFs directly from structured plan state with native vector branding, repeated section/table headers, wrapping, and accurate review status.

---

## How It Works

1. **Describe your event:** Dictate with your microphone (optional), type naturally (e.g., _"I want to organize a hackathon for 150 students"_), or fill out the structured brief directly.
2. **Complete missing or ambiguous details:** Planorama tracks explicit field states (`missing`, `ambiguous`, `invalid`, `valid`, `confirmed`) and asks targeted follow-up questions until all four core requirements are valid and confirmed.
3. **Watch three AI agents collaborate:** Mastermind creates the blueprint, Workhorse drafts the budget/schedule/checklist, deterministic checks verify math and timelines, and Devil's Advocate audits feasibility and safety.
4. **Customize and export:** Edit line items, resolve risks, run targeted AI refinements (e.g., _"Reduce the budget by 15%"_), or download your **Planorama Event Playbook** A4 PDF.

```mermaid
flowchart TD
    A[Voice, text, or manual entry] --> B[Extract requirements]
    B --> C[Validate field states]
    C --> D{All 4 required fields valid?}
    D -->|No| E[Flag missing, ambiguous, or invalid fields]
    E --> F[Ask focused follow-up question]
    F --> A
    D -->|Yes| G[Review event brief]
    G --> H{User confirms brief?}
    H -->|No| A
    H -->|Yes| I[Start multi-agent workflow]
```

> Microphone access is strictly optional; every workflow completes equally well via typing or manual inputs.

---

## Meet the Agents

| Agent                | Brand Petal       | Role           | Responsibilities & Modules                                                                                                                                                                                   |
| -------------------- | ----------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Mastermind**       | Sage (`#a7c59b`)  | The Strategist | Analyzes constraints, decomposes tasks, sets category budget caps, schedule bounds, and objective acceptance criteria ([`prompts.mjs`](src/server/agents/prompts.mjs))                                       |
| **Workhorse**        | Amber (`#e2b776`) | The Executor   | Translates the blueprint into itemized INR expenses (`quantity × unitCost`), a non-overlapping schedule, phased checklist, risks, and assumptions ([`orchestrator.mjs`](src/server/agents/orchestrator.mjs)) |
| **Devil's Advocate** | Jade (`#6d9e86`)  | The Reviewer   | Audits feasibility, safety, capacity, contingency adequacy, and deterministic violations — returning structured blockers that can reject flawed drafts ([`prompts.mjs`](src/server/agents/prompts.mjs))      |

In live **Gemini BYOK** (or server-key) mode, Mastermind, Workhorse, and Devil's Advocate execute as **separate logical API invocations** with distinct system instructions and JSON Schemas against your selected Gemini model (default `gemini-4-hydrogen`). In **Demo Simulation** mode, all stages execute locally through [`shared/demo-engine.mjs`](shared/demo-engine.mjs) without contacting Gemini.

Planorama explicitly distinguishes four issue states across the UI and PDF:

- **AI Review Findings:** Operational, safety, or assumption issues raised by Devil's Advocate.
- **Deterministic Validation Findings:** Objective arithmetic overruns, `quantity × unitCost` mismatches, time overlaps, or cyclic task dependencies verified by [`shared/validation.mjs`](shared/validation.mjs).
- **Manually Acknowledged Risks:** Risk items marked addressed by the organizer (`Addressed`), separate from objective error clearance.
- **Unresolved Blockers:** Remaining blocking errors or audit requests surfaced prominently when an AI run hits its iteration limit without approval.

---

## Agent Revision Workflow

```mermaid
flowchart TD
    A[Confirmed event brief] --> M[Mastermind]
    M -->|Planning blueprint| W[Workhorse]
    W -->|Draft plan| V[Deterministic validation]
    V --> D[Devil's Advocate]
    D --> Q{Blocking issues remain?}
    Q -->|No| F[Reviewed plan]
    Q -->|Yes| R{Revision limit reached?}
    R -->|No| C[Actionable correction requests]
    C --> W
    R -->|Yes| U[Plan with unresolved issues]
    F --> E[Editable workspace]
    U --> E
    E --> P[Event Playbook PDF]
```

By default, the orchestrator runs up to **3 draft-and-review rounds** (configurable from **1 to 5** in **AI Settings**, bounded server-side by [`LIMITS`](shared/constants.mjs)) and stops early as soon as deterministic checks and Devil's Advocate pass. Reaching the iteration ceiling never forces fake approval — any lingering blockers remain clearly flagged.

### Real Trace Example: `Campus BuildHack 2027` (150 Guests, INR 80,000, Deterministic Demo)

In [`shared/demo-engine.mjs`](shared/demo-engine.mjs) and [`plan-schema-and-demo.test.mjs`](tests/unit/plan-schema-and-demo.test.mjs), Round 1 intentionally seeds realistic planning mistakes so evaluators can inspect rejection and recovery live without an API key:

| Dimension         | Round 1 Draft (Rejected)                                            | Deterministic + Devil's Advocate Audit                                  | Round 2 Revision (Approved)                                                                  |
| ----------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| **Budget Total**  | `INR 89,600` (`Venue & Facilities` inflated `+12%` to `INR 25,600`) | **Blocking Error:** Overruns `INR 80,000` ceiling by `INR 9,600`        | Trims Venue to `INR 16,000`; exact `INR 80,000` total with `INR 8,100` (`10.1%`) contingency |
| **Schedule Slot** | Setup `08:30–09:30` vs. Check-in `09:00–10:30`                      | **Blocking Error:** 30-minute activity overlap detected                 | Shifts Check-in to `09:30–10:30` (zero overlaps)                                             |
| **Safety Task**   | `c-4` pre-doors safety walkthrough omitted                          | **Blocking Audit:** Large event missing fire exit & accessibility check | Adds `c-4` (`Safety Lead`, `event_day`) walkthrough                                          |
| **Review State**  | `approved: false` (2 deterministic errors + safety audit blockers)  | Correction requests sent back to Workhorse                              | `approved: true` (early stop at Round 2 of 3)                                                |

---

## System Architecture

```mermaid
flowchart LR
    U[Organizer] --> B[Browser]

    subgraph Client
        B --> I[Voice and text intake]
        B --> W[Event workspace]
        W <--> L[(localStorage v3)]
    end

    S <-->|Isomorphic shared domain logic| B
    B <-->|HTTPS and NDJSON stream| S

    subgraph Render Web Service
        S[Node.js HTTP server]
        S --> R[API routes & security]
        R --> O[Agent orchestrator]
        R --> P[A4 PDF generator]
        O --> V[Shared validation]
        O --> G[Gemini provider]
    end

    G <--> A[Google Gemini Interactions API]
```

**Why this architecture avoids brittle chatbot wrappers:**

- Shared client/server validation (`shared/`) eliminates drift between live UI edits and backend checks.
- Compact inter-agent payloads (`compactEventContext`) avoid dumping raw chat transcripts into downstream prompts.
- Request `AbortController` propagation cancels in-flight Gemini HTTP calls immediately if the user clicks stop.
- Strict CSP (`script-src 'self'`, `style-src 'self'`) paired with zero `innerHTML` usage protects the workspace without bundler overhead.

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the full agent sequence diagram and module contracts.

---

## Technology Stack

| Layer                | Technology                                                        | Details                                                                                                       |
| -------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| **Runtime & Server** | Native Node.js (`>=20`)                                           | Single-origin HTTP server with native `fetch` and `application/x-ndjson` streaming                            |
| **Frontend UI**      | Vanilla HTML5, CSS3 & ES Modules                                  | Semantic landmarks, CSS design tokens, zero frameworks, zero third-party runtime packages                     |
| **AI Provider**      | Google Gemini API                                                 | [`v1/interactions`](https://ai.google.dev/) with structured `response_format` JSON Schemas and `store: false` |
| **Voice Input**      | Browser Web Speech API                                            | Optional dictation (`SpeechRecognition`) and muted speech toggle (`speechSynthesis`)                          |
| **Persistence**      | Browser `localStorage`                                            | Versioned `v3` schema with `v1`/`v2` migration, quota fallback, and JSON backup import/export                 |
| **PDF Export**       | Custom Binary A4 Generator                                        | Native `%PDF-1.4` writer (`playbook-pdf.mjs`) with embedded vector mark & pagination                          |
| **Testing & QA**     | `node:test`, Playwright, `@axe-core/playwright`, ESLint, Prettier | Automated unit, mocked Gemini integration, security, E2E, and WCAG scans                                      |
| **CI & Hosting**     | GitHub Actions & Render                                           | Blueprint (`render.yaml`), Dockerfile, `/api/health`, proxy-aware HSTS & rate limiting                        |

### Repository Structure

```text
planorama/
├── .github/workflows/ci.yml       # GitHub Actions pipeline (lint, format, build, tests, E2E)
├── docs/
│   ├── assets/readme-hero.svg     # Dedicated Forest README banner
│   ├── screenshots/               # Captured Playwright desktop & mobile screenshots
│   ├── ARCHITECTURE.md            # Layer boundaries & agent sequence diagram
│   ├── BRANDING.md                # Canonical three-petal geometry & token guide
│   ├── DEPLOYMENT.md              # Render Blueprint, proxy & cold-start guide
│   ├── EVALUATION.md              # Judging criteria evidence matrix
│   ├── TESTING.md                 # Test suite breakdown & scope caveats
│   └── sample-playbook.pdf        # Regenerated 3-page sample A4 Playbook PDF
├── public/
│   ├── assets/                    # Canonical SVGs, multi-res ICO, PNG icons & OG preview
│   ├── styles/                    # Brand tokens (tokens.css) & UI styles (main.css)
│   ├── index.html                 # Strict-CSP semantic landing & workspace shell
│   └── manifest.webmanifest       # Web app metadata & icons
├── scripts/
│   ├── generate-brand-assets.mjs  # Single-source SVG/PNG/ICO/WebP/hero/PDF generator
│   └── verify-build.mjs           # Syntax, asset & DOM security invariant checks
├── shared/                        # Isomorphic domain math, schemas, parser, validator & demo
├── src/
│   ├── client/                    # UI views (landing, intake, library, workspace), state, a11y, voice
│   └── server/                    # Config, security middleware, routes, Gemini provider, agents, PDF
├── tests/
│   ├── unit/                      # Money, validation, parser, schema/demo, storage, PDF specs
│   ├── integration/               # Mocked orchestrator, Gemini provider & HTTP security specs
│   └── e2e/                       # Playwright user journeys & Axe accessibility checks
├── .env.example                   # Documented environment variable defaults
├── CONTRIBUTING.md                # Developer workflow & engineering rules
├── Dockerfile                     # Container image definition (non-root node:22-alpine)
├── render.yaml                    # Render Free Blueprint configuration
├── SECURITY.md                    # Security controls & honest residual risks
└── server.mjs                     # Application entrypoint
```

---

## Quick Start

Requires **Node.js `>=20`** (`package-lock.json` is committed for reproducible installs with zero production runtime dependencies):

```sh
git clone https://github.com/slightlybroke/planorama.git
cd planorama
npm ci
npm start
```

Open **http://localhost:3000**.

### Environment Configuration

Copy `.env.example` to `.env` for local overrides (`.env` is gitignored and never committed):

| Variable                     | Default                           | Purpose                                                                                              |
| ---------------------------- | --------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `HOST`                       | `127.0.0.1` (`0.0.0.0` on Render) | Bind interface for the HTTP server                                                                   |
| `PORT`                       | `3000`                            | HTTP listening port (Render supplies `PORT` automatically)                                           |
| `GEMINI_API_KEY`             | _(empty)_                         | Optional server-managed Gemini key; leave empty on public hosts for BYOK + Demo mode                 |
| `GEMINI_MODEL`               | `gemini-4-hydrogen`               | Default Gemini model (`gemini-4-hydrogen`, `argon`, `neon`, `carbon`, `3.8-flash`, `3.5-flash-lite`) |
| `MAX_AGENT_ITERATIONS`       | `3`                               | Bounded default revision cap (`1..5`)                                                                |
| `AI_TIMEOUT_MS`              | `45000`                           | Per-request timeout for Gemini API calls (`5000..120000`)                                            |
| `ALLOWED_ORIGINS`            | _(empty)_                         | Optional comma-separated extra CORS origins                                                          |
| `TRUST_PROXY`                | `false` (`true` on Render)        | Enables Render `X-Forwarded-Proto` HSTS and `True-Client-IP` / `X-Forwarded-For` rate limits         |
| `RATE_LIMIT_WINDOW_MS`       | `60000`                           | Per-IP rate-limiter sliding window                                                                   |
| `RATE_LIMIT_MAX_REQUESTS`    | `40`                              | Standard per-IP requests per window                                                                  |
| `RATE_LIMIT_AI_MAX_REQUESTS` | `15`                              | AI endpoint requests per window                                                                      |
| `MAX_CONCURRENT_AI_RUNS`     | `6`                               | Maximum simultaneous active AI runs                                                                  |

---

## Gemini BYOK and Demo Mode

### Option A: Deterministic Demo Mode (No Key Required)

Select **Explore a demo (150-guest Hackathon)** on the landing page (then click **Run 3-Agent Planners**), or toggle **Demo Simulation** inside Intake. All four intake checks, the Round 1 deliberate defect injection + rejection, Round 2 self-correction, editing, persistence, and PDF export run locally without API credits.

### Option B: Bring Your Own Gemini Key (BYOK)

1. Generate a Gemini API key at [Google AI Studio](https://aistudio.google.com/apikey) (usage charges and rate limits depend on your Google AI Studio account tier).
2. Open Planorama and click **AI Settings** in the header.
3. Paste your Gemini API key (stored strictly in transient page memory — cleared on refresh and never saved to `localStorage`, backups, logs, or PDFs).
4. Pick a supported Gemini model (`gemini-4-hydrogen` recommended) and click **Test Connection**.
5. Confirm your event brief and run **Gemini AI** orchestration. Failed calls surface clear errors and never silently fall back to Demo Simulation.

---

## Event Playbook PDF

Click **Download Playbook PDF** from any generated or edited plan to build a standalone A4 **Planorama Event Playbook** on `POST /api/pdf`:

- **Sample artifact:** [`docs/sample-playbook.pdf`](docs/sample-playbook.pdf) (3-page A4 report generated from the 150-guest, INR 80,000 hackathon scenario).
- Uses native vector PDF geometry for the Forest three-petal emblem, repeated section/table headers across page breaks, wrapped text cells, page numbers (`Page X of Y`), unverified supplier disclaimers, redacted secrets, and accurate review flags (**Approved**, **Unresolved Blockers**, or **Manual Edits Pending Review**).

---

## Engineering Quality and Testing

```sh
npm run lint          # ESLint (no-eval, no-undef, eqeqeq, strict module checks)
npm run format:check  # Prettier formatting verification
npm run build         # Syntax checks, canonical asset verification & CSP DOM guard
npm test              # 27 unit & mocked integration tests via node:test
npm run test:e2e      # 13 Playwright user journeys, 320px/390px reflow & Axe WCAG checks
```

Automated CI runs on pushes and pull requests to `main` via [`.github/workflows/ci.yml`](.github/workflows/ci.yml) using offline mocked providers (`npm run lint`, `npm run format:check`, `npm run build`, `npm test`, and Chromium `npm run test:e2e`). The public Render instance at [https://try-planorama.onrender.com/](https://try-planorama.onrender.com/) was verified live for `/api/health`, CSP/HSTS security headers, static assets, Demo NDJSON orchestration, manual overrun validation, `localStorage` persistence, and Playbook PDF generation (`0` console/page errors). Live production Gemini BYOK API calls and physical microphone dictation remain pending manual live checks. See [`docs/TESTING.md`](docs/TESTING.md).

---

## Hackathon Evaluation Alignment

| Judging Criterion     | Implementation Summary                                                                                              | Primary Evidence                                                                                                                                             |
| --------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Code Quality**      | Modular ESM client/server/shared separation, zero runtime npm dependencies, ESLint & Prettier                       | [`shared/`](shared), [`src/`](src), [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)                                                                           |
| **Security**          | Strict CSP, zero `innerHTML`, memory-only BYOK keys, secret redaction, rate/concurrency limits, proxy hardening     | [`src/server/security.mjs`](src/server/security.mjs), [`SECURITY.md`](SECURITY.md), [`api-security.test.mjs`](tests/integration/api-security.test.mjs)       |
| **Efficiency**        | Bounded agent loop (`1..5`) with early stop, compact contexts, integer paise math, local UI revalidation            | [`orchestrator.mjs`](src/server/agents/orchestrator.mjs), [`money.mjs`](shared/money.mjs), [`validation.mjs`](shared/validation.mjs)                         |
| **Testing**           | Unit specs, mocked Gemini integration suite, HTTP security tests, Playwright E2E + Axe scans                        | [`tests/`](tests), [`docs/TESTING.md`](docs/TESTING.md), [`.github/workflows/ci.yml`](.github/workflows/ci.yml)                                              |
| **Accessibility**     | Skip links, keyboard dialog focus trap, arrow-key tablists, non-color indicators, table equivalents, reduced motion | [`public/index.html`](public/index.html), [`src/client/a11y.js`](src/client/a11y.js), [`public/styles/main.css`](public/styles/main.css)                     |
| **Problem Alignment** | Guided 4-field capture, distinct Mastermind/Workhorse/Devil's Advocate revision loop, editable studio & A4 PDF      | [`shared/event-schema.mjs`](shared/event-schema.mjs), [`workspace.js`](src/client/views/workspace.js), [`playbook-pdf.mjs`](src/server/pdf/playbook-pdf.mjs) |

Inspect every mapped file and verification status in [`docs/EVALUATION.md`](docs/EVALUATION.md).

---

## Security and Privacy

- **Zero authentication & local browser state:** Events stay in your browser's `localStorage` for the current origin unless exported as JSON backups. Plans created on `localhost` do not automatically transfer to a hosted Render URL; export/import JSON via **My Events**.
- **AI & Voice privacy:** Live Gemini requests transmit event planning details (never your locally stored other events) to `generativelanguage.googleapis.com/v1/interactions` with `store: false`. Optional Web Speech dictation relies on your browser's speech engine; Planorama never records or persists raw audio.
- Full threat model and honest residual risks live in [`SECURITY.md`](SECURITY.md).

---

## Accessibility

- Built targeting WCAG 2.2 AA practices: semantic landmarks, skip-to-content navigation, keyboard modal focus trapping & Escape handling, arrow-key workspace tabs, polite ARIA live updates, `44px` minimum interactive controls, `prefers-reduced-motion` media query support, accessible tabular alternatives to budget bars, and verified reflow at `390px` and `320px`.
- Automated `@axe-core/playwright` (`wcag2a`, `wcag2aa`, `wcag21aa`, `wcag22aa`) scans pass with `0` violations across tested views; manual screen-reader (NVDA/VoiceOver) and physical microphone audits remain to be performed manually.

---

## Deployment

**Live deployment:** [https://try-planorama.onrender.com/](https://try-planorama.onrender.com/) (Render Web Service built from [`Dockerfile`](Dockerfile), with health checks at `/api/health` and Render proxy detection enabled via `RENDER=true`). A native Node Render Blueprint is also provided in [`render.yaml`](render.yaml) (`plan: free`, `branch: main`).

- Free Render web services spin down after **15 minutes of inactivity** and take roughly **30–50 seconds** to wake on the next request.
- See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for Render Web Service / Blueprint setup, Docker instructions, and origin-scoped `localStorage` portability.

---

## Known Limitations

- **Unverified external estimates:** Budget numbers, guest capacities, and permit reminders are AI/deterministic planning baselines, not live vendor quotes.
- **Browser origin storage:** Clearing site data removes unsaved local plans unless backed up via **My Events → Export JSON**.
- **Pending manual live checks:** Real-world Gemini API responses with a paid/free BYOK key and physical hardware microphone dictation require interactive user testing beyond offline automated suites.

---

## Supporting Documentation

- [Architecture & Sequence Diagrams](docs/ARCHITECTURE.md)
- [Brand Identity & Asset Guide](docs/BRANDING.md)
- [Testing & Verification Guide](docs/TESTING.md)
- [Render Deployment Guide](docs/DEPLOYMENT.md)
- [Security Policy & Threat Model](SECURITY.md)
- [Hackathon Evaluation Evidence Matrix](docs/EVALUATION.md)
- [Contributing Guidelines](CONTRIBUTING.md)

---

Built for **PromptWars × Syntax Squad** · Repository: [slightlybroke/planorama](https://github.com/slightlybroke/planorama)
