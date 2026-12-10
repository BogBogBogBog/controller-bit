/*
 * Reproduce: external controller, steer forward -> forward-right -> right
 * -> back to forward, and afterwards FORWARD STOPS WORKING until you wiggle
 * or press again.
 *
 * Drives the real bundle with a fake pad at ~60fps and records every
 * MES_DPAD byte that would reach the robot, so we can see the actual
 * down/up sequence instead of guessing.
 */
import "./tests/helpers/dom-stub.mjs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import fs from "node:fs";
import { JSDOM } from "jsdom";

const APP = fs.readFileSync("dist/app.js", "utf8");
const HTML = fs.readFileSync("dist/index.html", "utf8");
const CLIENT_EVENT = "e95d5404-251d-470a-a062-fa1922dfa9a8";

const NAME_BY_CODE = { 1: "A down", 2: "A UP", 3: "B down", 4: "B UP", 7: "D down", 8: "D UP" };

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
                    const bytes = Array.from(u16);
                    if (charUuid === CLIENT_EVENT) {
                        written.push(bytes);
                    }
                },
                startNotifications: async () => {},
                addEventListener: () => {},
            }),
        }),
    };
    return {
        id: "u1", name: "BBC micro:bit [x]",
        gatt: {
            get connected() { return connected; },
            async connect() { connected = true; return server; },
            disconnect() { connected = false; (listeners.g || []).forEach((cb) => cb({})); },
        },
        addEventListener(t, cb) { (listeners[t] ||= []).push(cb); },
    };
}

const pad = {
    index: 0, id: "Xbox Wireless Controller", mapping: "standard",
    connected: true, axes: [0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
};

async function boot() {
    const dom = new JSDOM(HTML, { url: "https://x/", runScripts: "outside-only", pretendToBeVisual: true });
    const { window: w } = dom;
    const d = w.document;
    w.localStorage.setItem("multiRobotMode", "false");
    w.matchMedia = (q) => ({ matches: false, addEventListener() {}, addListener() {} });
    w.requestAnimationFrame = (cb) => setTimeout(cb, 16);
    w.cancelAnimationFrame = (id) => clearTimeout(id);
    w.Path2D = class { arc() {} rect() {} };
    if (!w.navigator.vibrate) Object.defineProperty(w.navigator, "vibrate", { value: () => true, configurable: true });
    const oe = d.createElement.bind(d);
    d.createElement = (t) => {
        const e = oe(t);
        if (t === "canvas") {
            e.width = 800; e.height = 400;
            e.getContext = () => ({ canvas: e, clearRect() {}, beginPath() {}, arc() {}, rect() {}, fill() {}, stroke() {}, fillText() {}, isPointInPath() { return false; }, set fillStyle(v) {}, set strokeStyle(v) {}, set font(v) {}, set lineWidth(v) {}, set textAlign(v) {}, set textBaseline(v) {}, set globalAlpha(v) {} });
        }
        return e;
    };
    const written = [];
    const device = makeUbit(written);
    let resolveChooser;
    try {
        w.navigator.bluetooth = { requestDevice: () => new Promise((res) => { resolveChooser = res; }) };
    } catch (e) {
        Object.defineProperty(w.navigator, "bluetooth", { value: { requestDevice: () => new Promise((res) => { resolveChooser = res; }) }, configurable: true });
    }
    w.navigator.getGamepads = () => (pad.connected ? [pad] : []);
    w.eval(APP);
    await new Promise((r) => setTimeout(r, 300));
    d.getElementById("btn_connect").click();
    await new Promise((r) => setTimeout(r, 60));
    resolveChooser(device);
    await new Promise((r) => setTimeout(r, 400));
    return { w, written };
}

/** Hold the stick somewhere for N animation frames. */
async function hold(ms) { await new Promise((r) => setTimeout(r, ms)); }

async function setAxes(w, x, y, ms) {
    pad.axes[0] = x;
    pad.axes[1] = y;
    await hold(ms);
}

const label = (b) => `${NAME_BY_CODE[b[1]] || b[1]}`;

const { w, written } = await boot();
console.log("connected:", w.ubit.isConnected());

/* Forward is up: gamepad axes y = -1 is UP. */
console.log("\n--- steer: forward -> forward-right -> right -> forward ---");
await setAxes(w, 0, -1, 200);        // forward (up)
await setAxes(w, 0.7, -0.7, 200);    // forward-right (upright)
await setAxes(w, 1, 0, 200);         // right
const midMark = written.length;
await setAxes(w, 0, -1, 300);        // BACK to forward  <-- reported broken

const events = written.map(label);
console.log("all events:", JSON.stringify(events));
console.log("events after returning to forward:", JSON.stringify(written.slice(midMark).map(label)));

const lastA = events.lastIndexOf("A down");
const lastAUp = events.lastIndexOf("A UP");
console.log("\nlast 'A down' index:", lastA, "| last 'A UP' index:", lastAUp);
console.log("A currently held?", lastA > lastAUp);

process.exit(0);
