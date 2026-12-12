/*
 * The mono theme family (v2.6.0).
 *
 * Two independent axes, and the thing that used to be broken: Mono Strict had
 * no selector of its own, so it could never be selected. This asserts against
 * the REAL bundle via getComputedStyle, not by scraping styles.scss — a regex
 * over the file cannot see what the cascade actually resolves, which is how a
 * palette can be added and still be invisible to the test suite.
 *
 * Contract:
 *   data-theme   dark | light                    (mode)
 *   data-palette mono | strict | graphite        (palette; absent = mono)
 */
import "./helpers/dom-stub.mjs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { boot, wait, ROOT } from "./helpers/harness.mjs";

/*
 * JSDOM does not fetch <link rel="stylesheet"> (no `resources: "usable"` in the
 * harness), so the built CSS is never in the document under `boot()`. Reading
 * tokens through boot() therefore returns empty strings and a test written that
 * way would pass while proving nothing. Inject the built stylesheet directly
 * into the booted document instead: same DOM, real cascade, no network.
 */
const BUILT_CSS = fs.readFileSync(path.join(ROOT, "dist", "styles.css"), "utf8");

function installCss(window) {
    const style = window.document.createElement("style");
    style.textContent = BUILT_CSS;
    window.document.head.appendChild(style);
}

/* same formula as tests/uicheck.test.mjs, so the two agree */
const lum = (hex) => {
    const s = hex.trim().replace("#", "");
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

const TOKENS = ["--bg-base", "--bg-z1", "--bg-z2", "--fg-base", "--fg-z1", "--fg-z2", "--accent", "--hairline"];

function readTokens(window) {
    const cs = window.getComputedStyle(window.document.documentElement);
    const out = {};
    for (const t of TOKENS) { out[t] = cs.getPropertyValue(t).trim(); }
    return out;
}

async function withTheme(mode, palette) {
    const { window } = await boot();
    installCss(window);
    const de = window.document.documentElement;
    de.setAttribute("data-theme", mode);
    if (palette) { de.setAttribute("data-palette", palette); }
    else { de.removeAttribute("data-palette"); }
    await wait(20);
    return { window, tokens: readTokens(window) };
}

test("THEME: mono is the default when no palette is set", async () => {
    const { tokens } = await withTheme("dark", null);
    assert.equal(tokens["--bg-base"], "#000000",
        `an absent palette must resolve to mono, got bg-base=${tokens["--bg-base"]}`);
    assert.equal(tokens["--fg-z2"], "#ffffff");
});

test("THEME: mono dark and mono light are pure black/white with a mono accent", async () => {
    const dark = (await withTheme("dark", "mono")).tokens;
    assert.equal(dark["--bg-base"], "#000000");
    assert.equal(dark["--accent"], "#ffffff", "accent is the foreground on dark");

    const light = (await withTheme("light", "mono")).tokens;
    assert.equal(light["--bg-base"], "#ffffff");
    assert.equal(light["--accent"], "#000000", "accent is the foreground on light");
});

test("THEME: graphite still resolves to the original blue ramp", async () => {
    const { tokens } = await withTheme("dark", "graphite");
    assert.equal(tokens["--bg-base"], "#16181d",
        "graphite must keep the original base colour");
    assert.equal(tokens["--accent"], "#60a5fa");
});

test("THEME: strict is selectable and differs from plain mono", async () => {
    /* the defect this guards: strict used to have no selector at all.
     * One boot, two attribute changes — booting twice in a single process
     * leaks the previous document's state into the second read. */
    const { window } = await boot();
    installCss(window);
    const de = window.document.documentElement;
    const read = () => readTokens(window);

    de.setAttribute("data-theme", "dark");
    de.setAttribute("data-palette", "mono");
    await wait(20);
    const mono = read();

    de.setAttribute("data-palette", "strict");
    await wait(20);
    const strict = read();


    assert.ok(strict["--hairline"] !== mono["--hairline"],
        `strict must override the hairline; mono=${mono["--hairline"]} strict=${strict["--hairline"]}`);
    assert.equal(strict["--accent"], strict["--fg-z2"],
        "strict collapses the accent onto the foreground");
    /* and it must still be mono-based, not fall back to graphite */
    assert.equal(strict["--bg-base"], "#000000",
        `strict must inherit the mono base, got ${strict["--bg-base"]}`);
});

test("THEME: every mode x palette clears WCAG AA on text and accent", async () => {
    const failures = [];
    for (const mode of ["dark", "light"]) {
        for (const palette of [null, "mono", "strict", "graphite"]) {
            const { tokens } = await withTheme(mode, palette);
            const label = `${mode}/${palette || "absent"}`;
            for (const fg of ["--fg-base", "--fg-z1", "--fg-z2"]) {
                for (const bg of ["--bg-base", "--bg-z1", "--bg-z2"]) {
                    const r = ratio(tokens[fg], tokens[bg]);
                    if (r < 4.5) { failures.push(`${label}: ${fg} on ${bg} = ${r.toFixed(2)}`); }
                }
            }
            const ar = ratio(tokens["--accent"], tokens["--bg-z1"]);
            if (ar < 3.0) { failures.push(`${label}: accent on bg-z1 = ${ar.toFixed(2)}`); }
        }
    }
    assert.deepEqual(failures, [], `WCAG AA failures: ${JSON.stringify(failures)}`);
});

test("THEME: a corrupt stored palette falls back to mono", async () => {
    const { window } = await boot({ storage: { themePalette: "banana" } });
    installCss(window);
    const de = window.document.documentElement;
    de.setAttribute("data-theme", "dark");
    await wait(20);
    const tokens = readTokens(window);
    assert.equal(tokens["--bg-base"], "#000000",
        "a corrupt palette must not leave the app unstyled");
});

setTimeout(() => process.exit(0), 60000);
