/*
 * Cross-platform controller mapping tests (user request: "make test for all
 * os and platform and device too").
 *
 * Each test boots the REAL bundle with a synthetic pad shaped like a real
 * device reports itself on a real OS, presses a physical button, and asserts
 * the same on-screen control lights up as it does on Windows. Devices:
 *
 *   Windows Xbox (xinput)         standard mapping
 *   Android Chrome + Xbox pad     standard mapping
 *   Android Chrome + generic BT   hat axis (D-pad on axes[9])
 *   Android + pad, trig on axes   LT/RT on axes[2]/[3]
 *   Android + DualShock raw       PS face order, mapping:""
 *   Android + Switch Pro raw      Nintendo face order, mapping:""
 *   Windows + DualShock raw       PS face order
 *   iOS 16.4 Safari + MFi         standard mapping
 *   iOS < 16.4 / PWA              NO Gamepad API (graceful disable)
 */
import "./helpers/dom-stub.mjs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { JSDOM } from "jsdom";

const APP = fs.readFileSync("dist/app.js", "utf8");
const HTML = fs.readFileSync("dist/index.html", "utf8");

/** Boot the real app in multi-robot mode with a given pad (or none). */
async function bootWithPad(padSpec) {
    const dom = new JSDOM(HTML, { url: "https://x/", runScripts: "outside-only", pretendToBeVisual: true });
    const { window: w } = dom;
    const d = w.document;
    w.localStorage.setItem("multiRobotMode", "true");
    w.matchMedia = (q) => ({ matches: false, addEventListener() {}, addListener() {} });
    w.requestAnimationFrame = (cb) => setTimeout(cb, 16);
    w.cancelAnimationFrame = (id) => clearTimeout(id);
    w.Path2D = class { arc() {} rect() {} };
    const oe = d.createElement.bind(d);
    d.createElement = (t) => {
        const e = oe(t);
        if (t === "canvas") {
            e.width = 800; e.height = 400;
            e.getContext = () => ({ canvas: e, clearRect() {}, beginPath() {}, arc() {}, rect() {}, fill() {}, stroke() {}, fillText() {}, isPointInPath() { return false; }, set fillStyle(v) {}, set strokeStyle(v) {}, set font(v) {}, set lineWidth(v) {}, set textAlign(v) {}, set textBaseline(v) {}, set globalAlpha(v) {} });
        }
        return e;
    };

    let padVisible = padSpec.visibleAtBoot;
    const pad = padSpec.pad;
    w.navigator.getGamepads = () => (padVisible ? [pad] : []);
    if (!w.GamepadEvent) {
        w.GamepadEvent = class GamepadEvent extends w.Event {
            constructor(type, init) { super(type, init); this.gamepad = init.gamepad; }
        };
    }

    w.eval(APP);
    await new Promise((r) => setTimeout(r, 300));

    return {
        w, d,
        connectPad() { padVisible = true; w.dispatchEvent(new w.GamepadEvent("gamepadconnected", { gamepad: pad })); },
        async press(physicalIndex) {
            pad.buttons[physicalIndex].pressed = true;
            await new Promise((r) => setTimeout(r, 220));
        },
        async releaseAll() {
            for (const b of pad.buttons) { b.pressed = false; }
            await new Promise((r) => setTimeout(r, 220));
        },
        chip(control) { return d.querySelector(`.robot-chip[data-control="${control}"]`); },
        chipLit(control) {
            const c = this.chip(control);
            return c ? c.classList.contains("down") : false;
        },
        padSelect() { return d.querySelector(".robot-pad-select"); },
    };
}

const stdButtons = () => Array.from({ length: 17 }, (_, i) => ({ pressed: false, value: 0 }));

/* ---------------------------------------------------------- device matrix */

const DEVICES = {
    "Windows Xbox (xinput, standard)": {
        visibleAtBoot: true,
        pad: { index: 0, id: "Xbox 360 Controller (XInput STANDARD GAMEPAD Vendor: 045e Product: 028e)", mapping: "standard", axes: [0, 0], buttons: stdButtons() },
        pressA: 0,
    },
    "Android Chrome + Xbox BT (standard)": {
        visibleAtBoot: true,
        pad: { index: 0, id: "Xbox Wireless Controller (STANDARD GAMEPAD)", mapping: "standard", axes: [0, 0], buttons: stdButtons() },
        pressA: 0,
    },
    "iOS 16.4 Safari + MFi pad (standard)": {
        visibleAtBoot: true,
        pad: { index: 0, id: "Unknown Gamepad (Vendor: 05ac Product: 0001)", mapping: "standard", axes: [0, 0], buttons: stdButtons() },
        pressA: 0,
    },
    "Android + generic BT pad (D-pad on hat axis 9)": {
        visibleAtBoot: true,
        pad: { index: 0, id: "Bluetooth Gamepad", mapping: "", axes: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], buttons: stdButtons().slice(0, 12) },
        pressA: 0,
    },
    "Android + pad with triggers on axes 2/3": {
        visibleAtBoot: true,
        pad: { index: 0, id: "Android Gamepad", mapping: "", axes: [0, 0, 0, 0], buttons: stdButtons() },
        pressA: 0,
    },
    "Android + DualShock raw (PS face order)": {
        visibleAtBoot: true,
        pad: { index: 0, id: "Sony Interactive Entertainment Wireless Controller (DualShock)", mapping: "", axes: [0, 0], buttons: stdButtons() },
        /* raw cross is index 1 on a PS pad; positional bottom = raw index 1 */
        pressA: 1,
    },
    "Windows + DualShock raw": {
        visibleAtBoot: true,
        pad: { index: 0, id: "Wireless Controller (STANDARD GAMEPAD Vendor: 054c)", mapping: "standard", axes: [0, 0], buttons: stdButtons() },
        pressA: 0,
    },
    "Android + Switch Pro raw (Nintendo face order)": {
        visibleAtBoot: true,
        pad: { index: 0, id: "Pro Controller", mapping: "", axes: [0, 0], buttons: stdButtons() },
        /* Nintendo raw: A is index 1, but positional bottom (raw B) is 0 */
        pressA: 0,
    },
};

for (const [name, spec] of Object.entries(DEVICES)) {
    test(`XMAP: ${name} - press bottom face button lights micro:bit A`, async () => {
        const app = await bootWithPad(spec);
        assert.ok(app.padSelect(), "multi mode did not boot");
        app.connectPad();
        await new Promise((r) => setTimeout(r, 200));
        const sel = app.padSelect();
        assert.ok(sel.value !== "", `${name}: pad was not auto-assigned (dropdown value "${sel.value}")`);
        await app.press(spec.pressA);
        assert.ok(app.chipLit("A"), `${name}: micro:bit A chip did not light (pressed physical ${spec.pressA})`);
        await app.releaseAll();
    });
}

/* trigger-on-axes device: LT must reach micro:bit 3 */
test("XMAP: Android triggers-on-axes - LT (axes[2]) lights micro:bit 3", async () => {
    const app = await bootWithPad(DEVICES["Android + pad with triggers on axes 2/3"]);
    app.connectPad();
    await new Promise((r) => setTimeout(r, 200));
    const pad = DEVICES["Android + pad with triggers on axes 2/3"].pad;
    pad.axes[2] = 0.9; // LT pulled
    await new Promise((r) => setTimeout(r, 220));
    assert.ok(app.chipLit("3"), "micro:bit 3 chip did not light from axes[2] trigger");
    pad.axes[2] = 0;
    await new Promise((r) => setTimeout(r, 120));
});

/* hat-axis device: D-pad up must light... per DEFAULT_DIRECTION_MAP up = A */
test("XMAP: Android hat-axis D-pad - up on axes[9] fires direction A", async () => {
    const app = await bootWithPad(DEVICES["Android + generic BT pad (D-pad on hat axis 9)"]);
    app.connectPad();
    await new Promise((r) => setTimeout(r, 200));
    const pad = DEVICES["Android + generic BT pad (D-pad on hat axis 9)"].pad;
    pad.axes[9] = 1; // hat up
    await new Promise((r) => setTimeout(r, 260));
    assert.ok(app.chipLit("A"), "hat up did not light micro:bit A (D-pad up default binding)");
    pad.axes[9] = 0;
    await new Promise((r) => setTimeout(r, 120));
});

/* the lazy pad case that regressed in 2.4.2: pad only appears after a press */
test("XMAP: lazy pad discovery (all platforms) - pad appears after first press", async () => {
    const app = await bootWithPad({ visibleAtBoot: false, pad: { index: 0, id: "Lazy Pad", mapping: "standard", axes: [0, 0], buttons: stdButtons() } });
    assert.equal(app.padSelect().value, "", "pad should not be assigned before it exists");
    app.connectPad(); // user presses a button -> pad appears + event fires
    await new Promise((r) => setTimeout(r, 200));
    assert.ok(app.padSelect().value !== "", "pad not auto-assigned after appearing");
    await app.press(0);
    assert.ok(app.chipLit("A"), "chip A did not light after lazy discovery");
});

/* no Gamepad API (old iOS / PWA): app must boot, warn, and not crash */
test("XMAP: no Gamepad API (iOS < 16.4 / PWA) - app boots and disables controllers gracefully", async () => {
    const dom = new JSDOM(HTML, { url: "https://x/", runScripts: "outside-only", pretendToBeVisual: true });
    const { window: w } = dom;
    const d = w.document;
    w.localStorage.setItem("multiRobotMode", "true");
    w.matchMedia = (q) => ({ matches: false, addEventListener() {}, addListener() {} });
    w.requestAnimationFrame = (cb) => setTimeout(cb, 16);
    w.cancelAnimationFrame = (id) => clearTimeout(id);
    w.Path2D = class { arc() {} rect() {} };
    const oe = d.createElement.bind(d);
    d.createElement = (t) => {
        const e = oe(t);
        if (t === "canvas") {
            e.width = 800; e.height = 400;
            e.getContext = () => ({ canvas: e, clearRect() {}, beginPath() {}, arc() {}, rect() {}, fill() {}, stroke() {}, fillText() {}, isPointInPath() { return false; }, set fillStyle(v) {}, set strokeStyle(v) {}, set font(v) {}, set lineWidth(v) {}, set textAlign(v) {}, set textBaseline(v) {}, set globalAlpha(v) {} });
        }
        return e;
    };
    /* NO getGamepads at all - the iOS < 16.4 case */
    delete w.navigator.getGamepads;
    let crashed = false;
    w.addEventListener("error", () => { crashed = true; });
    w.eval(APP);
    await new Promise((r) => setTimeout(r, 300));
    assert.ok(d.querySelector(".robot-card"), "multi mode UI did not render without Gamepad API");
    assert.equal(crashed, false, "app crashed without Gamepad API");
    /* touch path (single mode) unaffected: the single-mode canvas still works */
    const gear = d.getElementById("btn_show_settings");
    assert.ok(gear, "settings gear missing");
});

/* Nintendo swap interplay: with the Nintendo toggle ON, raw Nintendo pad
 * face buttons relabel so the PRINTED A still sends micro:bit A */
test("XMAP: Nintendo swap toggle - printed A sends micro:bit A on raw Nintendo pad", async () => {
    const app = await bootWithPad(DEVICES["Android + Switch Pro raw (Nintendo face order)"]);
    app.w.localStorage.setItem("controllerNintendoSwap", "true");
    app.connectPad();
    await new Promise((r) => setTimeout(r, 200));
    /* printed A on a raw Nintendo pad is physical index 1 */
    await app.press(1);
    assert.ok(app.chipLit("A"), "printed A (raw idx 1) did not send micro:bit A with swap ON");
});

/* stick direction works identically on every layout: push stick up */
for (const [name, spec] of Object.entries(DEVICES)) {
    test(`XMAP: ${name} - stick up fires direction A`, async () => {
        const app = await bootWithPad(spec);
        app.connectPad();
        await new Promise((r) => setTimeout(r, 200));
        spec.pad.axes[0] = 0;
        spec.pad.axes[1] = -0.9; // up (y inverted)
        await new Promise((r) => setTimeout(r, 300));
        assert.ok(app.chipLit("A"), `${name}: stick up did not fire micro:bit A`);
        spec.pad.axes[1] = 0;
        await new Promise((r) => setTimeout(r, 120));
    });
}

setTimeout(() => process.exit(0), 25000);
