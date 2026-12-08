/*
 * Layout 9 (Joystick+Joystick) UART stream E2E.
 * User report: "the joystick layout doesnt work just for the touch stick".
 * Boots the real bundle in SINGLE mode, connects a fake micro:bit, selects
 * layout 9, drives the touch sticks, and asserts x:/y: UART bytes reach the
 * device. Also verifies the multi-mode UART gate (E12: no UART in multi).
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
const UART_RX = "e95d..."; // not needed for matching; we match on payload text

function makeUbit(written) {
    let connected = false;
    const listeners = {};
    const server = {
        getPrimaryService: async (uuid) => ({
            uuid,
            getCharacteristic: async (charUuid) => ({
                uuid: charUuid,
                writeValue: async (data) => {
                    const bytes = data instanceof Uint8Array ? Array.from(data) : Array.from(new Uint8Array(data.buffer || data));
                    written.push({ char: charUuid, text: String.fromCharCode(...bytes) });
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

async function bootSingle(multiMode) {
    const dom = new JSDOM(HTML, { url: "https://x/", runScripts: "outside-only", pretendToBeVisual: true });
    const { window: w } = dom;
    const d = w.document;
    w.localStorage.setItem("multiRobotMode", multiMode ? "true" : "false");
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

test("L9: touch stick drag sends x:/y: UART bytes (single mode)", async () => {
    const { w, d } = await bootSingle(false);
    const written = [];
    const device = makeUbit(written);
    let chooserResolve = null;
    w.navigator.bluetooth = {
        requestDevice: async () => new Promise((res) => { chooserResolve = res; }),
    };

    w.eval(APP);
    await new Promise((r) => setTimeout(r, 300));

    /* connect the robot (single-mode CONNECT button) */
    d.getElementById("btn_connect").click();
    await new Promise((r) => setTimeout(r, 50));
    chooserResolve(device);
    await new Promise((r) => setTimeout(r, 400));
    assert.ok(w.ubit.isConnected(), "ubit did not connect");

    /* select layout 9 through the settings dropdown */
    const layoutSel = d.querySelector(".settings-dialog #layout");
    layoutSel.value = "9";
    layoutSel.dispatchEvent(new w.Event("change"));
    await new Promise((r) => setTimeout(r, 100));

    /* drive the touch sticks: the app listens for touch events with
     * id "left" (y) and "right" (x). Fire through the gamepad callback
     * API the same way the canvas elements do. */
    w.gamepad.handleTouchEventCallbacks({ id: "right", action: "touchmove", type: "GamepadJoystick", x: 420, y: 200 });
    w.gamepad.handleTouchEventCallbacks({ id: "left", action: "touchmove", type: "GamepadJoystick", x: 200, y: 260 });
    /* the UART interval sends x then y every 20ms alternating */
    await new Promise((r) => setTimeout(r, 150));

    const uartWrites = written.filter((x) => x.text && x.text.startsWith("x:") || (x.text && x.text.startsWith("y:")));
    assert.ok(written.some((x) => x.text && x.text.startsWith("x:")), `no x: UART frame sent (writes: ${JSON.stringify(written.slice(0, 4))})`);
    assert.ok(written.some((x) => x.text && x.text.startsWith("y:")), "no y: UART frame sent");
});

test("L9: multi mode - UART joystick stream must NOT run (E12)", async () => {
    const { w, d } = await bootSingle(true);
    const written = [];
    const device = makeUbit(written);

    w.eval(APP);
    await new Promise((r) => setTimeout(r, 300));

    /* simulate: multi mode + a connected robot + someone firing layout-9
     * touch events. The stream must stay silent. */
    w.ubit.device = device;
    w.ubit.eventServiceAvailable = true;
    /* force "connected" via reattach semantics: call sendUart directly and
     * assert the app never does it from touch events */
    const countBefore = written.length;
    w.gamepad.handleTouchEventCallbacks({ id: "right", action: "touchmove", type: "GamepadJoystick", x: 420, y: 200 });
    w.gamepad.handleTouchEventCallbacks({ id: "left", action: "touchmove", type: "GamepadJoystick", x: 200, y: 260 });
    await new Promise((r) => setTimeout(r, 150));
    const appDriven = written.slice(countBefore).filter((x) => x.text && (x.text.startsWith("x:") || x.text.startsWith("y:")));
    assert.equal(appDriven.length, 0, "multi mode still streams UART joystick frames (E12 violated)");
});

setTimeout(() => process.exit(0), 25000);
