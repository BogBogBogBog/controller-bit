/*
 * Removing a robot leaves its controller assigned to the dead slot.
 *
 * Reproduced through the real UI: connect robot 1 (a pad auto-assigns to
 * slot-1), press "Remove robot", then "+ Add robot" to make a fresh slot.
 *
 * What the user sees: the new card's Controller dropdown says "-- none --" and
 * -- once opened -- lists the pad as "Controller 1 ... (on slot-1)". The robot
 * is connected and the pad is connected, but pressing a button does nothing,
 * because auto-assignment skipped the pad: `autoAssignPads()` only claims
 * pads whose `assignedSlot` is empty, and the pad still points at the slot
 * that was just deleted. The user has to re-pick the controller by hand on
 * every new robot added after removing one.
 *
 * Root cause: `removeSlot()` in robot-manager.js calls a `slot.onUnassign`
 * hook "so no pad drives a ghost robot" -- but nothing ever assigns that hook,
 * so the guard silently does nothing and the controller assignment survives
 * the slot it belonged to.
 *
 * This boots the real bundle with MULTIPLE fake devices, so the assertion
 * covers the actual wire and not just DOM text.
 */
import "./helpers/dom-stub.mjs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { installCanvasGeometry } from "./helpers/fake-canvas.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");
const CLIENT_EVENT = "e95d5404-251d-470a-a062-fa1922dfa9a8";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Fake micro:bit whose characteristic serialises writes like Chrome. */
let deviceSeq = 0;
function fakeDevice() {
    const written = [];
    let connected = false;
    let busy = false;
    const listeners = {};
    const charFor = (uuid) => ({
        uuid,
        async writeValue(data) {
            if (busy) { throw new Error("GATT operation already in progress"); }
            busy = true;
            try {
                await new Promise((r) => setTimeout(r, 3));
                if (uuid === CLIENT_EVENT) {
                    written.push(Array.from(new Uint16Array(data.buffer || data)));
                }
            } finally { busy = false; }
        },
        async startNotifications() {},
        addEventListener() {},
    });
    const server = {
        async getPrimaryService(uuid) { return { uuid, getCharacteristic: async (c) => charFor(c) }; },
    };
    const device = {
        id: `fake-microbit-${deviceSeq++}`,
        name: "BBC micro:bit",
        gatt: {
            get connected() { return connected; },
            async connect() { connected = true; return server; },
            disconnect() { connected = false; fire("gattserverdisconnected", {}); },
        },
        addEventListener(t, cb) { (listeners[t] ||= []).push(cb); },
    };
    function fire(t, ev) { (listeners[t] || []).forEach((cb) => cb(ev)); }
    return { device, written };
}

const pad = {
    index: 0, id: "Xbox Wireless Controller", connected: true, mapping: "standard",
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    axes: [0, 0, 0, 0], vibrationActuator: null,
};

/** Boot multi-robot mode with N fake micro:bits available to requestDevice. */
async function bootMulti() {
    const html = fs.readFileSync(path.join(DIST, "index.html"), "utf8");
    const dom = new JSDOM(html, {
        url: "https://bogbogbogbog.github.io/controller-bit/",
        runScripts: "outside-only", pretendToBeVisual: true,
    });
    const { window } = dom;
    const devices = [];
    window.localStorage.setItem("multiRobotMode", "true");
    Object.defineProperty(window.navigator, "getGamepads", { value: () => [pad], configurable: true });
    Object.defineProperty(window.navigator, "bluetooth", {
        value: {
            requestDevice: async () => { const d = fakeDevice(); devices.push(d); return d.device; },
            getDevices: async () => [],
        },
        configurable: true,
    });
    window.matchMedia = (q) => ({
        matches: false, media: q,
        addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
    });
    window.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 16);
    window.cancelAnimationFrame = (id) => clearTimeout(id);
    Object.defineProperty(window.navigator, "vibrate", { value: () => true, configurable: true });
    installCanvasGeometry(window, { width: 800, height: 400 });
    dom.window.eval(fs.readFileSync(path.join(DIST, "app.js"), "utf8"));
    await wait(400);
    return { window, document: window.document, devices };
}

const cards = (document) => [...document.querySelectorAll(".robot-card")];
const padSelect = (document, i = 0) => cards(document)[i].querySelector(".robot-pad-select");
const byCode = (written) => written.map((b) => b[1]);

test("MULTI: a new robot inherits the controller after the previous robot is removed", async () => {
    const { document, devices } = await bootMulti();

    /* robot 1: connect, and let the pad auto-assign to its slot */
    cards(document)[0].querySelector(".robot-connect-btn").click();
    await wait(600);
    assert.equal(padSelect(document).value, "0", "the pad should auto-assign to the first robot");

    /* prove the pad really drives it before we remove it */
    pad.buttons[0].pressed = true; pad.buttons[0].value = 1;
    await wait(300);
    pad.buttons[0].pressed = false; pad.buttons[0].value = 0;
    await wait(300);
    assert.deepEqual(byCode(devices[0].written), [1, 2], "robot 1 should receive one DOWN and one UP");

    /* remove robot 1, then add and connect a fresh robot */
    document.querySelector(".robot-remove-btn").click();
    await wait(400);
    assert.equal(cards(document).length, 0, "the removed robot's card should be gone");

    document.querySelector(".robot-add-btn").click();
    await wait(400);
    assert.equal(cards(document).length, 1, "the Add button should create one new card");

    cards(document)[0].querySelector(".robot-connect-btn").click();
    await wait(600);
    assert.equal(devices.length, 2, "the new card should connect a second device");

    /* THE ASSERTION: the new robot must be driveable without re-picking the
     * controller by hand. */
    assert.equal(padSelect(document).value, "0",
        "the surviving controller was not re-assigned to the new robot - "
        + "its option still reads: "
        + JSON.stringify([...padSelect(document).options].map((o) => o.textContent.trim())));

    const before = devices[1].written.length;
    pad.buttons[0].pressed = true; pad.buttons[0].value = 1;
    await wait(400);
    pad.buttons[0].pressed = false; pad.buttons[0].value = 0;
    await wait(400);

    assert.deepEqual(byCode(devices[1].written.slice(before)), [1, 2],
        "the new robot received no input: the controller is still bound to the deleted slot");
});

setTimeout(() => process.exit(0), 45000);