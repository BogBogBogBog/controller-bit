/*
 * ITERATION 5-6: high-fidelity end-to-end BLE test through the REAL UI.
 *
 * Simulates Chrome's actual Web Bluetooth behaviour:
 *  - requestDevice resolves only on user gesture
 *  - gatt.connect() resolves, THEN connected=true
 *  - service discovery takes time (async delays)
 *  - writeValue records bytes
 *
 * Flow under test (exactly what a user does):
 *  boot -> toggle multi mode -> tap card Connect -> pick device in chooser
 *  -> wait for services -> press controller buttons -> bytes hit the wire.
 *
 * Also: TWO robots connected simultaneously must each receive ONLY their
 * own controller's bytes (the original repo's single global queue allowed
 * cross-talk; our per-connection queues must not).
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
const CLIENT_EVENT = "e95d5404-251d-470a-a062-fa1922dfa9a8";

const EVENT_SERVICE = "e95d93af-251d-470a-a062-fa1922dfa9a8";

function makeChromeAccurateDevice(name, written) {
    let connected = false;
    const listeners = {};
    const charFor = async (charUuid) => ({
        uuid: charUuid,
        /* Chrome: writeValue resolves after the write completes */
        writeValue: async (data) => {
            await new Promise((r) => setTimeout(r, 4)); // BLE write latency
            written.push({ device: name, char: charUuid, bytes: Array.from(new Uint16Array(data.buffer || data)) });
        },
        startNotifications: async () => {},
        addEventListener: () => {},
    });
    const server = {
        /* Chrome: service discovery takes tens of ms */
        getPrimaryService: async (uuid) => {
            await new Promise((r) => setTimeout(r, 15));
            return { uuid, getCharacteristic: async (c) => { await new Promise((r) => setTimeout(r, 5)); return charFor(c); } };
        },
    };
    const device = {
        id: `device-${name}`,
        name,
        gatt: {
            get connected() { return connected; },
            async connect() { await new Promise((r) => setTimeout(r, 10)); connected = true; return server; },
            disconnect() { connected = false; (listeners.gattserverdisconnected || []).forEach((cb) => cb({})); },
        },
        addEventListener(type, cb) { (listeners[type] ||= []).push(cb); },
    };
    return device;
}

function stdButtons() { return Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })); }

async function bootMulti() {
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
    return { w, d };
}

test("E2E: card Connect -> chooser -> press controller -> bytes on the wire", async () => {
    const { w, d } = await bootMulti();
    const written = [];
    const devices = [makeChromeAccurateDevice("BBC micro:bit [tupitup]", written)];
    let chooserResolve = null;
    w.navigator.bluetooth = {
        /* Chrome chooser: resolves when the user picks a device */
        requestDevice: async () => new Promise((res) => { chooserResolve = res; }),
        getDevices: async () => devices,
    };
    const fakePad = { index: 0, id: "Test Pad", mapping: "standard", connected: true, axes: [0, 0], buttons: stdButtons() };
    w.navigator.getGamepads = () => [fakePad];

    w.eval(APP);
    await new Promise((r) => setTimeout(r, 300));

    /* user taps the card's Connect button */
    const connBtn = d.querySelector(".robot-connect-btn");
    assert.ok(connBtn, "no Connect button on the card");
    connBtn.click();
    await new Promise((r) => setTimeout(r, 50));

    /* user picks the robot in the Chrome chooser */
    assert.ok(chooserResolve, "requestDevice was not called by Connect");
    chooserResolve(devices[0]);
    await new Promise((r) => setTimeout(r, 400)); // connect + discovery

    /* pad press: button 0 -> micro:bit A down (1104,1) */
    fakePad.buttons[0].pressed = true;
    await new Promise((r) => setTimeout(r, 300));

    const ev = written.filter((x) => x.char === CLIENT_EVENT);
    assert.ok(ev.length >= 1,
        `NO BYTES ON THE WIRE (got ${written.length} total writes) - pump still broken`);
    assert.deepEqual(ev[0].bytes, [1104, 1], `wrong bytes: ${JSON.stringify(ev[0])}`);

    /* release */
    fakePad.buttons[0].pressed = false;
    await new Promise((r) => setTimeout(r, 300));
    const ev2 = written.filter((x) => x.char === CLIENT_EVENT);
    assert.ok(ev2.some((x) => x.bytes[1] === 2), "A-up event never sent");
});

test("E2E: two robots, two controllers - no cross-talk, both drain", async () => {
    const { w, d } = await bootMulti();
    const written1 = [];
    const written2 = [];
    const dev1 = makeChromeAccurateDevice("BBC micro:bit [robot1]", written1);
    const dev2 = makeChromeAccurateDevice("BBC micro:bit [robot2]", written2);
    let resolveCount = 0;
    w.navigator.bluetooth = {
        requestDevice: async () => {
            resolveCount++;
            return resolveCount === 1 ? dev1 : dev2;
        },
        getDevices: async () => [],
    };
    const pad1 = { index: 0, id: "Pad 1", mapping: "standard", connected: true, axes: [0, 0], buttons: stdButtons() };
    const pad2 = { index: 1, id: "Pad 2", mapping: "standard", connected: true, axes: [0, 0], buttons: stdButtons() };
    w.navigator.getGamepads = () => [pad1, pad2];

    w.eval(APP);
    await new Promise((r) => setTimeout(r, 300));

    /* add a second robot, then connect both cards */
    d.querySelector(".robot-add-btn").click();
    await new Promise((r) => setTimeout(r, 100));
    const connBtns = [...d.querySelectorAll(".robot-connect-btn")];
    assert.equal(connBtns.length, 2, `expected 2 connect buttons, got ${connBtns.length}`);
    connBtns[0].click(); await new Promise((r) => setTimeout(r, 30));
    connBtns[1].click(); await new Promise((r) => setTimeout(r, 450));

    /* pad 1 presses A; pad 2 presses B */
    pad1.buttons[0].pressed = true;
    pad2.buttons[1].pressed = true;
    await new Promise((r) => setTimeout(r, 350));

    const ev1 = written1.filter((x) => x.char === CLIENT_EVENT).map((x) => x.bytes);
    const ev2 = written2.filter((x) => x.char === CLIENT_EVENT).map((x) => x.bytes);
    assert.ok(ev1.some((b) => b[1] === 1), "robot1 never got its controller's A-down");
    assert.ok(ev2.some((b) => b[1] === 3), "robot2 never got its controller's B-down");
    /* no cross-talk: robot1 must never receive B-down from pad2 */
    assert.ok(!ev1.some((b) => b[1] === 3), "CROSS-TALK: robot1 received pad2's B event");
    assert.ok(!ev2.some((b) => b[1] === 1), "CROSS-TALK: robot2 received pad1's A event");
});

setTimeout(() => process.exit(0), 25000);
