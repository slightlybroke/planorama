# Planorama Brand Identity & Asset System

**Wordmark:** `planorama.`  
**Primary tagline:** Big ideas. Brilliantly planned.  
**Secondary tagline:** Three minds. One master plan.

## Canonical Brand Mark

The Planorama mark places three curved petals at 120° rotational intervals around a crisp negative-space center circle:

- **Sage (`#a7c59b`, 0°):** Mastermind — decomposition, budget strategy, clarity.
- **Amber (`#e2b776`, 120°):** Workhorse — schedule drafting, execution, logistics.
- **Jade (`#6d9e86`, 240°):** Devil's Advocate — independent review, risk verification.
- **Center negative space (`r = 10.5` SVG mask cutout):** Represents the unified, verified event plan without opaque-circle artifacts on light, dark, or colored backgrounds.

Canonical source path geometry (100×100 coordinate space centered at `50, 50`):

```xml
<path d="M -8 3 C -37 -10 -30 -42 -10 -40 C 12 -38 20 -12 7 2 L 0 10 Z" />
```

## Color System

Tokens are defined in [`public/styles/tokens.css`](../public/styles/tokens.css):

| Token            | Hex       | Role & Accessibility Guidance                                                          |
| ---------------- | --------- | -------------------------------------------------------------------------------------- |
| `--brand-forest` | `#102b22` | Dark brand tile, hero banner canvas, deep forest surfaces                              |
| `--brand-teal`   | `#0f5c54` | Primary action accent, interactive CTAs, accessible teal brand voice                   |
| `--brand-sage`   | `#a7c59b` | Mastermind emblem accent & dark-surface highlights                                     |
| `--brand-amber`  | `#e2b776` | Workhorse emblem accent & amber borders (never used as raw light-background body text) |
| `--brand-jade`   | `#6d9e86` | Devil's Advocate emblem accent                                                         |
| `--brand-ivory`  | `#f4f3ee` | Editorial application background (`--bg-canvas`)                                       |
| `--brand-ink`    | `#131b26` | Primary light-theme typography                                                         |

Accessible light-background badge foreground tokens (`--agent-mastermind: #234721`, `--agent-workhorse: #7a4305`, `--agent-advocate: #124c3b`) pair with tinted surfaces in [`public/styles/main.css`](../public/styles/main.css) so agent role labels retain high text contrast while preserving distinct semantic status colors (`error`, `warning`, `success`).

## Wordmark & Asset Inventory

All vector, raster, ICO, WebP, hero, and sample PDF brand outputs derive from one canonical generator in [`scripts/generate-brand-assets.mjs`](../scripts/generate-brand-assets.mjs):

| Asset                                                                                                                     | Dimensions                 | Usage                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------- | -------------------------- | --------------------------------------------------------------------------------------- |
| [`public/assets/brand-mark.svg`](../public/assets/brand-mark.svg)                                                         | Scalable (100×100 viewBox) | Transparent standalone three-petal mark for UI states & modals                          |
| [`public/assets/icon.svg`](../public/assets/icon.svg) / [`favicon.svg`](../public/assets/favicon.svg)                     | Scalable (100×100 viewBox) | Rounded-square Forest (`#102b22`) application icon & SVG favicon                        |
| [`public/assets/logo.svg`](../public/assets/logo.svg) / [`logo-dark.svg`](../public/assets/logo-dark.svg)                 | 226×48                     | Horizontal icon tile + dark-ink lowercase `planorama.` wordmark with `<tspan>` teal dot |
| [`public/assets/logo-light.svg`](../public/assets/logo-light.svg)                                                         | 226×48                     | Open three-petal mark + Ivory wordmark with Sage dot for dark surfaces                  |
| [`public/assets/favicon.ico`](../public/assets/favicon.ico) & [`favicon-32.png`](../public/assets/favicon-32.png)         | 16×16 + 32×32              | Multi-resolution Windows ICO container and PNG fallback                                 |
| [`public/assets/apple-touch-icon.png`](../public/assets/apple-touch-icon.png)                                             | 180×180                    | iOS home screen shortcut icon                                                           |
| [`public/assets/icon-192.png`](../public/assets/icon-192.png) & [`icon-512.png`](../public/assets/icon-512.png)           | 192×192 / 512×512          | Web app manifest icons (`public/manifest.webmanifest`)                                  |
| [`public/assets/og-preview.png`](../public/assets/og-preview.png) & [`og-preview.webp`](../public/assets/og-preview.webp) | 1200×630                   | Editorial Open Graph / GitHub social preview card                                       |
| [`docs/assets/readme-hero.svg`](readme-hero.svg)                                                                          | 1280×400                   | GitHub README Forest banner with centered mark & tagline                                |

## Usage Rules

- Keep the lowercase `planorama.` wordmark with `<tspan>` inline accent dot so font metrics never shift the period awkwardly across platforms.
- Prefer SVG vector logos (`logo.svg`, `brand-mark.svg`, `readme-hero.svg`) for sharp scaling without pixelation.
- Do not place raw `#a7c59b` Sage or `#e2b776` Amber as small body text on Ivory/white backgrounds; use the dark accessible equivalents in `tokens.css`.
- Regenerate all assets reproducibly with:

```sh
node scripts/generate-brand-assets.mjs
```
