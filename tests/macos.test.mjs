/*
 * macOS external-controller probe.
 *
 * User report: "connecting with external controller doesnt show input" on
 * macOS. The device matrix has Windows/Android/iOS profiles but NO macOS one,
 * so this exercises the pad shapes macOS actually reports.
 *
 * macOS specifics that differ from the other platforms this app was tested on:
 *  - Safari exposes navigator.getGamepads() as an array-LIKE GamepadList, not
 *    necessarily a real iterable
 *  - pads appear only after the first button press (lazy reporting)
 *  - ids carry "(STANDARD GAMEPAD Vendor: xxxx Product: xxxx)" or are bare
 *  - mapping may be "" on Safari, "standard" on Chrome
 */
import "./helpers/dom-stub.mjs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { installCanvasGeometry } from "./helpers/fake-canvas.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");

function stdButtons(pressedIdx = []) {
    return Array.from({ length: 17 }, (_, i) => ({
        pressed: pressedIdx.includes(i), value: pressedIdx.includes(i) ? 1 : 0,
    }));
}

/* Real macOS pad shapes. */
const MAC_PADS = {
    "macOS Chrome + Xbox (standard)": {
        id: "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)",
        mapping: "standard", axes: [0, 0, 0, 0],
    },
    "macOS Chrome + DualSense (standard)": {
        id: "DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)",
        mapping: "standard", axes: [0, 0, 0, 0],
    },
    "macOS Safari + DualSense (mapping empty)": {
        id: "DualSense Wireless Controller", mapping: "", axes: [0, 0, 0, 0],
    },
    "macOS Safari + Switch Pro (mapping empty)": {
        id: "Pro Controller", mapping: "", axes: [0, 0],
    },
    "macOS Safari + bare id (mapping empty)": {
        id: "Wireless Controller", mapping: "", axes: [0, 0],
    },
};

async function bootWith(padSpec, { iterable = true } = {}) {
    const html = fs.readFileSync(path.join(DIST, "index.html"), "utf8");
    const dom = new JSDOM(html, {
        url: "https://bogbogbogbog.github.io/controller-bit/",
        runScripts: "outside-only", pretendToBeVisual: true,
    });
    const { window } = dom;

    const pad = {
        index: 0, id: padSpec.id, connected: true, mapping: padSpec.mapping,
        axes: padSpec.axes.slice(),
        buttons: stdButtons([0]),
        vibrationActuator: null,
    };

    /* Safari hands back an array-LIKE GamepadList. Decide whether to model it
     * as a real iterable or as an index-only object. */
    const list = iterable ? [pad] : (() => {
        const o = { length: 1, 0: pad, item: (i) => (i === 0 ? pad : null) };
        return o;
    })();

    Object.defineProperty(window.navigator, "getGamepads", { value: () => list, configurable: true });
    Object.defineProperty(window.navigator, "bluetooth", { value: undefined, configurable: true });
    window.matchMedia = (q) => ({
        matches: /orientation: landscape/.test(q), media: q,
        addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
    });
    window.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 16);
    window.cancelAnimationFrame = (id) => clearTimeout(id);
    Object.defineProperty(window.navigator, "vibrate", { value: () => true, configurable: true });
    installCanvasGeometry(window, { width: 800, height: 400 });

    const errors = [];
    window.addEventListener("error", (e) => errors.push(String(e.message || e.error)));
    const origErr = window.console.error;
    window.console.error = (...a) => { errors.push(a.map(String).join(" ")); origErr.apply(window.console, a); };

    dom.window.eval(fs.readFileSync(path.join(DIST, "app.js"), "utf8"));
    await wait(400);
    return { window, pad, errors };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

for (const [name, spec] of Object.entries(MAC_PADS)) {
    test(`MACOS: ${name} - a held button lights the on-screen control`, async () => {
        const { window, errors } = await bootWith(spec);
        const gp = window.gamepad;
        assert.ok(gp, "app did not boot");

        /* button 0 is held from the start; the poll loop must show it */
        const a = gp.registeredElements.find((e) => e.id === "A");
        assert.ok(a, "no A control");

        process.stdout.write(`\n[MAC] ${name}\n  controls=${gp.registeredElements.length} A.isActive=${a.isActive}\n`);
        assert.equal(a.isActive, true,
            `${name}: pad button 0 held but the on-screen A never lit - controller input not reaching the gamepad`);

        const fatal = errors.filter((e) => /is not a function|Cannot read|undefined is not|not iterable/.test(e));
        assert.deepEqual(fatal, [], `${name}: pipeline threw: ${fatal[0] || ""}`);
    });
}

test("MACOS: array-like getGamepads (Safari GamepadList) does not kill the poll loop", async () => {
    const { window, errors } = await bootWith(
        { id: "DualSense Wireless Controller", mapping: "", axes: [0, 0, 0, 0] },
        { iterable: false },
    );
    const gp = window.gamepad;
    const a = gp.registeredElements.find((e) => e.id === "A");

    process.stdout.write(`\n[MAC-ARRAYLIKE] A.isActive=${a.isActive} errors=${JSON.stringify(errors.slice(0, 2))}\n`);
    assert.equal(a.isActive, true,
        "Safari's non-iterable GamepadList stopped the poll loop - controller input never appears");
    const fatal = errors.filter((e) => /not iterable|is not a function|Cannot read/.test(e));
    assert.deepEqual(fatal, [], `array-like GamepadList threw: ${fatal[0] || ""}`);
});

setTimeout(() => process.exit(0), 40000);
