/* REAL-USER FLOW TEST (no mocks of app code; only browser APIs stubbed):
 * 1. boot with NO pad visible (browsers report pads lazily, after first press)
 * 2. user presses a button -> pad appears + gamepadconnected fires
 * 3. assert the controller is found and presses light the chips.
 * This is the exact flow the user describes as broken in 2.4.2. */
import "./tests/helpers/dom-stub.mjs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import fs from "node:fs";
import { JSDOM } from "jsdom";

const dom = new JSDOM(fs.readFileSync("dist/index.html", "utf8"), {
    url: "https://x/", runScripts: "outside-only", pretendToBeVisual: true,
});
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

/* START: pad NOT visible - real browsers only list a pad after its first press */
let padVisible = false;
const fakePad = {
    index: 0, id: "Real Pad", connected: true, axes: [0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
};
w.navigator.getGamepads = () => (padVisible ? [fakePad] : []);
/* GamepadEvent for the connect dispatch */
if (!w.GamepadEvent) {
    w.GamepadEvent = class GamepadEvent extends w.Event {
        constructor(type, init) { super(type, init); this.gamepad = init.gamepad; }
    };
}

const log = (s) => console.log(s);
w.eval(fs.readFileSync("dist/app.js", "utf8"));
await new Promise((r) => setTimeout(r, 300));

log("STEP 1 (boot, pad lazy/hidden):");
log("  dropdown value: " + JSON.stringify(d.querySelector(".robot-pad-select")?.value));
log("  dropdown options: " + d.querySelectorAll(".robot-pad-select option").length);

/* USER PRESSES A BUTTON -> pad becomes visible + gamepadconnected */
fakePad.buttons[0].pressed = true;
padVisible = true;
w.dispatchEvent(new w.GamepadEvent("gamepadconnected", { gamepad: fakePad }));
await new Promise((r) => setTimeout(r, 300));

log("STEP 2 (pad appears after press):");
log("  dropdown value: " + JSON.stringify(d.querySelector(".robot-pad-select")?.value));
const opts = [...d.querySelectorAll(".robot-pad-select option")].map((o) => o.textContent);
log("  dropdown options: " + opts.length + " -> " + JSON.stringify(opts));
const chipA = d.querySelector('.robot-chip[data-control="A"]');
log("  chip A lit: " + (chipA ? chipA.classList.contains("down") : "n/a"));
log("  pressed line: " + (d.querySelector(".robot-pressed")?.textContent || "NONE"));

/* release the button, press B */
fakePad.buttons[0].pressed = false;
fakePad.buttons[1].pressed = true;
await new Promise((r) => setTimeout(r, 200));
const chipB = d.querySelector('.robot-chip[data-control="B"]');
log("STEP 3 (button B pressed):");
log("  chip B lit: " + (chipB ? chipB.classList.contains("down") : "n/a"));

process.exit(0);
