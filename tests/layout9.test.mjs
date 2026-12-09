/*
 * Touch stick -> MES_DPAD tests (2.4.9, user: "convert to mes dpad first
 * before sending not send the uart").
 *
 * The old contract (raw UART x:/y: frames, layout 9 only) is REPLACED:
 * every touch joystick now converts its position to a direction sector and
 * sends MES_DPAD button down/up over the EventService - the same protocol
 * as the external controller. Works on any firmware that handles the
 * microbit-gamepad DPAD events; no UART service needed.
 *
 * Covered:
 *  - single mode, layout 9: drag right stick -> MES_DPAD bytes on the wire
 *  - release -> up events
 *  - layout 4's "stick" behaves identically
 *  - direction bindings are honoured (sector -> controls)
 *  - NO UART frames are sent anymore (the old contract is gone)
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

function makeUbit(written) {
    let connected = false;
    const listeners = {};
    const server = {
        getPrimaryService: async (uuid) => ({
            uuid,
            getCharacteristic: async (charUuid) => ({
                uuid: charUuid,
                writeValue: async (data) => {
                    const u16 = new Uint16Array(data.buffer || data);
                    written.push({ char: charUuid, bytes: Array.from(u16) });
                },
                startNotifications: async () => {},
                addEventListener: () => {},
            }),
        }),
    };
    const device = {
        id: "ubit-1",
        name: "BBC micro:bit [tactotac]",
        gatt: {
            get connected() { return connected; },
            async connect() { connected = true; return server; },
            disconnect() { connected = false; (listeners.g || []).forEach((cb) => cb({})); },
        },
        addEventListener(t, cb) { (listeners[t] ||= []).push(cb); },
    };
    return device;
}

function stdButtons() { return Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })); }

async function bootSingle(layout) {
    const dom = new JSDOM(HTML, { url: "https://x/", runScripts: "outside-only", pretendToBeVisual: true });
    const { window: w } = dom;
    const d = w.document;
    w.localStorage.setItem("multiRobotMode", "false");
    if (layout) { w.localStorage.setItem("gamepadLayout", layout); }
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
    /* touchstart path calls navigator.vibrate - stub it for jsdom */
    if (!w.navigator.vibrate) { Object.defineProperty(w.navigator, "vibrate", { value: () => true, configurable: true }); }
    /* bluetooth must exist BEFORE eval: the connect handler reads it */
    const written = [];
    const device = makeUbit(written);
    let resolveChooser;
    try {
        w.navigator.bluetooth = {
            requestDevice: () => new Promise((res) => { resolveChooser = res; }),
        };
    } catch (e) {
        Object.defineProperty(w.navigator, "bluetooth", {
            value: { requestDevice: () => new Promise((res) => { resolveChooser = res; }) },
            configurable: true,
        });
    }
    w.eval(APP);
    await new Promise((r) => setTimeout(r, 300));
    return {
        w, d, written,
        async connect() {
            d.getElementById("btn_connect").click();
            await new Promise((r) => setTimeout(r, 80));
            if (typeof resolveChooser !== "function") {
                throw new Error("requestDevice was not invoked by the Connect click");
            }
            resolveChooser(device);
            await new Promise((r) => setTimeout(r, 450));
            assert.ok(w.ubit.isConnected(), "ubit did not connect");
        },
    };
}

const dpadEvents = (written) =>
    written.filter((x) => x.char === CLIENT_EVENT).map((x) => x.bytes);

test("STICK: layout 9 touch stick sends MES_DPAD events (not UART)", async () => {
    const app = await bootSingle("9");
    await app.connect();
    const { w } = app;

    /* drag the right stick rightwards: normalised x=+80 -> sector "right"
     * DEFAULT_DIRECTION_MAP right = ["D"] -> DPAD D-down (1104, 7) */
    w.gamepad.handleTouchEventCallbacks({ id: "right", action: "touchmove", type: "GamepadJoystick", x: 80, y: 0 });
    await new Promise((r) => setTimeout(r, 120));
    w.gamepad.handleTouchEventCallbacks({ id: "right", action: "touchmove", type: "GamepadJoystick", x: 85, y: 0 });
    await new Promise((r) => setTimeout(r, 160));

    const ev = dpadEvents(app.written);
    assert.ok(ev.length >= 1, "no MES_DPAD events from touch stick");
    assert.ok(ev.some((b) => b[0] === 1104 && b[1] === 7), `expected D-down (1104,7), got ${JSON.stringify(ev)}`);
});

test("STICK: stick release sends the up events", async () => {
    const app = await bootSingle("9");
    await app.connect();
    const { w } = app;

    /* layout 9: LEFT stick is the y-axis (lockX). Payload is SCREEN
     * orientation, so y = +80 is the finger ABOVE centre = forward = A. */
    w.gamepad.handleTouchEventCallbacks({ id: "left", action: "touchmove", type: "GamepadJoystick", x: 0, y: 80 });
    await new Promise((r) => setTimeout(r, 60));
    w.gamepad.handleTouchEventCallbacks({ id: "left", action: "touchmove", type: "GamepadJoystick", x: 0, y: 85 });
    await new Promise((r) => setTimeout(r, 120));
    w.gamepad.handleTouchEventCallbacks({ id: "left", action: "touchend", type: "GamepadJoystick" });
    await new Promise((r) => setTimeout(r, 160));

    const ev = dpadEvents(app.written);
    assert.ok(ev.some((b) => b[1] === 1), "A-down (1104,1) missing on forward drag");
    assert.ok(ev.some((b) => b[1] === 2), "A-up (1104,2) missing on release");
});

test("STICK: layout 4 'stick' works the same way", async () => {
    const app = await bootSingle("4");
    await app.connect();
    const { w } = app;

    w.gamepad.handleTouchEventCallbacks({ id: "stick", action: "touchmove", type: "GamepadJoystick", x: -80, y: 0 }); // left -> C
    await new Promise((r) => setTimeout(r, 60));
    w.gamepad.handleTouchEventCallbacks({ id: "stick", action: "touchmove", type: "GamepadJoystick", x: -85, y: 0 });
    await new Promise((r) => setTimeout(r, 120));

    const ev = dpadEvents(app.written);
    assert.ok(ev.some((b) => b[0] === 1104 && b[1] === 5), `layout 4 stick did not send C-down (1104,5), got ${JSON.stringify(ev)}`);
});

test("STICK: no UART frames are sent anymore", async () => {
    const app = await bootSingle("9");
    await app.connect();
    const { w } = app;

    w.gamepad.handleTouchEventCallbacks({ id: "right", action: "touchmove", type: "GamepadJoystick", x: 80, y: 0 });
    await new Promise((r) => setTimeout(r, 200));

    /* the UART RX characteristic must never receive frames from sticks */
    const uartFrames = app.written.filter((x) => x.char.startsWith("6e400002"));
    assert.equal(uartFrames.length, 0, "UART frames still being sent");
});

test("STICK: axis direction is not inverted (forward=up, backward=down)", async () => {
    const app = await bootSingle("9");
    await app.connect();
    const { w } = app;

    /* DEFAULT_DIRECTION_MAP: up -> A (1104,1), down -> B (1104,3).
     * The joystick payload uses SCREEN orientation: y = +80 means the finger
     * is ABOVE the centre (forward). 2.4.9 shipped the inverted mapping, so
     * "backward was forward" - this test pins the correct direction. */
    w.gamepad.handleTouchEventCallbacks({ id: "left", action: "touchmove", type: "GamepadJoystick", x: 0, y: 80 });
    await new Promise((r) => setTimeout(r, 60));
    w.gamepad.handleTouchEventCallbacks({ id: "left", action: "touchmove", type: "GamepadJoystick", x: 0, y: 85 });
    await new Promise((r) => setTimeout(r, 140));

    const forwardEv = dpadEvents(app.written).map((b) => b[1]);
    assert.ok(forwardEv.includes(1), `pushing FORWARD must send A-down (1104,1), got ${JSON.stringify(forwardEv)}`);
    assert.ok(!forwardEv.includes(3), "pushing FORWARD must NOT send B-down (the inversion bug)");

    /* release, then push backward (finger below centre) -> B-down */
    w.gamepad.handleTouchEventCallbacks({ id: "left", action: "touchend", type: "GamepadJoystick" });
    await new Promise((r) => setTimeout(r, 80));
    const beforeBack = app.written.length;
    w.gamepad.handleTouchEventCallbacks({ id: "left", action: "touchmove", type: "GamepadJoystick", x: 0, y: -80 });
    await new Promise((r) => setTimeout(r, 60));
    w.gamepad.handleTouchEventCallbacks({ id: "left", action: "touchmove", type: "GamepadJoystick", x: 0, y: -85 });
    await new Promise((r) => setTimeout(r, 140));

    const backEv = dpadEvents(app.written.slice(beforeBack)).map((b) => b[1]);
    assert.ok(backEv.includes(3), `pushing BACKWARD must send B-down (1104,3), got ${JSON.stringify(backEv)}`);
});

setTimeout(() => process.exit(0), 25000);
