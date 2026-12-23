# Azimjon / Orbit · 3D Solar System Developer Portfolio

> **Azimjon Kamiljanov** — AI & Full-Stack Developer (Student)  
> 🎓 2nd-year AI Student at **PDP University** • Cybersecurity Student at **School 21 Tashkent**  
> 🌐 **Live Site:** [https://azimjon.dev](https://azimjon.dev)

![Earth above Tashkent](docs/screenshots/orbit-1440.jpg)

## Orbit V4

The opening view is Earth at night above Tashkent. Use the project rail, open the solar system at `/#system`, or visit `/?view=profile&lang=en` for the static profile without loading Three.js. The menu switches between a staged sunrise and an approximate UTC daylight model. **Ultra** loads a higher resolution KTX2 night map on demand. **Auto** adapts resolution and bloom to measured frame time.

X-Ray panels contain local demonstrations. The GitHub hashes are revision links checked on 2026-12-23. The optional Worker assistant can offer navigation to a project, with the visitor choosing whether to open it. Vite serves an offline capabilities response and rejects contact delivery. Run the Worker with its own configuration to test delivery.

See [Orbit verification and release notes](docs/ORBIT.md).

---

## 🌌 Overview

An interactive, high-performance 3D WebGL Solar System portfolio showcasing AI ecosystems, software architectures, and cybersecurity tooling. Powered by Three.js and deployed globally on Cloudflare Workers with strict Content Security Policy (CSP), zero external CDNs, self-hosted assets, and automated end-to-end verification.

---

## ✨ Key Features

- **☀️ Photorealistic Convective Sun:** NASA SDO AIA photosphere, 3D simplex domain-warped procedural boiling lava core, dynamic solar prominence arches, and soft coronal streamers.
- **🪐 Eight Planets and Pluto, One Project Each:** Mercury, Venus, Earth + Moon, Mars, Jupiter, Saturn (with rings), Uranus (with rings at 97.8° axial tilt), Neptune, and Pluto orbiting collision-free with authentic Keplerian mechanics.
- **🛸 1,450+ Instanced Asteroid Belt:** Procedurally distributed rocky asteroid ring between Mars and Jupiter rendered via Three.js `InstancedMesh` at a locked 60 FPS.
- **🤖 Computer Vision Hand Control:** Self-hosted Google MediaPipe Hands, lazy-loaded on demand behind an explicit privacy consent modal. The webcam is a complete input device, not a demo of a few poses — eleven gestures cover open, navigate, select, scroll and close, so nothing requires falling back to a mouse:

  | Gesture        | Action                                                          |
  | -------------- | --------------------------------------------------------------- |
  | 🖐 Open palm   | Orbit; flick to change planet; hold still to reset the view     |
  | 👆 Point       | Crosshair reticle with a visible dwell ring before it selects   |
  | 🤏 Pinch       | Tap to select; drag sideways for precise orbit, up/down to zoom |
  | 👐 Two hands   | Spread to zoom, rotate the pair to roll the camera              |
  | ✊ Fist        | Freeze orbital time                                             |
  | ✌️ Victory     | Hold for the tour; move up/down to scroll the open panel        |
  | 👍 Thumbs up   | Hyper-speed (3x / 1x)                                           |
  | 👎 Thumbs down | Close the top panel / go back                                   |
  | 👌 OK          | Project catalog                                                 |
  | 🤙 Shaka       | Contact terminal                                                |
  | 🤘 Horns       | Relative planet sizes                                           |

  Every hold action fills a progress bar and every dwell fills a ring, so the
  wait is never mistaken for a dead control. Sensitivity, dwell time, hold
  time, deadzone and mirroring are adjustable in the HUD and remembered per
  visitor — fixed thresholds cannot suit every webcam, room and arm reach.

- **🎬 Cinematic Autopilot Tour Mode:** Smooth Bézier camera transitions guiding visitors sequentially through the Sun, the eight planets, Pluto and the Moon with floating telemetry HUD and playback controls.
- **💬 Direct Contact Terminal (The Moon):** In-scene cyber terminal protected by a honeypot, a Cloudflare edge rate limiter, and — when configured — a Cloudflare Turnstile challenge. Messages are stored first in a Durable Object queue (so none is lost while the owner is offline) and, when Telegram secrets exist, also pushed to the owner's Telegram bot. The challenge is driven entirely at runtime from `GET /api/config`, so the widget and the Worker's verification can never disagree about whether it is active.
- **🤖 AI Assistant (`/api/twin/*`):** A site assistant answering in Uzbek, English and Russian from the site's own public data only, streamed over Server-Sent Events on Workers AI with a daily neuron budget. It opens only when both Turnstile keys and `TWIN_SESSION_SECRET` exist, refuses off-topic requests and cannot take any action. `TWIN_ENABLED=off` closes it without removing a secret.
- **🟢 Presence Badge:** With `PRESENCE_PUBLIC=on`, visitors see whether the owner's assistant is online, fed by a laptop heartbeat over the authenticated `/internal/agent/*` link (`AGENT_LINK_SECRET`). Off by default.
- **📄 Clean PDF Resume / CV Download:** Instant high-resolution resume access directly from the header and Sun modal without browser print headers or footers.
- **🌐 Trilingual Engine:** Full live language switching across Uzbek (UZ), English (EN), and Russian (RU) with 100% state retention.
- **📱 Responsive & Liquid Glass UI:** Frosted glass HUD docks, 0px horizontal overflow across all viewports from 375px mobile screens to 4K displays.
- **🔍 SEO & Prerendered Catalog:** Pre-rendered semantic HTML fallback for search engines and screen readers; debounced search across the 10 catalogue entries. `?lang=en` and `?lang=ru` are served with their own title, description and canonical URL.

---

## 🛠️ Technology Stack

- **Frontend & 3D:** [Three.js](https://threejs.org/) (r187), WebGL, Custom GLSL Shaders, EffectComposer, UnrealBloomPass, [GSAP](https://greensock.com/gsap/).
- **Build System:** [Vite 6](https://vitejs.dev/) with vanilla ES modules, code splitting, and tree shaking.
- **Deployment & Serverless:** [Cloudflare Workers](https://workers.cloudflare.com/) (`worker.js`) serving static assets from `./dist` with strict security headers.
- **Typography:** Self-hosted [`@fontsource`](https://fontsource.org/) (Inter, Plus Jakarta Sans, JetBrains Mono).
- **Vision:** Self-hosted Google MediaPipe Hands (WASM + TFLite models).
- **Audio:** Web Audio API Procedural Synthesizer & 64 kbps ambient soundscape.
- **Testing:** [Vitest](https://vitest.dev/) (unit tests) & [Playwright](https://playwright.dev/) (browser E2E acceptance tests).
- **Code Quality:** ESLint v10 flat config with per-runtime globals, Prettier, GitHub Actions CI with a blocking secret scan.

---

## 📁 Repository Structure

```
├── .github/workflows/       # GitHub Actions automated CI pipeline
├── assets/                  # Texture *sources* (JPG/PNG) — never shipped; see note below
├── docs/screenshots/        # Verification and portfolio screenshots
├── public/                  # Served as-is: favicons, manifests, MediaPipe WASM, WebP textures
├── scripts/                 # Offline build utilities (texture generators, resume PDF, prerender)
├── src/
│   ├── audio/               # Web Audio API procedural soundscape
│   ├── bodies/              # 3D bodies: Sun, planets, asteroid belt, stars, cosmic objects
│   ├── data/                # Single source of truth: profile.json, projects.json
│   ├── i18n/                # Trilingual dictionary and dynamic language switcher
│   ├── input/               # OrbitControls, camera Bézier transitions, raycaster, gestures
│   ├── scene/               # Canvas, camera, renderer with DPR clamp, bloom postprocessing
│   ├── styles/              # Design tokens and the shared refinement layer
│   ├── ui/                  # HUD docks, focus-trapped modals, catalog, tour, Moon terminal
│   ├── errors.js            # Centralized client-side error telemetry
│   └── main.js              # Application entry point
├── tests/                   # Vitest unit tests and Playwright E2E test suite
├── worker.js                # Worker entry: routing, security headers, static assets
├── worker/                  # Worker modules: contact queue (Durable Object), AI assistant,
│                            #   presence, Turnstile, Telegram, rate limits, CSP reports
├── wrangler.jsonc           # Cloudflare Worker configuration (serving ./dist)
├── vite.config.js           # Vite 6 configuration with manual chunking
└── vitest.config.js         # Vitest test configuration
```

> **On `assets/` vs `public/assets/`:** the runtime loads `assets/*.webp`,
> which resolves to **`public/assets/`**. The top-level `assets/` directory
> holds the 6.3 MB of JPG/PNG that `scripts/optimize_assets.mjs` converts into
> those WebP files — intermediate build input, never served. It is kept in the
> repository because it is the only copy of the generated textures.
>
> Untracking it would not shrink a clone, since the blobs remain in history;
> only a history rewrite (`git filter-repo`, or Git LFS via `git lfs migrate`)
> followed by a force-push would. That trade — a smaller clone against
> breaking every existing clone and fork — is a deliberate choice, not an
> oversight.

---

## 🚀 Quick Start

### Prerequisites

- Node.js ≥ 20.0.0
- npm ≥ 10.0.0

### Installation & Development

```bash
# Clone repository
git clone https://github.com/AzimjonKamiljanov/azimjon-portfolio-3d.git
cd azimjon-portfolio-3d

# Install dependencies
npm install

# Start local development server (http://127.0.0.1:8197)
npm run dev
```

### Production Build & Preview

```bash
# Build production bundle into dist/
npm run build

# Preview production build locally
npm run preview
```

### Automated Testing & Linting

```bash
# Unit and dist-integrity tests (Vitest)
npm test

# Browser E2E acceptance tests (Playwright)
npm run test:e2e

# If port 8198 is taken: PW_PORT=8173 npm run test:e2e:functional

# Regenerate the text version in index.html after editing the data files
npm run prerender

# Rebuild the resume PDF from the same data
npm run resume

# Functional E2E only, skipping the machine-specific visual baselines
npm run test:e2e:functional

# Lint the whole repo (ESLint flat config, per-runtime globals)
npm run lint

# Check formatting
npm run format:check

# Everything CI's quality job runs, in one command
npm run verify
```

### CI

`.github/workflows/ci.yml` runs four jobs on every push and pull request:

| Job        | What it gates                                                      |
| ---------- | ------------------------------------------------------------------ |
| `quality`  | Prettier, ESLint, production build, Vitest                         |
| `e2e`      | Playwright functional specs on headless Chromium                   |
| `visual`   | Visual regression - advisory, since baselines are machine-specific |
| `security` | `npm audit` on production deps, plus a full-history Gitleaks scan  |

The secret scan **fails the build** on any finding, and also when the scanner
writes no report at all - a crashed scanner must not read as a clean tree.

---

## 🔐 Environment Variables & Deployment

Create a `.dev.vars` file for local Worker testing (see `.dev.vars.example`):

```bash
TELEGRAM_BOT_TOKEN="your_bot_token_here"
TELEGRAM_CHAT_ID="your_telegram_chat_id"
ENVIRONMENT="dev"

# Turnstile is optional, but BOTH keys are required together.
TURNSTILE_SITE_KEY="optional_turnstile_public_site_key"
TURNSTILE_SECRET_KEY="optional_turnstile_secret_key"

# Optional features (each stays off until its secret exists)
TWIN_SESSION_SECRET="at_least_32_random_characters"  # AI assistant
AGENT_LINK_SECRET="at_least_32_random_characters"    # laptop link / presence
```

> **On Turnstile:** the Worker treats the challenge as active only when it
> holds both keys, and publishes the public site key to the browser from
> `GET /api/config`. Setting just one logs an error and leaves the challenge
> off rather than rejecting every message. While it is off, no external
> origin appears in the Content-Security-Policy at all; the Turnstile origin
> is added to `script-src`, `frame-src` and `connect-src` only when the
> challenge is actually live.

To configure secrets in Cloudflare Workers and deploy:

```bash
# Store production values (one prompt each; nothing is echoed)
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_CHAT_ID
npx wrangler secret put TURNSTILE_SITE_KEY
npx wrangler secret put TURNSTILE_SECRET_KEY
npx wrangler secret put TWIN_SESSION_SECRET   # optional: opens the AI assistant
npx wrangler secret put AGENT_LINK_SECRET     # optional: laptop link and presence

# Deploy to Cloudflare
npm run deploy
```

No credential belongs in this repository. The Worker reads every value
from `env` at request time with no fallback defaults: a missing optional
secret leaves its feature off, and nothing is ever quietly hardcoded. Without
Telegram secrets, contact messages still reach the Durable Object queue. See
[SECURITY.md](SECURITY.md) for the reporting process.

---

## 🧪 Verifying Turnstile before you wire real keys

The challenge was once configured on the Worker but never on the page, so
every submission was rejected silently. That failure mode is invisible until
someone tries to contact you, which is why the integration is verifiable
without a Cloudflare account.

Cloudflare publishes dummy keys for exactly this. They are documented test
values, not credentials, and they authenticate nothing:

| Behaviour     | Site key                   | Secret                                |
| ------------- | -------------------------- | ------------------------------------- |
| Always passes | `1x00000000000000000000AA` | `1x0000000000000000000000000000000AA` |
| Always blocks | `2x00000000000000000000AB` | `2x0000000000000000000000000000000AA` |

Put a pair in `.dev.vars` (git-ignored), leave the Telegram values out, and
run `npx wrangler dev --port 8788 --local`. Then open
**`http://localhost:8788`** — not `127.0.0.1`, which Turnstile rejects with
error 600010 because the bare IP is not an allowed hostname.

Three outcomes tell you the whole flow is sound:

| Setup                              | Expected                       | What it proves                                                                                                 |
| ---------------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Pass keys, no token in the payload | `400` security-challenge error | A missing token is rejected                                                                                    |
| Pass keys, token from the widget   | `500` service-unavailable      | The token verified, and the request reached the Telegram step — which fails only because no bot values are set |
| Block keys, any token              | `400` security-challenge error | A `siteverify` rejection is honoured                                                                           |

The `500` is the one that matters. Before the fix it was a `400` every time,
because the page never sent a token at all.

This was run against the current code: `GET /api/config` served the site key,
the script loaded under the CSP, the widget produced Cloudflare's dummy token
(`XXXX.DUMMY.TOKEN`), the form sent it, and the Worker verified it and moved
on to the Telegram dispatch.

Once that checks out, store the real pair as Worker variables and deploy. Set
both or neither: with only one, the Worker logs an error and leaves the
challenge off rather than rejecting every message.

---

## 🎨 Design System

The interface is built on a token layer in `src/styles/tokens.css` rather than
literal values. Before it, the stylesheet carried 164 distinct literal colours
against four custom properties, so "the same" panel background existed in a
dozen slightly different alpha values and nothing could be tuned in one place.

Everything now resolves through tokens: a three-step depth scale, a four-step
glass ramp ordered by elevation, three hairline weights, four text steps, a
single accent reserved for state, six radii, a 4px spacing grid, blur tied to
elevation, layered elevation shadows, and two durations with two easing curves.

`src/styles/refinements.css` loads last and unifies what had grown
component-by-component: one focus ring, one glass recipe, one scrollbar, one
press interaction, one motion feel.

The token layer also carries the accessibility behaviour that was previously
missing or partial:

- `prefers-reduced-motion` collapses every duration to 1 ms
- `prefers-contrast: more` firms up hairlines and brightens secondary text
- `@supports not (backdrop-filter)` falls back to solid fills, so text never
  lands on raw 3D scene
- touch targets meet WCAG 2.5.8 (32px, 44px on coarse pointers)

---

## 📊 Measured Performance

Measured on 2026-11-23 (Google Chrome, Linux x86_64, Chrome DevTools Protocol & Lighthouse v12), before the intro card and planet labels were added:

- **Frame Rate:** 60.00 FPS (16.67 ms average frame time), 0 console errors

### Measuring it yourself

```bash
npm run build && npm run preview       # in one terminal
npm run measure -- --dpr=2             # in another
```

`scripts/measure-fps.mjs` drives its own headless Chrome over the DevTools
protocol. That indirection is the point: a page in a hidden or background
window has its `requestAnimationFrame` throttled to a crawl, so frame timings
taken there describe the window manager rather than the site — measured here
as 10–16 FPS for a scene that actually runs at 60.

`--dpr` is the flag that exercises the pixel budget, since the budget only
binds once `width x height x dpr²` passes it. Measured on an AMD integrated
GPU at a 1600x857 viewport:

| Device ratio              | Drawing buffer                   | FPS  |
| ------------------------- | -------------------------------- | ---- |
| 1                         | 1600x857 — 1.37 MP, under budget | 57.5 |
| 2, before the budget held | 3200x1714 — 5.48 MP              | 27.1 |
| 2, with the budget held   | 1980x1060 — 2.10 MP              | 30.5 |

The middle row is a bug that these measurements found: `choosePixelRatio()`
was correct and applied correctly at startup, but `onWindowResize()` carried
its own copy of the old width-based rule and silently reinstated the full
device ratio on the first resize. `tests/pixelBudget.spec.js` pins it, and
was confirmed to fail when the old line is put back.

- **Asset Size:** 2.7 MB total textures and audio (WebP compressed, -64.9% vs original)
- **Initial JS:** `main` 62 KB gzip, `three` 139 KB, `gsap` 28 KB, `i18n` 28 KB.
  The trilingual dictionary is its own chunk: it is 115 KB of string data that
  changes far less often than the code around it, so as part of `main` every
  copy edit invalidated it for returning visitors. Splitting it moved `main`
  from 91 KB to 62 KB gzip and lets the two load in parallel.
- **Deferred:** the 155 KB MediaPipe vision bundle and its 36 MB of WASM and
  model weights load only when a visitor opts into hand control.
- **Lighthouse Desktop:** Performance: **87**, Accessibility: **100**, Best Practices: **100**, SEO: **100**
- **Lighthouse Mobile:** Performance: **44**, Accessibility: **95**, Best Practices: **100**, SEO: **100**
- **Console Errors:** 0 unhandled exceptions across desktop and mobile devices.

---

## 📄 License

MIT License. See [LICENSE](LICENSE) for details.  
Created with ❤️ by **Azimjon Kamiljanov**.
