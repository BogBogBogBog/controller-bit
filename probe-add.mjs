/* Behavioural probe: does "+ Add robot" create a VISIBLE card without
 * opening the Bluetooth chooser? (user bug: "i clicked add robot but no new
 * card appear") */
import "./tests/helpers/dom-stub.mjs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import fs from "node:fs";
import { JSDOM } from "jsdom";

const html = fs.readFileSync("dist/index.html", "utf8");
const dom = new JSDOM(html, { url: "https://x/", runScripts: "outside-only", pretendToBeVisual: true });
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

let btCalls = 0;
Object.defineProperty(w.navigator, "bluetooth", {
    value: { requestDevice: async () => { btCalls++; throw new Error("cancelled"); } },
    configurable: true,
});

w.eval(fs.readFileSync("dist/app.js", "utf8"));
await new Promise((r) => setTimeout(r, 300));

const count = () => d.querySelectorAll(".robot-grid-cell").length;
const log = (s) => console.log(s);

log("cells at boot: " + count());
const btn = d.querySelector(".robot-add-btn");
log("add button present: " + !!btn);

btn.click();
await new Promise((r) => setTimeout(r, 250));
log("cells after 1st add: " + count());
log("requestDevice calls: " + btCalls + " (must be 0)");

btn.click();
await new Promise((r) => setTimeout(r, 250));
log("cells after 2nd add: " + count());

const cells = [...d.querySelectorAll(".robot-grid-cell")];
log("distinct slot ids: " + new Set(cells.map((c) => c.dataset.slotId)).size);
log("cards rendered: " + d.querySelectorAll(".robot-card-full").length);
const names = [...d.querySelectorAll(".robot-name")].map((n) => n.textContent);
log("card names: " + JSON.stringify(names));

const grid = d.getElementById("robot-grid");
log("grid hidden: " + grid.hidden);
log("grid children: " + grid.children.length);

process.exit(0);
