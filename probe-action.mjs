/* Probe: pad present from boot + press -> does the chip light?
 * Reproduces "the controller does connect but it doesn't show any action". */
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

/* FAKE PAD present before boot, like a real user's controller */
const fakePad = {
    index: 0, id: "Test Pad", connected: true, axes: [0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
};
w.navigator.getGamepads = () => [fakePad];

const errors = [];
const oce = w.console.error;
w.console.error = (...a) => { errors.push(a.map(String).join(" ").slice(0, 150)); oce.apply(w.console, a); };

w.eval(fs.readFileSync("dist/app.js", "utf8"));
await new Promise((r) => setTimeout(r, 400));

const log = (s) => console.log(s);
const padSel = d.querySelector(".robot-pad-select");
log("1. pad dropdown value at boot: " + JSON.stringify(padSel ? padSel.value : "NO SELECTOR"));
log("   controller line: " + (d.querySelector(".robot-controller-line")?.textContent || "NONE"));

/* press button 0 (A) */
fakePad.buttons[0].pressed = true;
await new Promise((r) => setTimeout(r, 300));

const chipA = d.querySelector('.robot-chip[data-control="A"]');
log("2. chip A exists: " + !!chipA);
log("   chip A lit (.down): " + (chipA ? chipA.classList.contains("down") : "n/a"));
log("   pressed line: " + (d.querySelector(".robot-pressed")?.textContent || "NONE"));
log("3. console errors: " + errors.length);
errors.slice(0, 3).forEach((e) => log("   ! " + e));

process.exit(0);
