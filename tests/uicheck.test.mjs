/*
 * UI integrity checks against the built app.
 *
 * These catch the class of defect that actually shipped in this project:
 * a JS line querying an element id that does not exist (silent null crash),
 * a default-type button inside the settings <form> (reloads the page),
 * duplicate ids, and hidden-but-still-clickable overlays.
 */
import "./helpers/dom-stub.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "src");

const html = fs.readFileSync(path.join(SRC, "index.html"), "utf8");
const jsFiles = fs.readdirSync(path.join(SRC, "js")).filter((f) => f.endsWith(".js"));
const jsSource = jsFiles.map((f) => fs.readFileSync(path.join(SRC, "js", f), "utf8")).join("\n");

test("UI: every element id the JS queries exists in index.html (or is created at runtime)", () => {
    const dom = new JSDOM(html);
    const { document } = dom.window;
    const present = new Set([...document.querySelectorAll("[id]")].map((e) => e.id));

    /* ids that the JS creates itself before querying them */
    const RUNTIME_CREATED = new Set([
        /* none currently - add here with a comment if a real one appears */
    ]);

    /* getElementById("x") and querySelector("#x") */
    const wanted = new Set();
    for (const m of jsSource.matchAll(/getElementById\(\s*["']([^"']+)["']\s*\)/g)) { wanted.add(m[1]); }
    for (const m of jsSource.matchAll(/querySelector\(\s*["']#([A-Za-z0-9_-]+)["']\s*\)/g)) { wanted.add(m[1]); }

    const missing = [...wanted].filter((id) => !present.has(id) && !RUNTIME_CREATED.has(id)).sort();
    assert.deepEqual(missing, [],
        `JS queries element id(s) that do not exist in src/index.html - these become null and throw on use: ${JSON.stringify(missing)}`);
});

test("UI: no duplicate id attributes in index.html", () => {
    const dom = new JSDOM(html);
    const seen = new Map();
    for (const el of dom.window.document.querySelectorAll("[id]")) {
        seen.set(el.id, (seen.get(el.id) || 0) + 1);
    }
    const dupes = [...seen].filter(([, n]) => n > 1).map(([id]) => id);
    assert.deepEqual(dupes, [], `duplicate id(s) break getElementById: ${JSON.stringify(dupes)}`);
});

test("UI: no default-type button inside the settings form (would submit and reload)", () => {
    const dom = new JSDOM(html);
    const { document } = dom.window;
    const form = document.querySelector(".settings-dialog form");
    assert.ok(form, "settings form missing");

    const bad = [];
    for (const btn of form.querySelectorAll("button")) {
        const type = (btn.getAttribute("type") || "").toLowerCase();
        if (type !== "button") { bad.push(btn.id || btn.className || btn.textContent.trim().slice(0, 25)); }
    }
    assert.deepEqual(bad, [],
        `button(s) inside the settings <form> without type="button" submit the form and reload the page: ${JSON.stringify(bad)}`);
});

test("UI: dialogs and overlays are display-hidden, not opacity-hidden (no ghost overlay)", () => {
    const css = fs.readFileSync(path.join(SRC, "scss", "settings.scss"), "utf8")
        + fs.readFileSync(path.join(SRC, "scss", "main.scss"), "utf8")
        + fs.readFileSync(path.join(SRC, "scss", "onboarding.scss"), "utf8");

    /* the settings dialog must be display:none by default and .shown display:flex
     * - an opacity-only hide leaves it capturing pointer events (the reported
     * "ghost overlay" that made settings unusable). `.shown` is nested in the
     * SCSS, so match the selector without anchoring on the block start. */
    assert.match(css, /\.settings-dialog\s*\{[^}]*display:\s*none/,
        "settings dialog is not display:none by default - it will intercept clicks when closed");
    assert.match(css, /&\.shown\s*\{[^}]*display:\s*flex|\.settings-dialog\.shown\s*\{[^}]*display:\s*flex/,
        "settings dialog .shown does not set display:flex");
});

test("UI: the settings dialog is above the gamepad canvas (z-index)", () => {
    const css = fs.readFileSync(path.join(SRC, "scss", "settings.scss"), "utf8")
        + fs.readFileSync(path.join(SRC, "scss", "main.scss"), "utf8");
    const m = css.match(/\.settings-dialog\s*\{[^}]*z-index:\s*(\d+)/);
    assert.ok(m, "settings dialog declares no z-index - the canvas (later in DOM) wins and covers it");
    assert.ok(Number(m[1]) >= 10, `settings dialog z-index ${m[1]} is too low to sit above the canvas`);
});

test("UI: header tap targets are at least 44px", () => {
    const css = fs.readFileSync(path.join(SRC, "scss", "settings.scss"), "utf8")
        + fs.readFileSync(path.join(SRC, "scss", "main.scss"), "utf8");
    /* the settings gear and the close button are the two controls a phone
     * user must hit to open/close settings at all. Both must declare a
     * >= 44px box; relying on the icon size gives ~24px. */
    for (const sel of ["\\.settings-button", "\\.close-settings"]) {
        const re = new RegExp(sel + "\\s*\\{[^}]*?(?:min-)?width:\\s*(\\d+)px");
        const m = css.match(re);
        assert.ok(m, `${sel} has no explicit width - tap target size is unpredictable`);
        assert.ok(Number(m[1]) >= 44, `${sel} is ${m[1]}px wide, below the 44px minimum tap target`);
    }
});

test("UI: reduced-motion is respected", () => {
    const css = ["main.scss", "settings.scss", "robotbar.scss", "onboarding.scss", "gamepad.scss"]
        .map((f) => fs.readFileSync(path.join(SRC, "scss", f), "utf8")).join("\n");
    assert.match(css, /prefers-reduced-motion/,
        "no prefers-reduced-motion rule - users who disable animation still get transitions");
});

test("UI: theme tokens meet WCAG AA in both light and dark", () => {
    /* reads the real tokens out of styles.scss, so a palette change is caught
     * here instead of by a user who cannot read the screen */
    const scss = fs.readFileSync(path.join(SRC, "scss", "styles.scss"), "utf8");
    const block = (sel) => {
        const i = scss.indexOf(sel);
        assert.ok(i >= 0, `theme block ${sel} not found`);
        const open = scss.indexOf("{", i), close = scss.indexOf("}", open);
        const body = scss.slice(open, close);
        const tokens = {};
        for (const m of body.matchAll(/(--[a-z0-9-]+):\s*(#[0-9a-fA-F]{3,8})/g)) { tokens[m[1]] = m[2]; }
        return tokens;
    };
    const lum = (hex) => {
        const s = hex.replace("#", "");
        const [r, g, b] = [0, 2, 4].map((i) => {
            const c = parseInt(s.slice(i, i + 2), 16) / 255;
            return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a, b) => {
        const l1 = lum(a), l2 = lum(b);
        const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
        return (hi + 0.05) / (lo + 0.05);
    };

    const dark = block('[data-theme="dark"][data-palette="graphite"]');
    const light = block('[data-theme="light"][data-palette="graphite"]');
    const monoDark = block('[data-theme="dark"]:not([data-palette="graphite"])');
    const monoLight = block('[data-theme="light"]:not([data-palette="graphite"])');
    const fails = [];
    for (const [name, t] of [
        ["dark/graphite", dark], ["light/graphite", light],
        ["dark/mono", monoDark], ["light/mono", monoLight],
    ]) {
        for (const fg of ["--fg-z2", "--fg-z1", "--fg-base"]) {
            for (const bg of ["--bg-base", "--bg-z1", "--bg-z2"]) {
                if (!t[fg] || !t[bg]) { continue; }
                const r = ratio(t[fg], t[bg]);
                if (r < 4.5) { fails.push(`${name}: ${fg} on ${bg} = ${r.toFixed(2)}:1`); }
            }
        }
        if (t["--accent"] && t["--bg-z1"]) {
            const r = ratio(t["--accent"], t["--bg-z1"]);
            if (r < 3.0) { fails.push(`${name}: accent on bg-z1 = ${r.toFixed(2)}:1`); }
        }
    }
    assert.deepEqual(fails, [], `WCAG AA failures: ${JSON.stringify(fails)}`);
});

setTimeout(() => process.exit(0), 15000);
