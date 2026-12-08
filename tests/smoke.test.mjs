/*
 * controller-bit smoke suite (PLAN.md section 7, decision 2.6).
 * Run: node --test tests/
 */
import "./helpers/dom-stub.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");

/* ---------------------------------------------------------------- imports */

const layouts = await import("../src/js/layouts.js");
const bindings = await import("../src/js/bindings.js");
const controller = await import("../src/js/controller.js");
const { createExternalInput } = await import("../src/js/external-input.js");
const shell = await import("../src/js/shell.js");
const { createUbitFace, IDLE_PATTERN, STATE_PATTERN } = await import("../src/js/ubitface.js");
const editor = await import("../src/js/layouteditor.js");

/* ------------------------------------------------------------ test 1-4: build */

test("build produces all required artifacts", () => {
    for (const f of ["index.html", "app.js", "styles.css", "service-worker.js", "manifest.webmanifest"]) {
        assert.ok(fs.existsSync(path.join(DIST, f)), `missing dist/${f}`);
    }
    const assets = fs.readdirSync(path.join(DIST, "assets"));
    assert.ok(assets.length >= 1, "no font assets in dist/assets");
    const img = fs.readdirSync(path.join(DIST, "img"), { recursive: true });
    assert.ok(img.length >= 1, "no img assets in dist/img");
});

test("dist/index.html is fully substituted and wired to bundle outputs", () => {
    const html = fs.readFileSync(path.join(DIST, "index.html"), "utf8");
    assert.ok(!html.includes("{{ "), "unresolved template marker");
    assert.ok(!html.includes("parcel"), "parcel reference leaked");
    assert.ok(html.includes('href="./styles.css"'), "styles.css ref missing");
    assert.ok(html.includes('src="./app.js"'), "app.js ref missing");
    assert.ok(html.includes("controller-bit"), "canonical/publish url missing");
    // malformed upstream canonical (two rel attrs) must not survive
    assert.ok(!/<link rel="canonical" rel=/.test(html), "malformed canonical survived");
    // layout 4 must be selectable (PLAN 2.21)
    assert.ok(html.includes('value="4"'), "layout 4 option missing");
});

test("dist/service-worker.js has a concrete cache list that exists on disk", () => {
    const sw = fs.readFileSync(path.join(DIST, "service-worker.js"), "utf8");
    assert.ok(!sw.includes("{{ CACHE_FILES }}"), "unresolved CACHE_FILES");
    assert.ok(!sw.includes("{{ VERSION }}"), "unresolved VERSION");
    const m = sw.match(/var URLS = \[([^\]]*)\]/);
    assert.ok(m, "URLS array not found");
    const urls = m[1].split(",").map(s => s.trim().replace(/^'|'$/g, "").replace(/^'|'$/g, ""));
    assert.ok(urls.length > 5, "suspiciously short cache list");
    for (const u of urls) {
        assert.ok(u.startsWith("/controller-bit/"), `url not under publish scope: ${u}`);
        const rel = u.replace("/controller-bit/", "");
        if (rel === "") { continue; } // the scope root
        assert.ok(fs.existsSync(path.join(DIST, rel)), `cached url missing on disk: ${u}`);
    }
});

test("dist/app.js contains the MES protocol and no parcel imports", () => {
    const app = fs.readFileSync(path.join(DIST, "app.js"), "utf8");
    assert.ok(app.includes("1104"), "MES_DPAD_CONTROLLER_ID missing");
    assert.ok(!app.includes("parcel-bundler"), "parcel import leaked");
});

/* ------------------------------------------------------- test 5: layouts */

test("layouts: 4 variants, valid kinds, layout 4 shape, no UART id collisions", () => {
    const L = layouts.LAYOUTS;
    assert.deepEqual(Object.keys(L).sort(), ["1", "2", "4", "9"]);
    for (const [variant, rows] of Object.entries(L)) {
        assert.ok(rows.length > 0, `layout ${variant} empty`);
        for (const row of rows) {
            assert.ok(["square", "button", "joystick"].includes(row.kind), `bad kind ${row.kind}`);
        }
    }
    // edge 6.19: only layout 9 may contain joystick ids left/right
    for (const [variant, rows] of Object.entries(L)) {
        if (variant === "9") { continue; }
        for (const row of rows) {
            assert.ok(!["left", "right"].includes(row.id),
                `layout ${variant} uses UART-reserved joystick id ${row.id}`);
        }
    }
    // PLAN 2.21: exactly one joystick + four buttons 1/2/3/4
    const l4 = L["4"];
    const sticks = l4.filter(r => r.kind === "joystick");
    const buttons = l4.filter(r => r.kind === "button");
    assert.equal(sticks.length, 1);
    assert.equal(sticks[0].id, "stick");
    assert.deepEqual(buttons.map(b => b.id).sort(), ["1", "2", "3", "4"]);
});

/* ------------------------------------------------------- test 6: bindings */

test("CONTROL_CODES matches the MES_DPAD protocol constants", () => {
    // cross-checked against upstream uBit.js:26-44 and microbit-dal MESEvents.h
    assert.deepEqual(bindings.CONTROL_CODES, {
        "A": { down: 1, up: 2 }, "B": { down: 3, up: 4 },
        "C": { down: 5, up: 6 }, "D": { down: 7, up: 8 },
        "1": { down: 9, up: 10 }, "2": { down: 11, up: 12 },
        "3": { down: 13, up: 14 }, "4": { down: 15, up: 16 },
    });
});

test("bindings v2: defaults, 1:1 rebind, reverse lookup, corrupt storage recovery", () => {
    globalThis.localStorage.clear();
    bindings.resetBindings();
    // defaults: pad button 0 -> micro:bit A
    assert.equal(bindings.getControlForButton(0), "A");
    assert.equal(bindings.getButtonForControl("A"), 0);
    assert.deepEqual(bindings.getDirectionControls("upleft"), ["A", "C"]);
    // rebind micro:bit A to physical 5: old binding cleared (1:1)
    bindings.setButtonBinding("A", 5);
    assert.equal(bindings.getControlForButton(5), "A");
    assert.equal(bindings.getControlForButton(0), null);
    assert.equal(bindings.getButtonForControl("A"), 5);
    // rebind B to physical 5: physical 5 can only send one button (last wins)
    bindings.setButtonBinding("B", 5);
    assert.equal(bindings.getControlForButton(5), "B");
    assert.equal(bindings.getButtonForControl("A"), null);
    // invalid control ids ignored
    bindings.setButtonBinding("Z", 3);
    assert.equal(bindings.getControlForButton(3), "D"); // unchanged default
    // direction editing
    bindings.setDirectionControls("up", ["B", "C"]);
    assert.deepEqual(bindings.getDirectionControls("up"), ["B", "C"]);
    bindings.setDirectionControls("up", ["B", "NOPE"]);
    assert.deepEqual(bindings.getDirectionControls("up"), ["B"]);
    // corrupt JSON -> defaults restored (edge 6.10)
    globalThis.localStorage.setItem("controllerBindingsV2", "{not json");
    bindings.resetBindings();
    assert.equal(bindings.getControlForButton(0), "A");
    globalThis.localStorage.clear();
});

/* --------------------------------------------------- test 7: controller helpers */

const { joystickKnobOffset } = await import("../src/js/gamepad.js");

test("controller helpers: deadzone, direction, nintendo swap, labels", () => {
    assert.deepEqual(controller.applyDeadzone(0.2, 0.2, 0.3), { x: 0, y: 0 });
    assert.deepEqual(controller.applyDeadzone(0.5, 0, 0.3), { x: 0.5, y: 0 });
    // y inverted: (-y) up. up-right = x>0, y<0
    assert.equal(controller.directionOf(1, -1, 0.1), "upright");
    assert.equal(controller.directionOf(0, -1, 0.1), "up");
    assert.equal(controller.directionOf(-1, 0, 0.1), "left");
    assert.equal(controller.directionOf(0, 0, 0.3), null);
    // exactly AT the deadzone boundary is alive; strictly inside is dead
    // (PLAN edge 6.21: applyDeadzone uses `mag < deadzone`)
    assert.equal(controller.applyDeadzone(0.2999, 0, 0.3).x, 0);
    assert.equal(controller.applyDeadzone(0.3, 0, 0.3).x, 0.3);
    // nintendo swap (PLAN 2.16)
    assert.equal(controller.swappedIndex(0, true), 1);
    assert.equal(controller.swappedIndex(1, true), 0);
    assert.equal(controller.swappedIndex(2, true), 3);
    assert.equal(controller.swappedIndex(3, true), 2);
    assert.equal(controller.swappedIndex(4, true), 4);
    assert.equal(controller.swappedIndex(0, false), 0);
    // labels
    assert.match(controller.buttonLabel(0), /Button 0/);
    assert.match(controller.buttonLabel(12), /D-pad up/);
});

test("joystickKnobOffset: physical stick-up must move the on-screen knob UP (regression)", () => {
    // Gamepad API: pushed UP => axes.y = -1. Screen knob: positive mouseY is UP
    // (drawn at cY - mouseY). Reported bug: stick up rendered the knob below
    // centre. These assertions pin the correct orientation.
    const r = 100;
    const off = (nx, ny) => joystickKnobOffset(nx, ny, r);
    assert.equal(off(0, -1).x, 0);  assert.equal(off(0, -1).y, 100);  // stick UP   -> knob above centre
    assert.equal(off(0, 1).x, 0);   assert.equal(off(0, 1).y, -100);  // stick DOWN -> knob below centre
    assert.equal(off(-1, 0).x, -100); assert.equal(Object.is(off(-1, 0).y, 0) || off(-1, 0).y === 0, true); // LEFT
    assert.equal(off(1, 0).x, 100);   assert.equal(off(1, 0).y, 0);   // stick RIGHT-> knob right
    assert.equal(off(0, 0).x, 0);   assert.equal(off(0, 0).y, 0);
});

/* ------------------------------------------------- test 8: external-input */

function makeHarness() {
    const events = [];
    const visuals = [];
    const input = createExternalInput({
        emit: (id, action) => events.push({ id, action }),
        setVisual: (id, down) => visuals.push({ id, down }),
        setStick: null,
    });
    return { events, visuals, input };
}

test("external-input v2: press/hold/release, stick sectors, diagonals, capture", () => {
    globalThis.localStorage.clear();
    bindings.resetBindings();
    const { events, input } = makeHarness();

    // press pad button 0 (bound to micro:bit A), hold, release
    input.sample({ physicalDown: { 0: true }, direction: null, axes: { x: 0, y: 0 } });
    input.sample({ physicalDown: { 0: true }, direction: null, axes: { x: 0, y: 0 } });
    input.sample({ physicalDown: { 0: false }, direction: null, axes: { x: 0, y: 0 } });
    assert.deepEqual(events, [
        { id: "A", action: "touchstart" },
        { id: "A", action: "touchend" },
    ]);

    // stick sector: up -> A DOWN; move to upleft -> A stays, C added; centre -> both UP
    events.length = 0;
    input.sample({ physicalDown: {}, direction: null, axes: { x: 0, y: 0 } }); // settle
    events.length = 0;
    input.sample({ physicalDown: {}, direction: "up", axes: { x: 0, y: -1 } });
    assert.ok(events.some(e => e.id === "A" && e.action === "touchstart"));
    events.length = 0;
    input.sample({ physicalDown: {}, direction: "upleft", axes: { x: -1, y: -1 } });
    // A already held: only C fires (PLAN 4.6 two-codes-at-once)
    assert.deepEqual(events, [{ id: "C", action: "touchstart" }]);
    events.length = 0;
    input.sample({ physicalDown: {}, direction: null, axes: { x: 0, y: 0 } });
    assert.deepEqual(events, [
        { id: "A", action: "touchend" },
        { id: "C", action: "touchend" },
    ]);

    // a re-bound pad button sends the NEW control (the user's mental model)
    bindings.setButtonBinding("1", 2); // pad X now sends micro:bit 1
    events.length = 0;
    input.sample({ physicalDown: { 2: true }, direction: null, axes: { x: 0, y: 0 } });
    assert.deepEqual(events, [{ id: "1", action: "touchstart" }]);
    input.sample({ physicalDown: { 2: false }, direction: null, axes: { x: 0, y: 0 } });
    assert.deepEqual(events[1], { id: "1", action: "touchend" });
    bindings.resetBindings();

    // releaseAll clears held state (edge 6.3)
    events.length = 0;
    input.sample({ physicalDown: { 3: true }, direction: null, axes: { x: 0, y: 0 } });
    assert.ok(input.heldControls().includes("D"));
    input.releaseAll();
    assert.deepEqual(input.heldControls(), []);

    // capture mode swallows the press and calls back instead (edge 6.5)
    events.length = 0;
    let captured = null;
    input.beginCapture(idx => { captured = idx; });
    input.sample({ physicalDown: { 5: true }, direction: null, axes: { x: 0, y: 0 } });
    assert.equal(captured, 5);
    assert.deepEqual(events, [], "capture leaked an event");
    assert.equal(input.isCapturing(), false);
    globalThis.localStorage.clear();
});

/* --------------------------------------------- UX overhaul tests (PLAN 12.5) */

test("theme: effectiveTheme resolves auto/light/dark, invalid falls back to auto", () => {
    assert.equal(shell.effectiveTheme("auto", true), "dark");
    assert.equal(shell.effectiveTheme("auto", false), "light");
    assert.equal(shell.effectiveTheme("dark", false), "dark");
    assert.equal(shell.effectiveTheme("light", true), "light");
    assert.equal(shell.effectiveTheme("bogus", true), "dark");   // invalid -> auto
    assert.equal(shell.effectiveTheme(undefined, false), "light");
    assert.equal(shell.getThemeMode(), "auto");                  // default
    shell.setThemeMode("light");
    assert.equal(shell.getThemeMode(), "light");
    shell.setThemeMode("auto");
});

test("portrait variants exist for layouts 1/2/4, none for 9 (edge E4)", () => {
    assert.ok(layouts.LAYOUTS_PORTRAIT["1"], "layout 1 portrait missing");
    assert.ok(layouts.LAYOUTS_PORTRAIT["2"], "layout 2 portrait missing");
    assert.ok(layouts.LAYOUTS_PORTRAIT["4"], "layout 4 portrait missing");
    assert.equal(layouts.LAYOUTS_PORTRAIT["9"], undefined, "layout 9 must keep the soft hint");
    // portrait variants cover the same control ids as their landscape source
    for (const id of ["1", "2"]) {
        const landIds = layouts.LAYOUTS[id].filter(r => r.kind === "button").map(r => r.id).sort();
        const portIds = layouts.LAYOUTS_PORTRAIT[id].map(r => r.id).sort();
        assert.deepEqual(portIds, landIds, `portrait layout ${id} control mismatch`);
    }
    // layout 4 portrait keeps the joystick with the UART-safe id "stick"
    const stick = layouts.LAYOUTS_PORTRAIT["4"].find(r => r.kind === "joystick");
    assert.equal(stick.id, "stick");
});

test("ubitface: 25 dots, idle/pulse/state patterns, reduced-motion no-op pulse", () => {
    const created = [];
    const makeEl = (tag) => {
        const el = { tag, className: "", children: [], style: {}, classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, toggle(c, on) { on ? this._s.add(c) : this._s.delete(c); }, contains(c) { return this._s.has(c); } } };
        el.appendChild = (child) => { el.children.push(child); return child; };
        el.replaceWith = () => {};
        created.push(el);
        return el;
    };
    const docStub = { createElement: makeEl };
    // force reduced-motion path by patching matchMedia before module use:
    const origMM = globalThis.matchMedia;
    globalThis.matchMedia = () => ({ matches: true, addEventListener() {}, addListener() {} });
    const face = createUbitFace(docStub);
    globalThis.matchMedia = origMM;
    const dots = created.filter(e => e.className === "ubit-dot");
    assert.equal(dots.length, 25, "face must have 25 dots");
    assert.ok(created.some(e => String(e.className).includes("ubit-face")), "face root missing");
    // state patterns are 5x5 with expected dot counts
    assert.equal(STATE_PATTERN.disconnected.flat().filter(Boolean).length, 1);
    assert.equal(STATE_PATTERN.connected.flat().filter(Boolean).length, 4);
    // reduced motion: pulse() must not throw
    face.showState("connected");
    face.pulse(); // no-op under reduced motion
    assert.ok(true);
});

test("layout editor model: override round-trip, reset, corrupt storage, clamp", () => {
    globalThis.localStorage.clear();
    // no overrides -> rows unchanged
    const rows = [{ id: "A", x: 10, y: 20 }, { id: "B", x: 30, y: 40 }];
    assert.deepEqual(editor.applyCustom("1", rows, {}), rows);
    // override A
    editor.setElementOverride("1", "A", { x: -25, y: 35 });
    const applied = editor.applyCustom("1", rows, editor.loadCustom());
    assert.equal(applied[0].x, -25);
    assert.equal(applied[0].y, 35);
    assert.equal(applied[1].x, 30); // untouched
    // clear restores
    editor.clearLayout("1");
    assert.deepEqual(editor.applyCustom("1", rows, editor.loadCustom()), rows);
    // clamp keeps virtual coords in range (default bounds)
    assert.equal(editor.clampVirtual(100), 60);
    assert.equal(editor.clampVirtual(-100), -60);
    // corrupt storage handled by loadCustom
    globalThis.localStorage.setItem("layoutCustom", "{broken");
    assert.deepEqual(editor.loadCustom(), {});
    globalThis.localStorage.clear();
});

test("onboarding: steps defined, seen/done helpers persist", () => {
    assert.equal(shell.ONBOARD_STEPS.length, 3);
    globalThis.localStorage.clear();
    assert.equal(shell.onboardingSeen(), false);
    shell.markOnboardingDone();
    assert.equal(shell.onboardingSeen(), true);
    globalThis.localStorage.clear();
});

test("layout editor applyCustom: removes rows and appends added controls", () => {
    globalThis.localStorage.clear();
    const rows = [
        { kind: "button", id: "A", x: 10, y: 20, shape: "round", keyboardButton: "A" },
        { kind: "button", id: "B", x: 30, y: 40, shape: "round", keyboardButton: "B" },
    ];
    // removal: row with removed=true disappears
    editor.setElementOverride("1", "A", { removed: true });
    let applied = editor.applyCustom("1", rows, editor.loadCustom());
    assert.equal(applied.length, 1);
    assert.equal(applied[0].id, "B");
    // add: 'add:button:3:<ts>' override appends a new control
    editor.setElementOverride("1", "add:button:3:123", { add: "button", control: "3", x: 5, y: 5 });
    applied = editor.applyCustom("1", rows, editor.loadCustom());
    assert.equal(applied.length, 2);
    const added = applied.find(r => r.id === "3");
    assert.ok(added, "added control missing");
    assert.equal(added.kind, "button");
    assert.equal(added.keyboardButton, "3");
    // clear restores the pristine preset
    editor.clearLayout("1");
    assert.deepEqual(editor.applyCustom("1", rows, editor.loadCustom()), rows);
    globalThis.localStorage.clear();
});

test("service worker v3: everything network-first, offline fallback intact", () => {
    const sw = fs.readFileSync(path.join(DIST, "service-worker.js"), "utf8");
    // no cache-first short-circuit may remain: cache is only the FALLBACK
    assert.ok(!/caches\.match\(req\)\s*\.then\(function\s*\(cached\)\s*\{\s*if\s*\(cached\)\s*\{\s*return cached;\s*\}\s*return fetch/.test(sw),
        "cache-first asset path still present");
    assert.ok(sw.includes("fetch(req).then"), "network-first fetch missing");
    assert.ok(sw.includes("cache.put(req, copy)"), "runtime cache refresh missing");
    assert.ok(sw.includes("skipWaiting") && sw.includes("clients.claim"), "takeover missing");
    assert.ok(sw.includes("key !== CACHE_NAME"), "activate cleanup missing");
    const main = fs.readFileSync(path.join(ROOT, "src", "js", "main.js"), "utf8");
    assert.ok(main.includes("updateViaCache: 'none'"), "SW registration must bypass HTTP cache");
});

/* ------------------------------------- FIX.md fix-verification tests */

test("FIX 1+2: GATT queue is FIFO and dead writes are caught", () => {
    // source-level pins: uBit.js uses shift() (FIFO) not pop(), guards on
    // length, and wraps jobs in a caught promise; disconnect flushes.
    const ubit = fs.readFileSync(path.join(ROOT, "src", "js", "uBit.js"), "utf8");
    assert.ok(ubit.includes(".shift()"), "queue must be FIFO (shift), not pop()");
    assert.ok(ubit.includes(".length === 0"), "queue guard must use length");
    assert.ok(!ubit.includes(".pop()()"), "old LIFO invocation still present");
    assert.ok(ubit.includes(".catch("), "dead writes must be caught");
    assert.ok(ubit.includes("flushGattEventQueue"), "disconnect must flush the queue");
});

test("FIX 4 (2.4.9): touch sticks convert to MES_DPAD, UART stream removed", () => {
    const main = fs.readFileSync(path.join(ROOT, "src", "js", "main.js"), "utf8");
    // the user-directed contract change: sticks speak MES_DPAD over the
    // EventService, no UART service required anymore
    assert.ok(main.includes("touchStickSendSector"), "MES_DPAD stick conversion missing");
    assert.ok(main.includes("directionOf"), "stick must convert position via directionOf");
    assert.ok(!main.includes("gamepadJoysickState"), "old UART stick state must be gone");
    assert.ok(!/sendUart\(`x:/.test(main), "raw UART x: stream must be removed");
    assert.ok(!/sendUart\(`y:/.test(main), "raw UART y: stream must be removed");
    // binding-aware: the conversion resolves controls through the user's bindings
    assert.ok(main.includes("getDirectionControls"), "stick must honour direction bindings");
});

test("FIX 5/6: overrides are per-orientation and clamp uses live aspect bounds", () => {
    const gamepad = fs.readFileSync(path.join(ROOT, "src", "js", "gamepad.js"), "utf8");
    assert.ok(gamepad.includes('currentOrientationKey = variant + (portrait ? ":p" : "")'),
        "overrides must be keyed per orientation");
    const main = fs.readFileSync(path.join(ROOT, "src", "js", "main.js"), "utf8");
    assert.ok(main.includes("virtualBounds(canvas.width, canvas.height)"),
        "drag clamp must use live canvas bounds");
    // reset clears both orientation keys
    assert.ok((main.match(/clearLayout\(gamepad\.currentLayoutId \+ ":p"\)/) || []).length === 1,
        "reset must clear the portrait key too");
    // pure helper: aspect-derived bounds
    const wide = editor.virtualBounds(1920, 1080);
    const tall = editor.virtualBounds(1080, 1920);
    assert.ok(wide.max > 60, "landscape bounds should allow x beyond 60");
    assert.ok(tall.max < 60, "portrait x bounds must be tighter than 60");
    const fallback = editor.virtualBounds(0, 0);
    assert.equal(fallback.max, 60, "degenerate size falls back to legacy bounds");
});
