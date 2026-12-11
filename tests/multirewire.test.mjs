/*
 * Multi-robot: a re-render must not drop a held control.
 *
 * renderAll() runs on EVERY controller change and on every slot change. It
 * calls wireSlotInput(slot) unconditionally, which REPLACES
 * slot.externalInput with a fresh mapper. The replaced mapper's held-control
 * state vanishes with it, so a button held across a re-render never gets its
 * UP and the robot keeps driving.
 *
 * This drives the real UI: click the card's Connect button, hold a pad
 * button, force the same re-render the app performs on any controller change,
 * then release and check the bytes.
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
const CLIENT_EVENT = "e95d5404-251d-470a-a062-fa1922dfa9a8";
const NAME = { 1: "A↓", 2: "A↑", 3: "B↓", 4: "B↑", 5: "C↓", 6: "C↑", 7: "D↓", 8: "D↑" };

function fakeDevice() {
    const written = [];
    let connected = false;
    const listeners = {};
    const charFor = (uuid) => ({
        uuid,
        async writeValue(data) {
            await new Promise((r) => setTimeout(r, 3));
            if (uuid === CLIENT_EVENT) { written.push(Array.from(new Uint16Array(data.buffer || data))); }
        },
        async startNotifications() {}, addEventListener() {},
    });
    const server = { async getPrimaryService(uuid) { return { uuid, getCharacteristic: async (c) => charFor(c) }; } };
    const device = {
        id: "mb1", name: "BBC micro:bit [robot1]",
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

async function bootMulti() {
    const html = fs.readFileSync(path.join(DIST, "index.html"), "utf8");
    const dom = new JSDOM(html, {
        url: "https://bogbogbogbog.github.io/controller-bit/",
        runScripts: "outside-only", pretendToBeVisual: true,
    });
    const { window, } = dom;
    const { document } = window;
    window.localStorage.setItem("multiRobotMode", "true");
    Object.defineProperty(window.navigator, "getGamepads", { value: () => [pad], configurable: true });
    const ble = fakeDevice();
    Object.defineProperty(window.navigator, "bluetooth", {
        value: { requestDevice: async () => ble.device, getDevices: async () => [ble.device] }, configurable: true,
    });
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
    dom.window.eval(fs.readFileSync(path.join(DIST, "app.js"), "utf8"));
    await wait(400);
    return { window, document, ble, errors };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const names = (w) => w.map((b) => NAME[b[1]] || `?${b[1]}`);

test("MULTI: a held pad button still gets its UP after the card grid re-renders", async () => {
    const { document, window, ble } = await bootMulti();

    /* the first card exists; connect it through the real button */
    const connBtn = document.querySelector(".robot-card .robot-connect-btn");
    assert.ok(connBtn, "no robot card / connect button rendered in multi mode");
    connBtn.click();
    await wait(400);

    /* hold pad button 0 (bound to control A) */
    pad.buttons[0].pressed = true;
    pad.buttons[0].value = 1;
    await wait(300);

    const afterPress = names(ble.written);
    assert.ok(afterPress.includes("A↓"),
        `the held button never reached the robot: ${JSON.stringify(afterPress)}`);

    /* Force the re-render the app performs on ANY controller change. */
    window.dispatchEvent(new window.Event("gamepadconnected"));
    await wait(200);

    /* release the button AFTER the re-render */
    pad.buttons[0].pressed = false;
    pad.buttons[0].value = 0;
    await wait(400);

    const wire = names(ble.written);
    process.stdout.write(`\n[MULTI] wire=${JSON.stringify(wire)}\n`);

    assert.ok(wire.includes("A↑"),
        `the UP never reached the robot - control A is stuck ON; wire=${JSON.stringify(wire)}`);
});

setTimeout(() => process.exit(0), 45000);
