# Testing & Verification Guide

## Commands

| Command                    | Purpose                                                                                                                                                                                                                       | Requires Network / API Key                                                         |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `npm run lint`             | ESLint across `shared/`, `src/`, `scripts/`, `tests/`, and `server.mjs`                                                                                                                                                       | No                                                                                 |
| `npm run format:check`     | Prettier formatting check across repository source/docs/styles                                                                                                                                                                | No                                                                                 |
| `npm run build`            | Runs `scripts/verify-build.mjs`: JS syntax checks (`node --check`), canonical asset presence (`19` generated artifacts + stylesheets/manifest), and static CSP guards (zero `innerHTML`, `style=`, or inline `on*=` handlers) | No                                                                                 |
| `npm test`                 | All Node unit and integration suites (`tests/unit/*.test.mjs`, `tests/integration/*.test.mjs`)                                                                                                                                | No (uses mocked Gemini HTTP responses)                                             |
| `npm run test:unit`        | Unit tests only (`tests/unit/*.test.mjs`)                                                                                                                                                                                     | No                                                                                 |
| `npm run test:integration` | Integration & HTTP security tests (`tests/integration/*.test.mjs`)                                                                                                                                                            | No                                                                                 |
| `npm run test:e2e`         | Playwright browser suite (`tests/e2e/run-e2e.mjs`) + `@axe-core/playwright` scans + desktop/mobile screenshot capture                                                                                                         | Requires local Chromium/Chrome or Playwright Chromium binary; no Gemini key needed |

> [!NOTE]
> **`npm run build` vs bundler:** Planorama intentionally serves native browser ES Modules and plain CSS without Webpack, Vite, or Rollup. Accordingly, `npm run build` is a **build verification script** (`scripts/verify-build.mjs`), not a transpilation/minification bundler.

## Browser Executable Setup (for `test:e2e`)

`tests/e2e/run-e2e.mjs` resolves a Chromium executable in the following order:

1. `CHROMIUM_PATH` environment variable (if set and readable).
2. System Chrome/Edge/Chromium paths (`/usr/bin/google-chrome`, `/usr/bin/chromium`, Windows Chrome/Edge standard paths).
3. Playwright's managed Chromium binary (`npx playwright-core install chromium`).

In environments without preinstalled Chrome/Edge (or on CI runners without system Chrome), run:

```sh
npx playwright-core install chromium --with-deps
npm run test:e2e
```

## Suite Coverage & Verification Scope

### Unit Suites (`tests/unit/`)

- [`money-and-validation.test.mjs`](../tests/unit/money-and-validation.test.mjs): integer-paise arithmetic, INR formatting (`en-IN`), budget ceiling overruns, `quantity × unitCost` mismatches, contingency threshold checks, tight-budget warnings, schedule overlaps/inverted ranges, dependency cycle detection, and 6-criterion deterministic readiness calculations.
- [`intake-parser.test.mjs`](../tests/unit/intake-parser.test.mjs): Indian currency expressions (`lakh`, `crore`, `k`), spoken numbers, relative dates (`tomorrow`, `next Friday`) resolved from local date, ambiguous date expressions (`next weekend`, ranges), invalid/past dates, zero/negative budgets, corrections, and multi-field single sentences.
- [`plan-schema-and-demo.test.mjs`](../tests/unit/plan-schema-and-demo.test.mjs): strict runtime schema rejections, deterministic Demo Round 1 defect injection + Round 2 correction, and targeted refinement presets.
- [`storage-migration.test.mjs`](../tests/unit/storage-migration.test.mjs): `v2` → `v3` record migration, corrupted storage recovery, `QuotaExceededError` graceful handling, JSON backup import/export validation, and secret-key/`AIza...` redaction on import/export.
- [`pdf-playbook.test.mjs`](../tests/unit/pdf-playbook.test.mjs): `%PDF-1.4` validity, `planorama.` brand vector geometry & Sage/Amber/Jade marks, multi-page repeated headers, accurate review/edited status flags, and secret redaction.

### Integration Suites (`tests/integration/`)

- [`orchestrator.test.mjs`](../tests/integration/orchestrator.test.mjs): full Mastermind → Workhorse → Deterministic Validator → Devil's Advocate rejection → corrective Round 2 early stop, bounded `maxIterations` enforcement surfacing unresolved blockers, and mocked `fetch` tests against `https://generativelanguage.googleapis.com/v1/interactions` (`store: false`, `response_format`, `401`, `429` retry, `429` quota, `503`, timeout, malformed JSON).
- [`api-security.test.mjs`](../tests/integration/api-security.test.mjs): security headers (`CSP`, `X-Frame-Options`, `nosniff`, `Permissions-Policy`), proxy-trusted HSTS & `True-Client-IP` rate isolation, `/api/health` and `/api/config` key non-leakage, path traversal blocking, WebP social preview serving, cross-site Fetch Metadata blocking, `413` body caps, `400` invalid brief rejection, `401` missing-key rejection without silent demo fallback, `429` rate limiting with `Retry-After`, and end-to-end intake → plan → refine → PDF HTTP round-trip.

### Browser E2E & Accessibility (`tests/e2e/run-e2e.mjs`)

- Landing → conversational intake with ambiguous/missing follow-up → brief confirmation → 3-agent collaboration with visible Round 1 rejection and Round 2 repair → manual budget overrun editing (`Edit Mode`) → live schedule conflict detection → checklist toggling → reload `localStorage` persistence → Playwright PDF download verification → keyboard-only modal/tablist flow → 390px and 320px responsive reflow (`scrollWidth <= innerWidth`) → tiny-budget / huge-guest edge case (`INR 500`, `1,000` guests) → desktop & mobile screenshot capture (`docs/screenshots/*.png`).
- `@axe-core/playwright` scans (`wcag2a`, `wcag2aa`, `wcag21aa`, `wcag22aa`) across landing, intake, and workspace views asserting zero violations on the scanned DOM states.

## Honest Verification Boundaries & Limitations

- **Axe-Core scope:** Zero reported violations in automated `@axe-core/playwright` runs verifies only the tested DOM states and Axe's automated rule set; it does **not** prove full manual WCAG 2.2 AA certification across assistive technologies (screen-reader verbosity with NVDA/VoiceOver, high-contrast OS modes, full physical voice workflows).
- **Live Render HTTPS verification (`https://try-planorama.onrender.com/`):** Verified live via headless Chromium and HTTPS `fetch` checks across `/api/health` (`200`), strict CSP + HSTS headers, static assets/favicon/manifest/OG previews, Demo NDJSON orchestration (`revision_requested` → `approved`), manual budget overrun detection, `localStorage` persistence on reload, and A4 Playbook PDF download (`26,979` bytes, `0` console/page errors).
- **Mocked AI in CI/tests:** `orchestrator.test.mjs` mocks HTTP `fetch` to avoid spending paid credits in CI and guarantee deterministic tests. Live Gemini BYOK API calls require testing manually with a real Google AI Studio key.
- **Voice capture in headless Chromium:** Browser Web Speech API microphone hardware capture is not exercised cleanly in headless test runners; speech recognition error handling and transcript controls remain pending manual verification on a physical browser over HTTPS (`https://try-planorama.onrender.com/` or `localhost`).
