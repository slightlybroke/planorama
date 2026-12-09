# Security Policy & Threat Model

## Scope

Planorama is a zero-authentication Node.js web application with zero third-party production runtime dependencies (`dependencies` is empty; `devDependencies` are used only for linting, formatting, asset generation, and automated tests). User plans are saved strictly in the user's browser (`localStorage`), with no server database.

## Implemented Security Controls

1. **Strict API Key Hygiene**
   - BYOK Gemini API keys entered in **AI Settings** stay strictly in transient page memory (`sessionAuth`) and are transmitted via the `X-Gemini-Key` header over HTTPS in production.
   - API keys are never persisted to `localStorage`, `sessionStorage`, saved event records, exported JSON backups, Playbook PDFs, or server logs.
   - `redactSecrets()` in `src/server/security.mjs` strips Google API key patterns (`AIza...`) and Bearer tokens from server error messages and PDF content.
   - `migrateEventRecord()`, `exportEventsBackupJson()`, and `parseAndValidateBackupJson()` in `src/client/state.js` strip unexpected secret keys (`apiKey`, `geminiApiKey`, `x-gemini-key`, `secret`, `token`, `authorization`) and dangerous prototype keys (`__proto__`, `constructor`, `prototype`), and redact `AIza...` patterns on import/export.
   - Server-managed `GEMINI_API_KEY` (when configured) is never exposed to clients (`/api/config` and `/api/health` return boolean presence only).

2. **XSS & Injection Defense**
   - Zero HTML injection sinks (`innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`) and zero inline event handlers or inline `style=` attributes across client HTML/JS modules; verified statically by `npm run build` (`scripts/verify-build.mjs`).
   - Strict `Content-Security-Policy` on HTML/asset responses: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`.
   - Prompt separation wraps untrusted event/user text inside `<untrusted_data>` delimiters under a dedicated `system_instruction`, and treats model output as untrusted JSON validated against runtime schemas (`shared/plan-schema.mjs`) and deterministic checks (`shared/validation.mjs`). Model output cannot execute code, shell commands, or arbitrary network calls.

3. **Endpoint, Proxy & Network Hardening**
   - Hardcoded Gemini Interactions API endpoint (`https://generativelanguage.googleapis.com/v1/interactions`) in `src/server/providers/gemini-provider.mjs` — user-supplied provider URLs are rejected by design to prevent SSRF.
   - Request JSON body size cap (`350 KB`), field length caps, budget/guest integer bounds, and recursive stripping of `__proto__`, `constructor`, and `prototype` keys (`safeJsonParse`).
   - Static asset path-traversal rejection and extension allowlist (`MIME_TYPES` in `src/server/routes.mjs`).
   - Per-IP sliding-window rate limiter (`429` + `Retry-After`) and bounded AI concurrency limiter (`503`).
   - Fetch Metadata (`Sec-Fetch-Site`) blocking of cross-site API POST calls and restrictive CORS allowlisting (`ALLOWED_ORIGINS`).
   - `TRUST_PROXY` governs `X-Forwarded-Proto` HSTS detection and reverse-proxy IP extraction (`True-Client-IP` / leftmost `X-Forwarded-For`, matching Render's Cloudflare proxy behavior) so direct non-proxy connections cannot spoof HTTPS or client IPs.
   - Companion headers: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), geolocation=(), microphone=(self)`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `Cross-Origin-Resource-Policy: same-origin`, and `Strict-Transport-Security` on HTTPS requests.

4. **Safe AI Failure Handling & Responsible AI**
   - Request timeouts (`AI_TIMEOUT_MS`), user-triggered request cancellation (`AbortController`), and bounded retries (`429`/`503`/timeout only; invalid keys and quota exhaustion fail immediately).
   - Failed Gemini requests never silently fall back to Demo Simulation; the UI surfaces the failure and requires an explicit user choice.
   - Interactions API requests set `store: false` so individual request/response payloads are not stored for server-side interaction retrieval or continuation.
   - Generated prices, capacities, permits, and safety tasks are explicitly labeled as planning estimates requiring human and local vendor confirmation.

## Honest Residual Risks

- **No authentication / shared server key quota:** By design, Planorama requires no login. Leaving `GEMINI_API_KEY` unset on public deployments prevents anonymous visitors from consuming a shared API quota; if set, rate limits mitigate but cannot prevent distributed abuse.
- **Prompt injection defense-in-depth:** Delimiter separation and structured JSON schemas constrain model output format, but prompt injection cannot be guaranteed 100% prevented by any LLM prompt boundary; untrusted inputs could still influence generated planning prose.
- **Provider retention terms:** Setting `store: false` disables Interactions API storage for retrieval on that endpoint, which does not by itself constitute a contractual zero-data-retention guarantee under Google Gemini API terms.
- **In-memory rate & concurrency limits:** Rate limits live in single-process memory (`createRateLimiter`). Scaling across multiple worker instances would require shared edge or Redis rate limiting.
- **Zero runtime dependencies scope:** Avoiding third-party runtime packages removes npm runtime package supply-chain exposure, but does not make application code, Node.js runtime releases, or `devDependencies` immune to vulnerabilities.
- **Browser speech recognition & `localStorage`:** Browsers implementing Web Speech API (`SpeechRecognition`) may stream microphone audio to browser vendor speech servers (Planorama itself never records or stores raw audio). Saved `localStorage` drafts are readable by same-origin scripts and unencrypted on disk.

## Reporting Issues

Please report security issues privately via the repository issue/security contact rather than posting sensitive exploit payloads or credentials publicly.
