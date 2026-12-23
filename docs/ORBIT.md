# Orbit V4 verification and release notes

## Local views

Run `npm ci`, then `npm run dev`. The default development address is http://127.0.0.1:8197/. For the production bundle run `npm run verify` and `npm run preview -- --port 8197` instead.

| Entry                       | Purpose                                                                       |
| --------------------------- | ----------------------------------------------------------------------------- |
| `/`                         | Night over Tashkent, local clock, project rail                                |
| `/#system`                  | Solar system and guided flight                                                |
| `/?view=profile`            | Text profile, project index, skills and contact. No WebGL renderer is loaded. |
| `/?lang=en` and `/?lang=ru` | English and Russian, also available in the profile                            |

Use the menu to control motion, sound, graphics, relative planet sizes, approximate daylight, and hand gestures. The 11-stop tour runs for 79.2 seconds without pauses and ends at contact. Use arrow keys to step through it and Escape to exit. The profile and project text remain accessible without a camera.

## Rendering and performance

- The opening is a staged sunrise. The optional daylight mode estimates the subsolar direction from UTC and the season. It is an illustration. Planet distances, orbital periods, eclipse widths and apparent sizes are scaled for navigation. The relative size switch compares planet radii, with separate sizes for the Sun and orbit spacing.
- Auto adapts pixel count, bloom, and shader detail. Recovery requires sustained headroom. Manual modes override the governor. Ultra fetches the KTX2 night lights, with WebP retained if decoding fails. Hand recognition loads separately on consent.
- The Earth cloud mask uses alpha. Moon relief uses a brightness-derived bump map. Planet shadows on Saturn’s rings and the Moon’s penumbra are analytic approximations. The sky is baked to a cube map.
- WebGL2 remains the rendering path. Chromium and Firefox exposed the WebGPU API in local tests. WebKit did not expose it. API presence alone does not guarantee GPU support. The scene also uses GLSL and WebGL postprocessing, so switching renderers would require another shader and effects implementation.
- The budget check covers named initial JavaScript and CSS chunks. Textures, fonts, deferred chunks and camera models are separate. Never quote this number as a full network transfer.

## Verification

- `npm run verify` runs formatting, linting, build, unit and distribution checks, and the bundle budget.
- `npm run test:e2e` uses Chrome and a local server on port 8198. Override with `PW_PORT`. The visual suite projects the Sun’s world position after flight completion. It compares a reduced-motion landing image with a checked-in reference, masking the changing clock. Inspect any diff before approving a new baseline.
- The reader, clinic simulation and contact panel also received local Firefox and WebKit smoke tests. Gesture tests use injected landmarks and simulated cameras. These checks do not establish real phone, battery, camera or iOS Safari performance.
- X-Ray examples run locally. The voice sample synthesizes tones without recording. Project links pin a dated public repository revision. Private projects use only their stated technology information.
- Vite advertises chat and presence as disabled and returns HTTP 503 on contact submission. Worker tests exercise mocked integrations. A release check with configured secrets is needed to validate live delivery, Turnstile, and production AI responses. The chat only offers a local link to a known project. Neither model replies nor user text execute commands.

## Release boundary

Private archives and test output are outside the build. Only the built `dist/` assets and Worker code belong in a release. Do not publish the archived worktrees or credentials. Keep the local V4 branch separate until the owner approves publishing. A main-branch push may trigger a Workers build. Obtain approval for both operations before triggering it.

## Local results · 2026-12-23

The release build passed formatting, lint, 309 Vitest checks and 57 Chrome tests including the image comparison. The measured initial JS and CSS budget was 256.1 KiB out of 300 KiB. The six public project repository heads were reachable. The production dependency audit reported zero known findings.

Three isolated Lighthouse mobile runs scored 91, 95 and 95 for performance. Accessibility, best practices and SEO scored 100 in each run. Median LCP was 1.2 seconds, median CLS was 0.012 and median total blocking time was 270 ms. A run concurrent with browser tests scored 88. These are lab results, not real-user INP or phone measurements. Further work should target JavaScript startup and the remaining render-blocking CSS.

The design skill reported **GATE: OFF (no build active)**. Browser screenshots and the Playwright comparison were checked separately. The static profile, gesture simulation, and local contact validation are covered. Live integrations and physical-device acceptance remain unverified.
