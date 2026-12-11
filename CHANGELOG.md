# Changelog

All notable changes to controller-bit. Versions follow semantic versioning;
each shipped version also lands on GitHub Pages.

## [2.5.4] - 2026-12-11 — macOS external controllers

Both bugs below were reproduced against the built bundle with macOS-shaped pads
and are verified to fail on the old code (`tests/macos.test.mjs`, 2/6 failing
pre-fix, consistently).

### Fixed
- **macOS Safari: a connected controller showed no input at all.**
  `navigator.getGamepads()` returns a `GamepadList`, which on Safari (and
  therefore every browser on macOS/iOS) is array-LIKE — it has `length` and
  indices but no iterator — so `for (const p of pads)` threw
  `TypeError: pads is not iterable`. That threw inside `chooseActive()` at boot
  and inside `poll()` every frame, killing the animation-frame chain: the pad
  stayed listed as connected and not one input ever appeared. All five call
  sites now go through one `gamepadList()` snapshot helper.
- **A generic Bluetooth pad was misdetected as PlayStation and lost button 0.**
  `pad-normalise.js` treated any id containing "Wireless Controller" as
  PlayStation raw order. macOS reports *ordinary third-party* Bluetooth pads
  under exactly that id, so button 0 was remapped to index 2 and pressing it
  never reached the game. Detection now requires a real Sony signal —
  `DualShock` / `DualSense` / `Sony` / `PlayStation`, or the Sony USB vendor id
  `054c` (which is what a bare macOS PS4 pad actually carries, e.g.
  `Wireless Controller (Vendor: 054c Product: 05c4)`).

### Added
- `tests/macos.test.mjs`: macOS Chrome + Xbox, macOS Chrome + DualSense,
  macOS Safari + DualSense / Switch Pro / bare-id pads, and a non-iterable
  `GamepadList` (Safari) — each asserting a held button reaches the on-screen
  control.

## [2.5.3] - 2026-12-11 — gamepad event guards, multi-robot re-render

### Fixed
- **A gamepad event could crash its own handler.** `handleConnect` /
  `handleDisconnect` read `e.gamepad.index` unguarded. A page that dispatches
  its own gamepad event (polyfill, extension, test harness) sends a plain
  `Event` with no `gamepad`, and some implementations omit it on disconnect —
  the resulting `TypeError` fired inside a window listener and aborted
  `fireGamepadsChanged()`, so the controller list and the multi-robot cards
  silently stopped refreshing. Both handlers now guard the payload and still
  notify subscribers. (`tests/padconnect.test.mjs` fails 2/4 without this.)
- **Multi-Robot mode sent a duplicate DOWN when the UI re-rendered mid-press.**
  `renderAll()` runs on every controller change and called `wireSlotInput()`
  unconditionally, replacing the slot's input mapper. The replacement starts
  with an empty `lastPhysicalDown`, so the button the user was already holding
  looked like a fresh press and went out a second time (`A↓ A↓ A↑`). The mapper
  is now created once per slot and survives re-renders.

### Test notes
- `tests/padconnect.test.mjs` is a verified regression test (fails on the old
  code). `tests/multidup.test.mjs` and `tests/multirewire.test.mjs` are
  **timing-dependent**: the duplicate DOWN only reproduces when a re-render
  lands inside the press window, so they pass on the old code most runs and
  are kept as weak guards, not as proof.

## [2.5.2] - 2026-12-10 — input ownership, per-stick state, UART crash

Every fix below was reproduced on the **built bundle** before being touched,
and each has a regression test that was verified to FAIL on the old code.

### Fixed
- **A direction died while another input still held it.** Several sources can
  hold the same micro:bit button at once (stick `up` → A, pad button 0 → A,
  the on-screen A). `external-input.js` tracked held controls in one flat
  `Set`, so whichever source released FIRST sent the UP while the other was
  still physically held — the robot believed the button was released, and it
  stayed dead until you pressed it again. That is the reported *"steer forward
  → forward-right → right → forward … forward will not work any more"*.
  Input now flows through a reference-counted `createControlState()`
  (`src/js/control-state.js`): a control is DOWN while **any** source holds it,
  and downstream sees exactly one DOWN and one UP per aggregate transition.
  The on-screen touch shares that state, so it cannot double-fire either.
- **The same control was sent DOWN twice** when the stick sector and a pad
  button both resolved to it. Now emitted once (same ownership fix).
- **Layout 9's two joysticks fought each other.** `main.js` kept ONE module-level
  `stickSector` for every joystick, so pushing the second stick was treated as
  a sector change of the first and released it (`A↓ A↑ D↓` on the wire).
  Stick state is now keyed per element id; both sticks can be held at once.
- **Touch UART notifications crashed.** `UartService.getService()` is static and
  called `this.#onUartTx(e)` from its listener — a private *instance* method —
  so every byte the robot sent back threw
  `TypeError: Receiver must be an instance of class UartService`. The listener
  is now bound to the constructed instance, and `onUartTx` handlers finally
  receive the bytes they are called for (they used to be called with no
  argument at all).
- **Stray touch/mouse releases threw.** `processGamepadTouchEvent` read
  `#touches[id].hasOwnProperty` for an id that was never started (a `mouseup`
  after leaving the canvas, an OS-cancelled gesture, a rotation mid-press) —
  an uncaught `TypeError` inside a canvas listener. The lookup is guarded, and
  controls no longer stick after a rotation.
- **Settings close button was a ~24px tap target.** Given a real 44×44 box
  (it is the only way out of the full-screen settings modal on a phone).
- **Flat type hierarchy.** The app title (14px), the body base (13px) and its
  own version label (13px) were all the same size, so the header read as three
  equal lines; the modal title (18px over a 13px base) and the helper-card
  heading (16px over 13px) were likewise below the 1.25× step at which a size
  change reads as hierarchy. Raised to 18/22/20px and shrank the version label
  to 12px. `npx impeccable detect dist/` now reports **zero** findings.

### Added
- `src/js/control-state.js` — reference-counted control ownership (per
  external-input mapper, so multi-robot slots stay isolated).
- Regression suites: `realsteer`, `touchsteer`, `touchpad`, `ownership`,
  `robustness`, `uart`, `blelifecycle`, `externalinput`, `uicheck`
  (123 assertions across 19 files), plus `tools/contrast-audit.mjs`
  (WCAG AA check of both themes: 0 failures).

## [2.2.0] - 2026-12-07 — Multi-Robot Mode

### Added
- **Multi-Robot Mode** (Settings → Multi-Robot): an explicit toggle. When ON,
  connect **any number** of micro:bit robots, one per card in a scrollable top
  bar — each driven by its **own physical controller**, with its **own binding
  profile, layout and per-player settings** (rumble / Nintendo swap / deadzone).
  **Touch controls are disabled** in this mode; each player's canvas is a live
  display of their controller input in a grid (all players visible at once).
  Toggle OFF restores the exact v2.1.5 single-robot app.
- **Binding profiles**: named, saveable binding sets. Legacy single-robot
  bindings migrate automatically into a "Default" profile. Profiles are
  assignable per robot slot; deleting a profile reassigns its slots; the last
  profile can never be deleted.
- **Auto-reconnect**: robots paired previously are re-attached on page load
  where the browser allows it (never calls `requestDevice` without a gesture);
  otherwise the card shows Connect as before.
- **Per-robot 5×5 face** on every card, showing that robot's connection state
  and event pulses.
- Per-connection BLE architecture: each robot's GATT write queue and pump are
  its own — two robots can never interleave writes. One physical controller
  drives exactly one robot; assignments are exclusive in both directions.
- Robot disconnect handling: that slot goes inert (greyed, controls released)
  and a notification names it; other robots keep playing.

### Fixed
- Nothing user-visible in this release; 2.2.0 is a feature release. All
  existing single-robot behaviour is regression-tested unchanged (41 tests).

## [2.1.5] - 2026-12-07 — controller input pipeline fixed

### Fixed
- **External controllers paired but delivered no input.** Root cause found by
  booting the real bundle with a pad present from the start: every controller
  press threw a `TypeError` inside the poll loop
  (`setElementActive` called `notifyActivity`, which lives on the stage, not
  the gamepad), and the first throw permanently killed the
  `requestAnimationFrame` poll chain — so the pad stayed paired, the list
  stayed populated, but no input ever flowed. Both call sites now target the
  stage, and the poll loop catches consumer errors so a single failure can
  never stop input again.

### Added
- `tests/controllerflow.test.mjs`: two regression tests that boot the real
  bundle with a pad present from boot — press lights on-screen A, release
  clears it, and the poll loop survives a throwing consumer.

## [2.1.4] - 2026-12-07 — realtime repaint restored

### Fixed
- **The canvas is realtime again.** The overhaul replaced the original
  always-on paint tick with an "on-demand" scheduler; every reported symptom
  (blank canvas, laggy presses, clunky feel) traced to that cleverness. One
  unconditional `requestAnimationFrame` chain paints every frame now, like
  the original. Pauses only while the page is hidden or the settings modal
  covers the canvas; both resume on the next frame.

### Changed
- Canvas palette cached: measured **9 forced style recalculations per frame
  → 0** (getComputedStyle in a render loop was a real jank source).
- `backdrop-filter` removed from the always-visible status bar and settings
  button (they sat over a repainting canvas and forced continuous re-blur).
- Canvas repaint pauses while the settings modal covers it.
- Sloppy lerp press animation removed — the pressed state is instant.

## [2.1.0] - 2026-12-07 — press feedback & build markers

### Added
- Press state painted on the next display frame via rAF (later superseded by
  2.1.4's continuous loop).
- Visible build marker: the version under the title is now 13 px accent blue,
  logged as a console banner, and stamped on `<html data-build>` — so
  "which build am I running?" is always answerable.

### Changed
- Touch listeners registered `{ passive: false }` (required for
  `preventDefault` to work without browser-side delay).
- Preview-first workflow: code lands on `main`, GitHub Pages deploys only
  after sign-off on the local preview.

## [2.0.x] - 2026-12-06 — UX/UI overhaul series

### Added — 2.0.0
- **Theme system**: light/dark/auto from one token set, switchable in
  Settings → Appearance.
- **Frosted-glass styling** with solid fallbacks.
- **External controller support**: any pad the browser recognises; live
  controller list, press test, rumble toggle, Nintendo A/B swap toggle,
  user-adjustable deadzone (5–50 %).
- **Button mapping UI**: rows are the micro:bit's eight BLE buttons; press
  Rebind then press the pad button that should send it. Stick directions get
  per-direction toggles; diagonals fire two buttons at once.
- **Layout 4**: left two-axis joystick + four 1/2/3/4 buttons, works with
  stock MES_DPAD firmware (no UART).
- **Portrait layouts** for 1/2/4; the blocking "rotate your phone" wall is
  gone (layout 9 keeps a soft hint).
- **Onboarding**: first-run 3-step overlay (skippable, remembered) plus a
  persistent helper card while disconnected.
- **Layout editor**: open from Settings → Layout → Edit; drag controls,
  add from a palette, remove, reset to preset. Positions saved per layout
  *and* per orientation.
- **Build pipeline migrated** from Parcel (broken on modern Node; needed
  Node 16 + native addons) to plain Node scripts with esbuild + sass. Runs
  on any Node ≥ 18 with no compilation.
- **Safe deploys**: `npm run deploy` publishes only `dist/` to the
  `gh-pages` branch; `main` history is never rewritten. Replaces the
  upstream `deploy.sh` that force-pushed over `main`.

### Fixed — across 2.0.1–2.0.9
- Settings dialog opened off-screen / rendered under the gamepad canvas /
  appeared as an unpaintable ghost (three separate layering and display
  bugs, each screenshot-diagnosed).
- Stale-app bug: the upstream service worker was cache-first forever with
  no takeover, so phones kept running old code no matter what deployed.
  Rewritten: network-first, `skipWaiting` + `clients.claim`, old caches
  deleted on activate, and the worker file itself bypasses HTTP caching
  (`updateViaCache: 'none'`).
- External stick Y axis inverted on the on-screen knob mirror (Gamepad axes
  are maths-oriented; the screen is not).
- Button mapping redesigned after user feedback: v1 stored bindings
  backwards (physical → physical). v2 stores pad button → micro:bit button,
  1:1, with reverse lookup.
- Rebind button submitted the settings `<form>` (default `type="submit"`)
  and reloaded the page — the "settings vanish" bug.
- GATT event queue: FIFO (was LIFO — rapid taps reached the micro:bit in
  reverse and could stick buttons), dead writes caught, queue flushed on
  disconnect.
- Layout editor: duplicate control ids refused; add/remove actually
  rendered; drag delta anchored correctly; overrides sanitised from legacy
  data.

## [1.0.x] - 2026-12-06 — fork bootstrap

### Added
- `controller-bit` forked from
  [JakobST1n/microbit-gamepad](https://github.com/JakobST1n/microbit-gamepad)
  (GPL-3.0). Upstream history preserved under the `upstream-snapshot` tag.
- Smoke test suite; smoke + user-flow suites run on every change.
- GPL-3.0 compliance: LICENSE kept verbatim, modification notice and
  upstream credit in the README, source linked from the page.

### Fixed
- External stick Y-axis inversion (first user-reported bug).
- ESP-style deploy guidance when process spawning is blocked in restricted
  environments.

## Unreleased

- Nothing pending; see [FIX.md](FIX.md) (local working notes, not shipped).
