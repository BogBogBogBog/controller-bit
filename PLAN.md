---

## 12. UX/UI OVERHAUL ADDENDUM (active work contract)

Build-phase-1 shipped (v1.0.3). This section overrides sections 1-11 where
they differ. Skills in use: **unslop** (audit → direction → 9 passes) and
**ponytail** (smallest complete change; no new dependencies).

### 12.0 User decisions (locked)

| # | Decision | Value |
|---|---|---|
| 12.1 | Pain points | ALL of: visual style, ergonomics, settings organisation, connection feedback, portrait, onboarding |
| 12.2 | Visual direction | Modern clean — frosted glass |
| 12.3 | Scope | Full overhaul |
| 12.4 | Theme mode | Auto (follows system light/dark) + manual override (Light/Dark/Auto) |
| 12.5 | Accent colour | Blue (one accent, carries active/connected states) |
| 12.6 | Onboarding | First-run 3-step overlay (skippable, remembered) AND persistent helper card whenever disconnected |
| 12.7 | Ergonomics | Fix arrangements + reposition joystick + **full editable layout** (drag/resize/add/remove per control, per layout, saved to localStorage, Reset restores presets) |
| 12.8 | Portrait | First-class: controls re-arrange vertically (d-pad left, buttons right, stacked); no blocking wall |
| 12.9 | micro:bit face | Decorative only: stylised 5×5 dot-matrix face that animates on button events (no firmware requirement, not a real LED mirror) |
| 12.10 | Motion | Subtle: fade/slide transitions, gentle press animation, connection fades; honours prefers-reduced-motion |
| 12.11 | Settings | One scrolling panel, grouped sections (Connection / Layout / Controller / Appearance) with sticky headers |

### 12.1 Audit of current UI (unslop signs)

Current state is "light slop / under-designed" rather than loud-slop:
- **A1** Monochrome grey-on-grey: $background-base #454545 vs elements #252525-#333 — surfaces differ by ~2% luminance, no hierarchy (styles.scss:3-13).
- **A2** Flat unpainted buttons: CONNECT/DISCONNECT are plain rectangles with a text-shadow glow (main.scss:65-67 - glow = slop sign).
- **A3** No theme system: hard-coded hex everywhere (main.scss, settings.scss, statusline.scss, landscape-warning.scss).
- **A4** Two Google fonts loaded (Kufam + Press Start 2P) but Press Start 2P renders 8px text = unreadable on phone (gamepad.js:257).
- **A5** Settings dialog = unstructured wall: 5 checkboxes + selects + 2 remap tables in one scroll, no grouping, no headers.
- **A6** Landscape "wall" blocks 100% of portrait use with no alternative (landscape-warning.scss:35-38).
- **A7** No onboarding: first-run users see a floating CONNECT with no explanation; browser-BLE-unsupported message is a 10s scrolling marquee (notification.js:29-38).
- **A8** Connection state = one icon + text in the status line only; no prominent state anywhere.
- **A9** Buttons drawn on canvas with hard-coded rgba fills; no pressed animation beyond fill change (gamepad.js:250-255).
- **A10** Emoji arrows (◀▶▲▼) used as altText on canvas (layouts.js) - allowed (canvas glyphs, not DOM emoji) but inconsistent size.

### 12.2 Direction (unslop 5 lines)

- **Product**: a phone gamepad that drives a micro:bit robot over Bluetooth, for makers and students.
- **Character**: tool-like, tactile, friendly-precise.
- **World**: electronics workbench at night - graphite neutrals, the micro:bit's 5×5 LED matrix as the only material flourish.
- **Moments**: (1) the gamepad canvas itself - big, tactile, soft-depth controls; (2) the decorative 5×5 dot-matrix micro:bit face in the status area.
- **Signature**: the 5×5 dot matrix - the face, the connection indicator (dots fill as states change), and the onboarding illustration all reuse it.

Tokens (from unslop tokens.md, adapted): graphite ramp; accent blue #3B82F6
(light) / #60A5FA (dark); text roles primary/secondary/muted; radius: controls
10, cards 16, panels 20; spacing on 4px grid; fonts: Kufam stays (brand),
Press Start 2P replaced by Kufam bold for canvas button labels (readability).

### 12.3 Work items (ordered, each independently shippable + revertable)

| # | Item | Files | Notes |
|---|---|---|---|
| W1 | Theme system: CSS custom properties, `data-theme` attr on `<html>`, auto via `prefers-color-scheme`, override select (Auto/Light/Dark) persisted `themeMode` | styles.scss (all partials move to vars), main.js | Ponytail: one ramp, ~20 vars |
| W2 | Frosted surfaces: `backdrop-filter: blur` panels, surface steps, hairline borders; remove text-shadow glow (A2) | main.scss, settings.scss, statusline.scss | |
| W3 | Canvas control restyle: soft depth (two-tone fill + subtle shadow), pressed = scale+fill animation, bigger labels (fixes A4/A9) | gamepad.js draw(), layouts.js altText | |
| W4 | Status face: decorative 5×5 dot-matrix component (DOM, not canvas) in status area; idle = slow breathing dot pattern (skipped if reduced-motion), event = pulse, connected = 2 dots, disconnected = 1 dim dot | new src/js/ubitface.js, statusline.scss | W9 signature |
| W5 | Connection feedback: status line shows face + state; CONNECT button becomes prominent pill accent when disconnected (A8) | main.scss, index.html | |
| W6 | Portrait first-class: replace wall with auto-re-layout - gamepad layouts get portrait variants (stacked); settings/status normal flow (A6) | gamepad.js setGamepadLayout (orientation-aware), layouts.js, landscape-warning.scss | |
| W7 | Onboarding: first-run 3-step overlay (what it does / allow bluetooth / connect) + persistent helper card when disconnected (A7, 12.6) | new src/js/onboarding.js, index.html, onboarding.scss | |
| W8 | Settings regroup: sections Connection / Layout / Controller / Appearance with sticky headers (A5, 12.11) | index.html, settings.scss | |
| W9 | Layout editor (biggest): per-layout Edit mode in settings → canvas enters editor (controls draggable, resize handle, add/remove palette of A/B/C/D/1-4/joystick), positions persisted `layoutCustom-<n>`, Reset restores preset | new src/js/layouteditor.js, gamepad.js, settings.scss | 12.7 |
| W10 | Motion pass: named transitions (colors/opacity/transform only), one easing, press micro-scale, reduced-motion respected (12.10) | all scss | |

Dependency order: W1→W2→W3 (theme before surfaces before canvas) ;
W4→W5 (face before status) ; W6, W7, W8, W9 independent ; W10 last.

### 12.4 Edge cases

- E1 `backdrop-filter` unsupported (old Android WebView): solid fallback colour via `@supports`.
- E2 Layout editor drag on touch: pointer events only, `touch-action: none` on canvas during edit; editor must not fight the gamepad's own touch handlers (suspend them while editing).
- E3 Custom layouts + layout switching: stored per layout id; switching layouts loads that layout's custom or preset; Reset clears only the current layout's custom.
- E4 Portrait variants: only layouts 1/2/4 get portrait arrangements; layout 9 (dual joystick) keeps landscape-only prompt (a soft, dismissible hint).
- E5 Auto theme flip mid-session: listen to `matchMedia('(prefers-color-scheme)')` change; re-render canvas colours (canvas uses ctx fills from vars via getComputedStyle).
- E6 Onboarding overlay must not trap: skippable at every step, never re-shows after done/skip (`onboardingDone`).
- E7 Editor + external controller: pad input keeps working but does not move controls; visual feedback (setElementActive) still fine.
- E8 SW cache: version bump per deploy as established (v1.0.4+).

### 12.5 Tests (extend tests/smoke.test.mjs)

- T1 theme: `themeMode` default = auto; setting Dark sets `data-theme="dark"`; invalid → auto.
- T2 layouts still construct; portrait variant data exists for 1/2/4 (portraitLayouts), layout 9 has none (E4).
- T3 ubitface: constructs 25 dots; `pulse(controlId)` toggles expected dot classes; reduced-motion path no-ops.
- T4 layout editor model: move/resize/add/remove round-trip through save/load; Reset restores preset coordinates; corrupt storage → preset.
- T5 onboarding: overlay shows when `onboardingDone` unset; skip sets it; never again.
- T6 existing 10 tests stay green (regression).

VERIFY: `npm test` (in-process runner), `npm run build`, `npm run serve` + manual phone pass for frosted/portrait/editor feel.

### 12.6 Acceptance criteria (per deliverable)

- AC-U1: Site renders Light AND Dark from one token set; Auto follows system; override persists. No hard-coded surface hex left in scss.
- AC-U2: Frosted panels visibly layered (blur supported) or solid fallback (E1); glow text-shadow gone.
- AC-U3: Canvas buttons show pressed animation; labels ≥14px equivalent readable; arrows consistent.
- AC-U4: 5×5 face pulses on any button event; states readable at a glance (W4/W5).
- AC-U5: Portrait phone: layouts 1/2/4 usable with no blocking wall; layout 9 shows soft hint only.
- AC-U6: First run shows 3-step overlay; skip remembered; disconnected helper card otherwise.
- AC-U7: Settings grouped in 4 sections with sticky headers.
- AC-U8: Editor: drag any control, resize, add/remove, save per layout, Reset restores preset; game controls suspended while editing (E2).
- AC-U9: All motion via tokens; zero `transition: all`; reduced-motion honoured.
- AC-U10: `npm test` green (15+ tests), build <30s, version bumped per deploy.

### 12.7 Out of scope (this pass)

Real LED mirroring over UART (12.9 = decorative only), native bridge (2.7 stands),
new layouts beyond portrait variants, per-control colour themes, iOS app.

### 12.8 Gaps

- G-UX1: exact accent blue shade to be confirmed against contrast (WCAG 4.5:1 on both themes) during W1; chosen shades above are the starting point.
- G-UX2: onboarding copy wording (3 steps) drafted during W7, shown to user before deploy.
