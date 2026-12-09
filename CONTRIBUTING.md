# Contributing to Planorama

Thank you for helping improve **Planorama** (`slightlybroke/planorama`).

## Development Workflow

1. Use Node.js `>=20` and install exact locked dependencies:
   ```sh
   npm ci
   ```
2. Start the development server at `http://localhost:3000`:
   ```sh
   npm run dev
   ```
3. Before opening a pull request or pushing changes, run every quality gate locally:
   ```sh
   npm run lint
   npm run format:check
   npm run build
   npm test
   npm run test:e2e
   ```

## Engineering Conventions

- **Zero runtime dependencies:** Do not add packages to `dependencies` in `package.json` without clear architectural justification. Keep shared domain code in `shared/` framework-free so both server and browser import it directly.
- **Strict Content Security Policy:** Never introduce `innerHTML`, `outerHTML`, inline `<script>` blocks, inline `style=` attributes, or inline `on*=` attributes in HTML or client JavaScript (`npm run build` fails on violations).
- **Canonical brand assets:** Modify visual identity primitives only inside `scripts/generate-brand-assets.mjs` and regenerate all vector/raster/PDF assets with `node scripts/generate-brand-assets.mjs`. See [`docs/BRANDING.md`](docs/BRANDING.md).
- **Secret hygiene:** Never commit `.env` files, real Gemini API keys, or test credentials. Unit and integration tests must run offline with mocked providers.
