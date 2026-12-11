/*
 * Shared harness for the real-loop tests.
 *
 * Every one of these tests needs the same four things to be meaningful:
 *   1. jsdom booting the REAL built bundle (dist/app.js), not a module stub
 *   2. a fake Web Bluetooth device whose characteristic serialises writes
 *      exactly like Chrome (a second overlapping writeValue is rejected) -
 *      without this the tests cannot see the dropped-event class of bug
 *   3. a mutable W3C-standard pad the poll loop reads each animation frame
 *   4. honest canvas hit-testing (see fake-canvas.mjs) - a ctx that always
 *      misses makes every touch assertion vacuously true
 *
 * They were copy-pasted per file before; one copy hid a bug from the others.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { installCanvasGeometry } from "./fake-canvas.mjs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const DIST = path.join(ROOT, "dist");
export const CLIENT_EVENT = "e95d5404-251d-470a-a062-fa1922dfa9a8";

/** MES_DPAD code -> short label, for readable failure messages. */
export const CODE_NAME = {
    1: "A↓", 2: "A↑", 3: "B↓", 4: "B↑", 5: "C↓", 6: "C↑",
    7: "D↓", 8: "D↑", 9: "1↓", 10: "1↑", 11: "2↓", 12: "2↑",
    13: "3↓", 14: "3↑", 15: "4↓", 16: "4↑",
};

export const names = (written) => written.map((b) => CODE_NAME[b[1]] || `?${b[1]}`);
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Fake micro:bit. writeValue rejects if another write is still in flight,
 * which is the Chrome behaviour that made UP events disappear.
 */
export function fakeDevice({ writeMs = 5 } = {}) {
    const written = [];
    let connected = false;
    let busy = false;
    let rejects = 0;
    const listeners = {};

    const charFor = (uuid) => ({
        uuid,
        async writeValue(data) {
            if (busy) { rejects++; throw new Error("GATT operation already in progress"); }
            busy = true;
            try {
                await new Promise((r) => setTimeout(r, writeMs));
                if (uuid === CLIENT_EVENT) {
                    written.push(Array.from(new Uint16Array(data.buffer || data)));
                }
            } finally {
                busy = false;
            }
        },
        async startNotifications() {},
        addEventListener() {},
    });

    const server = {
        async getPrimaryService(uuid) { return { uuid, getCharacteristic: async (c) => charFor(c) }; },
    };

    const device = {
        id: "fake-microbit",
        name: "BBC micro:bit [zigza]",
        gatt: {
            get connected() { return connected; },
            async connect() { connected = true; return server; },
            disconnect() { connected = false; fire("gattserverdisconnected", {}); },
        },
        addEventListener(t, cb) { (listeners[t] ||= []).push(cb); },
    };
    function fire(t, ev) { (listeners[t] || []).forEach((cb) => cb(ev)); }

    return { device, written, rejects: () => rejects };
}

/** A mutable W3C-standard pad. Tests poke `buttons` / `axes` between frames. */
export function makePad(id = "Xbox Wireless Controller") {
    return {
        index: 0, id, connected: true, mapping: "standard",
        buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
        axes: [0, 0, 0, 0],
        vibrationActuator: null,
    };
}

/**
 * Boot dist/app.js in jsdom with the given pads and a fake micro:bit.
 *
 * `storage` seeds localStorage BEFORE the bundle runs, which is the only way
 * to test what a user arrives with: a value written by an older version, hand
 * edited in DevTools, or left behind by a different tab.
 *
 * @returns {Promise<{window, document, ble, pads, errors}>}
 */
export async function boot({ pads = [], writeMs = 5, width = 800, height = 400, storage = {} } = {}) {
    const html = fs.readFileSync(path.join(DIST, "index.html"), "utf8");
    const dom = new JSDOM(html, {
        url: "https://bogbogbogbog.github.io/controller-bit/",
        runScripts: "outside-only",
        pretendToBeVisual: true,
    });
    const { window } = dom;
    const { document } = window;

    Object.defineProperty(window.navigator, "getGamepads", {
        value: () => pads, configurable: true,
    });

    const ble = fakeDevice({ writeMs });
    Object.defineProperty(window.navigator, "bluetooth", {
        value: { requestDevice: async () => ble.device, getDevices: async () => [ble.device] },
        configurable: true,
    });

    window.matchMedia = (q) => ({
        matches: /orientation: landscape/.test(q),
        media: q, addEventListener() {}, removeEventListener() {},
        addListener() {}, removeListener() {},
    });
    window.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 16);
    window.cancelAnimationFrame = (id) => clearTimeout(id);
    Object.defineProperty(window.navigator, "vibrate", { value: () => true, configurable: true });

    installCanvasGeometry(window, { width, height });

    const errors = [];
    window.addEventListener("error", (e) => errors.push(String(e.message || e.error)));
    const origErr = window.console.error;
    window.console.error = (...a) => { errors.push(a.map(String).join(" ")); origErr.apply(window.console, a); };

    for (const [k, v] of Object.entries(storage)) { window.localStorage.setItem(k, v); }

    dom.window.eval(fs.readFileSync(path.join(DIST, "app.js"), "utf8"));
    await wait(250);

    return { window, document, ble, pads, errors };
}

/** Fatal (pipeline-killing) errors only - console noise is filtered out. */
export function fatalErrors(errors) {
    return errors.filter((e) => /is not a function|Cannot read|undefined is not/.test(e));
}
