# Changelog

All notable changes to controller-bit. Versions follow semantic versioning;
each shipped version also lands on GitHub Pages.

## [2.7.0] - 2026-12-16 — Tier 1 complete: cleanup, profiles, robot feedback

The first roadmap tier: finish what was already half-built rather than adding
new surface area.

### Added — the app can finally hear the robot
- **Inbound UART is wired up.** `uBitBLE.onUartTx` existed, notifications were
  started, and **nothing subscribed** — the app was write-only, so a micro:bit
  whose MakeCode program had crashed looked identical to a healthy one. Silence
  was the only signal, which is the same class of failure as the blank page and
  the stranded UP event: no information where the user needed it.
- Anything the firmware prints with `serial.writeLine()` now appears in the app.
  `src/js/inbound.js` splits the byte stream into lines, tolerates a multi-byte
  character split across packets, bounds a runaway write, and surfaces invalid
  UTF-8 rather than dropping it — a garbled message from a crashing robot is
  exactly when you want to see it.

### Added — create and rename binding profiles
- Multi-Robot mode could pick a profile and delete one but never **make** one;
  the list was whatever migration produced. `createProfile()` and
  `canCreateProfile()` added, kept separate from `saveProfile()` because that
  one overwrites silently. `renameProfile()` existed and was never exposed.
- The robot card gains **New** and **Rename** beside the profile select.

### Changed
- Robot-card pressed-state chips use the same aliases as the stage, so a user
  watching a card light up sees the name they pressed rather than a second
  vocabulary.

### Removed
- `src/js/ubitface.js` — zero consumers after 2.6.0 dropped the status-line face
  and 2.6.2 the card face — plus its CSS (grid, dots, breathe animation,
  keyframes) and its unit test.
- Onboarding copy was two releases stale: it described an app with no themes,
  no aliases and no multi-robot. Rewritten, and it now mentions keyboard input.

### Test notes
- 220 assertions, 44 files, all green.
- Every new suite verified to fail without its change: cleanup 3/4 → 4/4,
  profile CRUD 0/7 → 7/7, inbound 9/10 → 10/10 (the integration test catches a
  missing subscription specifically).

## [2.6.4] - 2026-12-15 � number-pad aliases corrected

### Fixed
- **The number-pad aliases were mapped to the wrong buttons.** The four round
  buttons were labelled by their own sequence (`1`→C, `2`→D, `3`→E,
  `4`→F), which put the letters in the same order as the protocol digits and
  read as if nothing had been relabelled. They now follow the physical
  arrangement the user reads at a glance:

  | button | alias |
  |---|---|
  | `1` (top) | **D** |
  | `2` (bottom) | **E** |
  | `3` (left) | **F** |
  | `4` (right) | **C** |

  Updated in `ALIAS_BY_CONTROL`, every layout, and both alias test suites.

## [2.6.3] - 2026-12-14 — what only looking at the screen could find

The impeccable engine installed once the sandbox stopped blocking it, so these
were found by **rendering the app and looking at it** — every one of them was
invisible to a green test suite.

### Fixed
- **The stage was unusable on a phone.** `getX()` and the button radius both
  used `getScaleY` — the *height* scale — so on a 390×844 screen every control
  was 20% of the canvas height (169px across) and the left/right clusters ran
  off both edges. A single `getScale()` (`min(scaleX, scaleY)`) now drives
  geometry: landscape stays height-driven, portrait is width-constrained.
- **Every button drew two secondary labels.** The alias layer drew the protocol
  letter beneath the alias, and the older alt-text block drew its own glyph in
  the same spot — `C` over `1`, `▲` over `A`, which read as a rendering fault.
  One sub-label at a time; the protocol letter wins because it carries the
  firmware mapping.
- **The disconnected helper card covered the controls.** It floated at
  `bottom: 110px`, hiding the lower d-pad — the hint obscured the very buttons
  the user was about to press. Moved to the top band, and the duplicate CONNECT
  beneath it is hidden while the card is up.
- **The settings dialog let the canvas bleed through.** Background was
  `--bg-glass` (72% alpha), so a blurred grid of control shapes showed behind
  the text. Opaque `--bg-z1` now.
- **The Bindings table listed the number pad before the d-pad.** `CONTROL_IDS`
  came from `Object.keys(CONTROL_CODES)`, and JavaScript orders integer-like
  keys first regardless of declaration order — so rows read `1,2,3,4` then
  `A,B,C,D`. Now an explicit array, and rows use their aliases (`Up (A)`,
  `C (1)`) so a row and a button name the same thing.

### Test notes
- `userflows` UF16 had been passing **by accident**: it clicked the first
  direction chip, which was `1` only because of the ordering bug, and `1`
  happened to be unbound. With the order fixed, the first chip is the sector's
  only binding — the app correctly refuses to unbind it, and the old assertion
  failed. The test now picks an unbound chip and explains why.
- 200 assertions, 41 files, all green.

## [2.6.2] - 2026-12-14 — five UI/UX fixes

### Fixed
- **Settings overlapped the footer.** `.content` had both `flex: 1` and
  `height: 100%`; in a flex column the percentage resolves against the parent's
  height, not the leftover space, so the pane overflowed the dialog.
- **Bindings vanished in Multi-Robot mode.** `initMultiRobot()` hid
  `#section-controller`, which the 2.6.0 topic split had turned into the
  *Bindings* pane. It now hides the global pad settings instead. Worse, even
  when visible the tables edited one global set while each robot resolved input
  from its own profile — so edits went nowhere. The pane now edits the active
  robot's profile and says whose it is.
- **The robot-card face ran alongside the card's own lamp.** The 5×5 dot-matrix
  face duplicated the `.robot-dot` in the title row; the face is gone.

### Added
- **Arrow aliases and a Raw/Alias label mode.** The four direction buttons show
  `▲ ▼ ◀ ▶`; a Layout-pane selector switches every control between **Alias**
  (arrows / C-D-E-F, protocol letter small beneath) and **Raw** (A-B-C-D /
  1-2-3-4 only).
- **A design scale.** The stylesheet used 13 spacing values, 8 radii and 11 font
  sizes, so surfaces read as pages stapled together. Added `--space-{1..6}`
  (4px grid), `--radius-{sm,md,lg}` and `--text-{xs..xl}` (1.25 ratio), and
  normalised every literal. A test now fails the build on any off-scale value.

## [2.6.1] - 2026-12-13 — the blank-page fix

### Fixed
- **An unclosed `<div>` made the whole app render blank.** Adding
  `.settings-body` left one tag open, so the HTML parser treated every following
  top-level element as a child of `.settings-dialog` — the canvas wrapper, the
  status line, the connect buttons. The dialog is `display: none`, so all of it
  disappeared: a black page with only the title and the gear.
- Why nothing caught it: every test queried by selector, and a swallowed element
  still answers `querySelector`. The suite was green while the app was
  unusable. New `tests/structure.test.mjs` parses the built HTML and requires
  each major region to be a **direct child of `<body>`** — parentage, not
  presence, which is what makes it able to fail.

## [2.6.0] - 2026-12-13 — mono themes, readable controls, two-pane settings

The app stops looking like a generic dashboard. Three coupled changes, one
release.

### Added — monochrome theme family
The theme now has two independent axes, so a palette is selectable without
touching light/dark:

```
data-theme    dark | light                  (mode, unchanged)
data-palette  mono | strict | graphite      (palette; absent = mono)
```

- **Mono Dark / Mono Light are the new defaults.** Near-black or near-white
  surface with the accent collapsed onto the foreground, so the chrome is quiet
  and the controls carry the contrast. Graphite — the original blue ramp —
  stays selectable, and `Strict` is pure luminance on top of mono.
- `--success` and `--danger` deliberately stay chromatic in the mono palettes:
  the connection dot has to read as green/red, which pure monochrome breaks.

### Added — control aliases
Every on-screen control now shows a name you can read, with the micro:bit
protocol letter small beneath it, so the screen means something without
breaking the MakeCode mapping. **The bytes sent are unchanged** — the alias is
a display layer. Left cluster reads Up/Down/Left/Right, right cluster C/D/E/F.

### Added — connection status dot
The decorative 5×5 robot face is gone from the status line, replaced by one
colour-coded dot: green connected, red disconnected, grey for "no Web Bluetooth"
or "not connected yet". Settings rows show `Up (A)` instead of `micro:bit A`.

> Scope note: only the *status line* face was removed. Multi-robot cards keep
> theirs — `ubitface.js` and `multi-robot.js` are untouched, and a test guards
> that.

### Changed — Settings is a two-pane dialog
Six topics (Connection, Layout, Controls, Bindings, Appearance, Multi-Robot)
with one pane visible at a time, so you can see which part of Settings you are
in instead of scrolling one long column. Collapses to a scrollable strip on
narrow screens. Every element id the app queries is preserved.

### Fixed while building this
- **Mono Strict could never be selected.** It had no selector of its own, and at
  specificity (0,1,0) it lost to the mono blocks regardless of source order.
- **`:root` carried graphite values**, so Strict inherited a graphite background
  instead of a mono one.
- **The WCAG test could not see new palettes.** It scraped two literal selectors
  out of `styles.scss`, so a palette added under a different selector passed
  unnoticed. It now drives the real cascade through `getComputedStyle` and
  covers all four mode×palette combinations, measured (mono dark 5.34:1,
  mono light 4.76:1 on the tightest pair).

### Test notes
- 181 assertions across 37 files, all green.
- New: `aliases`, `themes-mono`, `statusdot`, `settings-nav`.
- Each new suite was verified to **fail on the pre-change code**; the guards
  that pass either way (id preservation, the robot-card face) are called out in
  their own test names.

## [2.5.6] - 2026-12-11 — input state, storage and multi-robot fixes

Nine bugs across five subsystems, each reproduced against the built bundle and
each preserved as a regression test that **fails on the old code**.

### Fixed — BLE session state (2.5.5)
- **A button held across a reconnect never sent its DOWN.** The app's held-set
  survived the outage, so the still-held control looked "already held" on
  connect and the first press after any BLE blip silently did nothing — you had
  to press twice. Multi-robot already resynced; single mode never did.
- **A release that happened while disconnected was stranded.** The DOWN was
  accepted by the robot, then the link died and the GATT queue discarded the
  UP, leaving the robot believing the button was held forever. Reconnect now
  replays exactly the missing UPs, tracked per connection.
- **A rejection from the moment the link comes back.** `onConnect` fires before
  the first poll frame, so a retry that lands in that window used to be lost.

### Fixed — touch input
- **A touch stick stayed dead after a reconnect.** `onConnect` relies on the
  next poll frame to re-press what is still held, which works for pad buttons.
  Touch sticks are not polled — they act only on a *sector change* — so the
  remembered sector made the still-held stick a no-op. You had to return the
  stick to centre and push again. Same class as the pad-button bug, different
  input source, so the 2.5.5 fix did not cover it.

### Fixed — BLE transport
- **A transient GATT write rejection silently lost the event.** The rejected job
  was shifted off the queue and only logged; nothing retried it. A lost UP
  leaves the robot believing the button is held, a lost DOWN means the press
  never happened. Retries are capped and front-of-queue, so FIFO holds and an
  UP can never overtake its own DOWN.
- **An abandoned device's disconnect tore down the live connection.** Moving to
  a new device left the old one holding its `gattserverdisconnected` listener.
  When it finally dropped — often minutes later — its handler stopped the
  *current* connection's pump. The live link then accepted events into a queue
  nothing drained: connected, controls listed, no control at all, no error.

### Fixed — multi-robot
- **Removing a robot left its controller bound to the dead slot.** The
  `slot.onUnassign` hook that `removeSlot()` relies on was never assigned, so
  the guard did nothing. Every robot added afterwards came up unbound and
  ignored a connected pad until it was re-picked by hand.

### Fixed — storage
- **One corrupt stored value killed the entire joystick.** `bindings.js`
  validated that `directions` is an object but never that its values are
  arrays, so a stored `{up: 5}` threw on every stick sample and all eight
  sectors died. Storage is editable in DevTools and survives upgrades. Invalid
  sectors now fall back per-sector, and the repaired form is written back.
- **A layout id that no longer exists rendered a blank stage** — no controls and
  no way back except editing storage by hand. Latent rather than live today
  (only ids 1/2/4/9 have ever shipped), but storage outlives releases.

### Fixed — UI
- **The layout editor could delete every control.** Its "never leave an empty
  layout" guard counted the stored override map *plus* the registered elements,
  but the override map holds the `{removed:true}` rows the guard itself writes,
  so the total grew with each removal and `count <= 1` became unreachable.
  Layout 4 went 5 controls → 0. It now counts only what is on the canvas.

### Added
- `src/js/robot-model.js`: an explicit model of the firmware's "which buttons
  are down" table. Every input bug in this app has been about that table, and
  until now each test re-derived it from the wire with its own ad-hoc loop —
  each disagreeing slightly about session boundaries, which is how a fuzzer
  reports its own modelling bugs as app bugs.
- `tests/fuzz-control.test.mjs`: adversarial gesture fuzzer asserting the robot
  ends idle (I1), the pipeline never throws (I2), nothing is left lit (I3), and
  the pump serialises writes (I4). Seed-reproducible.
- Regression suites: `robot-model`, `disconnect-hold`, `disconnect-session`,
  `disconnect-state`, `touch-reconnect`, `blefailures`, `storage-corrupt`,
  `slot-unassign`, `editor-empty`.
- `harness.boot()` gains a `storage` option, seeding `localStorage` *before* the
  bundle runs — the only way to test what a user actually arrives with.

### Test notes
- 159 assertions across 32 files, all green.
- `tests/multidup.test.mjs` and `tests/multirewire.test.mjs` remain
  **timing-dependent weak guards** (documented under 2.5.3). They are not
  counted as proof of anything.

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
