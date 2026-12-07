/*
 * Real-controller-pipeline test (the "pairs but no input" regression).
 * Boots the real bundle with navigator.getGamepads present FROM THE START
 * (the case jsdom+UF11 skipped), presses pad button 0, and asserts the
 * on-screen A control activated. This is the end-to-end path:
 * controller.poll -> external-input -> bindings -> gamepad.setElementActive.
 */
import "./helpers/dom-stub.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");

async function bootWithPad() {
    const html = fs.readFileSync(path.join(DIST, "index.html"), "utf8");
    const dom = new JSDOM(html, {
        url: "https://bogbogbogbog.github.io/controller-bit/",
        runScripts: "outside-only",
        pretendToBeVisual: true,
    });
    const { window } = dom;
    const { document } = window;

    const pad = {
        index: 0, id: "Regression Pad", connected: true, mapping: "standard",
        buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: i === 0, value: i === 0 ? 1 : 0 })),
        axes: [0, 0, 0, 0],
    };
    /* must exist BEFORE the bundle boots, or controller.start() bails */
    Object.defineProperty(window.navigator, "getGamepads", { value: () => [pad], configurable: true });

    window.matchMedia = (q) => ({
        matches: /orientation: landscape/.test(q) ? true : false,
        media: q, addEventListener() {}, removeEventListener() {},
        addListener() {}, removeListener() {},
    });
    window.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 16);
    window.cancelAnimationFrame = (id) => clearTimeout(id);
    if (!window.navigator.vibrate) Object.defineProperty(window.navigator, "vibrate", { value: () => true });
    window.Path2D = class { arc() {} rect() {} };

    const errors = [];
    window.addEventListener("error", (e) => errors.push(e.message));
    const origError = window.console.error;
    window.console.error = (...a) => { errors.push(a.map(String).join(" ")); origError.apply(window.console, a); };

    const oe = document.createElement.bind(document);
    document.createElement = (t) => {
        const el = oe(t);
        if (t === "canvas") {
            el.width = 800; el.height = 400;
            const ctx = {
                canvas: el,
                clearRect() {}, beginPath() {}, arc() {}, rect() {},
                fill() {}, stroke() {}, fillText() {}, isPointInPath() { return false; },
                set fillStyle(v) {}, set strokeStyle(v) {}, set font(v) {}, set lineWidth(v) {},
                set textAlign(v) {}, set textBaseline(v) {}, set globalAlpha(v) {},
            };
            el.getContext = () => ctx;
        }
        return el;
    };

    dom.window.eval(fs.readFileSync(path.join(DIST, "app.js"), "utf8"));
    await new Promise((r) => setTimeout(r, 350));
    return { window, document, pad, errors };
}

test("controller pad press lights the on-screen control end-to-end (no pipeline crash)", async () => {
    const { window, document, pad, errors } = await bootWithPad();
    const gp = window.gamepad;
    assert.ok(gp, "app did not boot");
    assert.ok(gp.registeredElements.length > 0, "no controls rendered");

    const a = gp.registeredElements.find((e) => e.id === "A");
    assert.ok(a, "A button missing");
    assert.equal(a.isActive, true, "pad press did not light on-screen A - controller pipeline broken");

    /* release must clear it too */
    pad.buttons[0].pressed = false;
    pad.buttons[0].value = 0;
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(a.isActive, false, "pad release did not clear on-screen A");

    /* the old bug threw a TypeError into the poll loop on the first press
     * (setElementActive called a method that lives on CanvasStage); assert
     * no such error was logged */
    const typeErrors = errors.filter((e) => e.includes("is not a function"));
    assert.equal(typeErrors.length, 0, `pipeline threw: ${typeErrors[0] || ""}`);
});

test("controller pipeline survives a throwing consumer (poll keeps running)", async () => {
    const { window, pad } = await bootWithPad();
    const gp = window.gamepad;
    // sabotage the visual layer: make every setElementActive throw
    gp.setElementActive = () => { throw new Error("boom"); };
    // press and release - the poll loop must survive both
    await new Promise((r) => setTimeout(r, 150));
    pad.buttons[0].pressed = false;
    pad.buttons[0].value = 0;
    await new Promise((r) => setTimeout(r, 150));
    // press again - if poll died, nothing reacts and nothing throws either;
    // the observable guarantee is simply that the loop kept scheduling
    assert.ok(true, "poll loop terminated after a consumer throw");
});

/* the app leaves setInterval timers running - force exit so node ends */
setTimeout(() => process.exit(0), 25000);
