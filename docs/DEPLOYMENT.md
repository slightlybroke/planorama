# Deployment Guide

Planorama runs as a single-origin Node.js HTTP server (`server.mjs`) serving static frontend modules/assets alongside `/api/*` endpoints and `application/x-ndjson` streaming on `POST /api/plan`.

## Hosting Architecture & Pipeline

```mermaid
flowchart LR
  Dev[Git push to main] --> GH[GitHub Repository\nslightlybroke/planorama]
  GH --> CI[GitHub Actions CI\nlint · format · build · test · e2e]
  GH --> RD[Render Blueprint / Web Service\nNode >=20 · npm ci --omit=dev]
  RD --> App[Public HTTPS App\n0.0.0.0:$PORT · /api/health]
  App -->|BYOK X-Gemini-Key or Server Key| Gem[Google Gemini API\n/v1/interactions]
```

> [!NOTE]
> In default Render Blueprint setups, GitHub Actions CI and Render auto-deploys run on pushes to `main` independently unless Render's **Auto-Deploy After CI Checks Pass** option is explicitly enabled in your Render service settings.

## Live Deployment & Render Options

**Verified live URL:** [https://try-planorama.onrender.com/](https://try-planorama.onrender.com/) (deployed as a Render Docker Web Service using [`Dockerfile`](../Dockerfile), automatically binding `0.0.0.0:$PORT` with Render's `RENDER=true` environment enabling proxy trust and HSTS headers).

### Option A: Render Docker Web Service (Currently Live)

1. In Render Dashboard, create a **Web Service** connected to `slightlybroke/planorama` (`main` branch).
2. Render auto-detects [`Dockerfile`](../Dockerfile) (`node:22-alpine`, non-root `app` user, zero runtime `npm` packages to install).
3. Set health check path to `/api/health` and leave `GEMINI_API_KEY` empty for public BYOK + Demo mode.

### Option B: Render Blueprint (`render.yaml`, Native Node)

[`render.yaml`](../render.yaml) in the repository root is preconfigured for Render Blueprint deployment (`runtime: node`):

```yaml
services:
  - type: web
    name: planorama
    runtime: node
    plan: free
    branch: main
    buildCommand: npm ci --omit=dev && npm run build
    startCommand: npm start
    healthCheckPath: /api/health
```

### Deploy via Render Blueprint

1. Push the repository to GitHub (`https://github.com/slightlybroke/planorama`, branch `main`).
2. In the Render Dashboard, choose **New + -> Blueprint** and connect `slightlybroke/planorama`.
3. Render reads [`render.yaml`](../render.yaml), installs zero runtime dependencies cleanly via `npm ci --omit=dev`, runs `npm run build` verification checks, binds `HOST=0.0.0.0` on Render's supplied `$PORT`, and monitors `GET /api/health`.
4. Leave `GEMINI_API_KEY` empty for public unauthenticated deployments so anonymous traffic uses **BYOK** (keys held in client session memory) or **Demo Simulation** without exposing a shared server billing quota. Set `GEMINI_API_KEY` only in Render's encrypted environment variables if intentionally hosting a managed-key demo or private instance.

### Render Free Tier Behavior

Per official Render documentation for `plan: free` web services:

- Free web services **spin down after 15 minutes of inactivity**.
- Subsequent requests trigger a cold start (typically ~30–50 seconds) while Render spins the container back up.
- Switching `plan: free` to `plan: starter` (paid) eliminates spin-down delays without any application code changes.

### Reverse Proxy & HTTPS Details

- Render terminates TLS at its edge proxy and forwards external traffic as HTTPS (`X-Forwarded-Proto: https`) with `True-Client-IP` / `X-Forwarded-For` client IP headers.
- [`render.yaml`](../render.yaml) sets `TRUST_PROXY=true` (also auto-enabled when `RENDER` env var is present) so HSTS headers and per-IP rate limits use Render's forwarded headers safely.
- Public HTTPS enables browser **Web Speech API** microphone access and protects transient `X-Gemini-Key` headers in transit.

## Browser Data & Cross-Origin Portability

Planorama uses browser `localStorage` (`planorama.events.v3`) without a cloud database:

- Events saved on `http://localhost:3000` remain scoped to `localhost:3000` and **do not appear automatically** on a `https://*.onrender.com` deployment origin.
- Use **My Events → Export Backup JSON** and **Import Backup JSON** to transfer saved events cleanly across browsers or origins (exported JSON strips sensitive patterns and never contains API keys).

## Docker / Self-Hosted Alternative

```sh
docker build -t planorama .
docker run -p 3000:3000 -e HOST=0.0.0.0 -e TRUST_PROXY=true planorama
```

Or run directly in production mode with Node `>=20`:

```sh
npm ci --omit=dev
npm run build
NODE_ENV=production HOST=0.0.0.0 PORT=3000 TRUST_PROXY=true npm start
```

## Environment Variables

All supported variables are documented in [`.env.example`](../.env.example): `HOST`, `PORT`, `GEMINI_API_KEY`, `GEMINI_MODEL` (default `gemini-4-hydrogen`), `MAX_AGENT_ITERATIONS` (`1..5`, default `3`), `AI_TIMEOUT_MS`, `ALLOWED_ORIGINS`, `TRUST_PROXY`, `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX_REQUESTS`, `RATE_LIMIT_AI_MAX_REQUESTS`, and `MAX_CONCURRENT_AI_RUNS`.
