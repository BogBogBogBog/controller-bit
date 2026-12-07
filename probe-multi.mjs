/*
 * Deep multi-mode bug hunt (fixed boot order): pre-set multiRobotMode BEFORE
 * eval, so initMultiRobot runs at boot as it would for a user with the
 * toggle already on.
 */
import "./tests/helpers/dom-stub.mjs";import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import { JSDOM } from "jsdom";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(ROOT, "dist", "index.html"), "utf8")
    .replace('<body class="disconnected-help">', '<body class="disconnected-help multi-robot">');
const dom = new JSDOM(html, { url: "https://x/", runScripts: "outside-only", pretendToBeVisual: true });
const { window: w } = dom;
const { document: d } = w;

/* multiRobotMode must be ON before the app boots */
w.localStorage.setItem("multiRobotMode", "true");

w.matchMedia = (q) => ({ matches: /landscape/.test(q) ? true : false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
w.requestAnimationFrame = (cb) => setTimeout(cb, 16);
w.cancelAnimationFrame = (id) => clearTimeout(id);
w.Path2D = class { arc() {} rect() {} };
if (!w.navigator.vibrate) Object.defineProperty(w.navigator, "vibrate", { value: () => true });

const oe = d.createElement.bind(d);
d.createElement = (t) => {
    const el = oe(t);
    if (t === "canvas") {
        el.width = 800; el.height = 400;
        const ctx = { canvas: el, clearRect() {}, beginPath() {}, arc() {}, rect() {}, fill() {}, stroke() {}, fillText() {}, isPointInPath() { return false; }, set fillStyle(v) {}, set strokeStyle(v) {}, set font(v) {}, set lineWidth(v) {}, set textAlign(v) {}, set textBaseline(v) {}, set globalAlpha(v) {} };
        el.getContext = () => ctx;
    }
    return el;
};

const errs = [];
w.addEventListener("error", (e) => errs.push("uncaught: " + e.message));
const oce = w.console.error;
w.console.error = (...a) => { const s = a.map(String).join(" "); if (!s.includes("bluetooth enabled browser")) errs.push(s.slice(0, 180)); oce.apply(w.console, a); };

w.eval(fs.readFileSync(path.join(ROOT, "dist", "app.js"), "utf8"));
await new Promise((r) => setTimeout(r, 350));

const out = (s) => console.log(s);
out("=== MULTI-MODE DEEP BUG HUNT (boot with mode ON) ===");

out("1. gear in DOM: " + !!d.getElementById("btn_show_settings"));
const cards = d.querySelectorAll(".robot-card:not(.robot-add-card)");
out("2. initial cards: " + cards.length);

const addBtn = d.querySelector(".robot-add-btn");
out("3. add button: " + !!addBtn);
if (addBtn) {
    addBtn.click();
    await new Promise((r) => setTimeout(r, 120));
    out("   cards after add: " + d.querySelectorAll(".robot-card:not(.robot-add-card)").length);
}

out("4. profile selects: " + d.querySelectorAll(".robot-profile-select").length);
out("   delete buttons: " + d.querySelectorAll(".robot-profile-delete").length);
out("   remove buttons: " + d.querySelectorAll(".robot-remove-btn").length);

const profSel = d.querySelector(".robot-profile-select");
if (profSel) {
    out("5. profiles in first select: " + profSel.options.length + " [" + [...profSel.options].map((o) => o.value).join(", ") + "]");
    /* delete a non-last profile: add a second profile via storage first */
    const saved = JSON.parse(w.localStorage.getItem("controllerProfiles") || "{}");
    saved["TempTest"] = saved["Default"] || { buttons: {}, directions: {} };
    w.localStorage.setItem("controllerProfiles", JSON.stringify(saved));
    // re-render by toggling a profile select
    profSel.dispatchEvent(new w.Event("change"));
    await new Promise((r) => setTimeout(r, 60));
    const delBtn = d.querySelector(".robot-profile-delete");
    const selNow = d.querySelector(".robot-profile-select");
    // select TempTest then delete it
    selNow.value = "TempTest";
    delBtn.click();
    await new Promise((r) => setTimeout(r, 80));
    const after = JSON.parse(w.localStorage.getItem("controllerProfiles") || "{}");
    out("   TempTest deleted: " + !after["TempTest"]);
    const lastRemaining = Object.keys(after).length;
    out("   profiles remaining: " + lastRemaining);
    // try deleting the last one
    const selLast = d.querySelector(".robot-profile-select");
    const lastOnly = Object.keys(JSON.parse(w.localStorage.getItem("controllerProfiles")))[0];
    selLast.value = lastOnly;
    const delLast = d.querySelector(".robot-profile-delete");
    delLast.click();
    await new Promise((r) => setTimeout(r, 80));
    out("   last profile protected: " + !!w.localStorage.getItem("controllerProfiles").match(new RegExp(lastOnly)));
}

// settings dialog over multi mode
d.getElementById("btn_show_settings").click();
await new Promise((r) => setTimeout(r, 50));
const dlg = d.querySelector(".settings-dialog");
out("6. settings opens in multi mode: " + dlg.classList.contains("shown"));
const toggle = d.querySelector("#enable-multi-robot");
out("   toggle checked: " + (toggle ? toggle.checked : "n/a"));
if (toggle && toggle.checked) {
    toggle.checked = false;
    toggle.dispatchEvent(new w.Event("change"));
    await new Promise((r) => setTimeout(r, 80));
    out("   toggle OFF: bar hidden = " + d.getElementById("robot-bar").hidden);
    toggle.checked = true;
    toggle.dispatchEvent(new w.Event("change"));
    await new Promise((r) => setTimeout(r, 80));
    out("   toggle ON again: cards = " + d.querySelectorAll(".robot-card:not(.robot-add-card)").length);
}
d.getElementById("btn_hide_settings").click();

const rmBtn = d.querySelector(".robot-remove-btn");
const cardsBefore = d.querySelectorAll(".robot-card:not(.robot-add-card)").length;
if (rmBtn) { rmBtn.click(); await new Promise((r) => setTimeout(r, 80)); }
out("7. cards after remove: " + d.querySelectorAll(".robot-card:not(.robot-add-card)").length + " (was " + cardsBefore + ")");

out("8. grid canvases: " + d.querySelectorAll(".robot-grid canvas").length);
out("9. real errors: " + errs.length);
errs.slice(0, 6).forEach((e) => out("   ! " + e));

out("=== HUNT COMPLETE ===");
process.exit(0);
