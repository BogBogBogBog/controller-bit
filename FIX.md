# FIX.md โ€” Extreme-case audit findings

Generated from a full failure-path sweep of every feature (layout editor,
bindings, controller, BLE stack, service worker, theme, onboarding). **No
fixes applied yet** โ€” this file is the work order. Each item lists: what
breaks, when it bites, severity, and the shape of the fix.

Priority: ๐”ด must fix ยท ๐ก should fix ยท ๐ข nice to have

---

## ๐”ด Critical

### 1. GATT event queue is LIFO โ€” rapid taps arrive in the wrong order
**Where:** `src/js/uBit.js:50-53` (`BluetoothService.doGattEvent` uses
`gattEventQueue.pop()`), pushes at `:69-73`.
**Bite:** Press A then B quickly (or press+release fast): events are sent in
reverse. A press sent *after* its release โ’ the micro:bit believes A is stuck
down. Worst case for a game controller: permanently stuck inputs until the
user taps that button twice more.
**Fix shape:** one word โ€” `pop()` โ’ `shift()` (or push/unshift). Add a test
driving the queue with two events and asserting order.

### 2. Dead GATT writes โ’ unhandled promise rejections every 40 ms
**Where:** `src/js/uBit.js:50-53` โ€” `doGattEvent` pops and invokes the queued
closure; the closure calls `ubitEvent.writeValue(...)` (async, line 70) whose
rejection is never caught.
**Bite:** micro:bit walks out of range / disconnects while events are queued โ’
`writeValue` rejects โ’ unhandled rejection storm (one per 40 ms tick until the
queue drains). On some Android WebViews this degrades the page; console fills.
**Fix shape:** wrap the popped call: `Promise.resolve()(...).catch(() => {})`
plus optionally drop the queue on `gattserverdisconnected`.

### 3. Layout editor: added controls can collide โ€” duplicate ids, double events
**Where:** `src/js/main.js` add-control handler (writes
`add:<kind>:<control>:<ts>` overrides) + `layouteditor.applyCustom`.
**Bite:** Add "Button A" twice (or add A when A exists) โ’ two canvas rows with
id `A`. Consequences: every A press fires **two** BLE events
(`sendControlEvent` runs per element callback), `setElementActive` lights both,
and `removeElementsById` only removes the first. Same for a second joystick
with id `stick`/`left`.
**Fix shape:** in the Add handler, refuse an id that already exists in the
current layout (flash the bar / disable the option); cheap and prevents the
whole class of duplicates.

### 4. User-added joystick named `left`/`right` silently feeds the UART stream
**Where:** `src/js/main.js:273-291` โ€” the UART interval keys off touch events
with id `left`/`right` only.
**Bite:** user adds a joystick (any layout) โ€” it gets id `stick` (safe), but if
a future rename or add ever produces `left`/`right` outside layout 9, its
proportional x/y would be written to UART at 50 Hz, fighting the MES_DPAD
firmware. Guard is implicit, not enforced.
**Fix shape:** either restrict the UART handler to `gamepad.currentLayoutId === "9"`,
or tag joystick descriptors with `uart: true` at definition time and check that.
Also add the missing regression test (test gap noted below).

---

## ๐ก Should fix

### 5. Custom layout overrides leak across orientations
**Where:** `layouteditor.js` (`applyCustom(layoutId, โ€ฆ)`) + `gamepad.js
setGamepadLayout` (portrait and landscape both apply the same `layoutId`
overrides).
**Bite:** drag controls in landscape, rotate to portrait โ’ landscape
coordinates (virtual units, ยฑ60) land outside the narrow portrait canvas โ’
controls unreachable. Editor becomes a trap after one rotation.
**Fix shape:** key overrides per orientation: `layoutId + (portrait ? ":p" : "")`
in both `setElementOverride`/`applyCustom`/`clearLayout`, and have the editor
bar's Reset clear both keys. Update the editor test accordingly.

### 6. `clampVirtual` ยฑ60 lets controls land off-screen on narrow/portrait canvases
**Where:** `layouteditor.clampVirtual` (fixed ยฑ60) + `Element.getX/getY`
(scale is % of canvas **height**).
**Bite:** in portrait, x = ยฑ60 is ~2ร— the visible width โ’ control dragged
partly/fully off-screen and unreachable; only Reset rescues it.
**Fix shape:** clamp against the live canvas aspect: pass the stage's
width/height ratio and clamp x to ยฑ(width/height ร— 50 โ’ margin). Keep the
function pure by accepting bounds as arguments.

### 7. Editor drags lost when the pointer leaves the canvas / window
**Where:** `main.js` editor pointer handlers (no `setPointerCapture`).
**Bite:** fast drag past the screen edge (or over the editor bar) โ’ pointerup
happens off-canvas โ’ move silently discarded mid-gesture; control snaps back.
**Fix shape:** `canvas.setPointerCapture(e.pointerId)` on pointerdown; release
on pointerup/cancel. ~2 lines.

### 8. Deploy version bump doesn't touch `package-lock.json` โ’ lockfile drift
**Where:** `deploy.mjs` bump step writes only `package.json`.
**Bite:** next `npm install` rewrites the lock with the new version โ€” a noisy
diff unrelated to the change being installed, and CI-less setups accumulate
drift.
**Fix shape:** after bumping, update `package-lock.json`'s two `version`
fields (root + `packages[""].version`) with the same `fs` write, and include
it in the bump commit (the preflight already whitelists both files as dirty).

### 9. Canvas redraw loop runs at 100 Hz forever โ€” battery + jank cost
**Where:** `gamepad.js` `CanvasStage` ctor: `setInterval(drawElements, 10)`.
**Bite:** constant repaint even when nothing moves (settings open, page
hidden). On phones this is measurable battery drain; also competes with the
controller poll loop.
**Fix shape:** draw on demand โ€” repaint on `isActive`/knob changes and at a
low idle cadence (e.g. 250 ms) otherwise; pause entirely on
`document.hidden`. Keep the 10 ms path only while a touch/knob is active.

### 10. Controller "active pad" can be null on desktops that report pads lazily
**Where:** `controller.js chooseActive()` runs once at `start()`; some
platforms don't list a pad until its first button press.
**Bite:** paired controller shows "No controller detected" until the user
presses a button โ€” confusing, and if `onGamepadsChanged` fired before the
settings DOM existed the list never refreshes.
**Fix shape:** re-run `chooseActive()` inside the poll loop (cheap null-check)
so the first button press claims the pad; the existing `gamepadconnected`
handler already covers the rest.

---

## ๐ข Nice to have

### 11. FIXED (v2.0.5). `doGattEvent` guards the queue with `gattEventQueue <= 0` (array vs number)
**Where:** `src/js/uBit.js:51`.
Works by accidental coercion (empty array โ’ 0). Replace with
`if (!gattEventQueue.length) return;` โ€” same behaviour, honest code.

### 12. FIXED (v2.0.5). Old theme caches: `ubitface.idle()` calls `clearInterval` on a `setTimeout` id
**Where:** `ubitface.js` (`pulseTimer`). Interchangeable in practice; use
`clearTimeout` for clarity. Cosmetic.

### 13. FIXED (v2.0.5). Theme chips: no chip highlighted when stored mode is corrupt
**Where:** `shell.js` โ€” `getThemeMode` normalises to `auto` but chips compare
against the raw stored value. Highlight `auto` when the stored value is
invalid (one-line normalisation before the chip loop).

### 14. FIXED (v2.0.5, tests added). Test gap: no test pins the UART guard (finding 4) or the editor
duplicate-id rule (finding 3)
**Where:** `tests/smoke.test.mjs`. Add after fixes 3/4 land: (a) layout 1
containing a row with id `left` must never be constructible via the editor;
(b) `applyCustom` with two `add:` overrides of the same control keeps both but
the Add handler must refuse โ€” assert the handler's guard once extracted into
a pure helper.

### 15. FIXED (v2.0.5). `drawTouches` debug colours index by touch identifier string
**Where:** `gamepad.js:95` โ€” `colors[identifier]` with identifier a touch id
(number) โ’ `undefined` for ids โฅ 5, draws `rgba(undefined,...)` = black blob
with "Show touches" on. Debug-only; index with `i % colors.length` instead.

### 16. NO ACTION (correct as-is). Service worker: `caches.match(req)` before network for subresources
ignores the fresh copy on background updates
Already mitigated by network-first for navigations + version-bump cache
naming. Optional: `stale-while-revalidate` for hashed `/assets/*` fonts (they
never change per version, so cache-first is correct โ€” leave as is). No action.

---

## Verified NOT bugs (checked during the sweep)

- Empty-array `<= 0` coercion in `doGattEvent` (works; see #11 for cleanup)
- `gamepadconnected` not firing until first button press (platform behaviour;
  UI already instructs "press a button")
- Two gamepads: first-wins policy holds; disconnect hands over cleanly
- `helperDismissed` uses `sessionStorage` โ€” re-shows next session by design
- Offline fallback: SW network-first navigation falls back to cached
  `/controller-bit/`; URLS list covers all deployed files (tested)
- Portrait variants cover the same control ids as landscape (tested)
- Stuck-button guard: controller disconnect force-releases held controls
  (edge 6.3, tested)

---

**Suggested order:** 1, 2 (BLE correctness) โ’ 3, 4 (editor safety) โ’ 5, 6, 7
(editor usability) โ’ 8, 9, 10 (hygiene) โ’ ๐ข as convenient.
Every item is one small commit; ship as v2.0.5 with the SW version bump so
phones pick it up immediately.
