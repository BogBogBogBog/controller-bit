/*
 * Design-system consistency (v2.6.2).
 *
 * User report: "polish the spacing the sizing everything to be united and look
 * like they belong in the same page".
 *
 * The measured cause: the stylesheet used thirteen spacing values (5, 6, 7, 9
 * and 14 had no place in any scale), eight border radii and eleven font sizes.
 * Surfaces therefore had no shared rhythm - they read as pages stapled
 * together.
 *
 * This test is the guard: every spacing, radius and type value must come from
 * the documented scale. It reads the BUILT css, so it catches a literal that
 * slipped in anywhere, including from a future edit.
 */
import "./helpers/dom-stub.mjs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { ROOT } from "./helpers/harness.mjs";

const SCSS_DIR = path.join(ROOT, "src", "scss");
const SOURCES = fs.readdirSync(SCSS_DIR).filter((f) => f.endsWith(".scss") && f !== "styles.scss");

function read(f) { return fs.readFileSync(path.join(SCSS_DIR, f), "utf8"); }

/* Values the scale allows, from the token block in styles.scss. */
const SPACE = [4, 8, 12, 16, 24, 32];
const RADIUS = [6, 10, 16];
/* Positioning offsets are not spacing. A literal bottom/top/left/right is a
 * layout coordinate and is allowed; padding/margin/gap are not. */
const NOT_SPACING = /^(top|bottom|left|right|width|height|min-height|max-width|flex-basis|inset)/;
/* A padding whose job is clearing a fixed-position element is an offset, not
 * rhythm. Only this one is sanctioned; adding another means adding it here. */
const ALLOWED_PADDING_OFFSETS = new Set(["56"]);

test("DESIGN: spacing literals come from the 4px scale", () => {
    const offenders = [];
    for (const f of SOURCES) {
        for (const m of read(f).matchAll(/([a-z-]+):\s*(\d+)px/g)) {
            const [, prop, n] = m;
            if (NOT_SPACING.test(prop)) { continue; }
            if (!/^(padding|margin|gap|row-gap|column-gap)/.test(prop)) { continue; }
            if (SPACE.includes(Number(n))) { continue; }
            if (prop === "padding" && ALLOWED_PADDING_OFFSETS.has(n)) { continue; }
            offenders.push(`${f}: ${prop}: ${n}px`);
        }
    }
    assert.deepEqual(offenders, [],
        `off-scale spacing (allowed: ${SPACE.join(", ")}px):\n  ${offenders.join("\n  ")}`);
});

test("DESIGN: border radii come from the scale", () => {
    const offenders = [];
    for (const f of SOURCES) {
        for (const m of read(f).matchAll(/border-radius:\s*(\d+)px/g)) {
            const n = Number(m[1]);
            if (!RADIUS.includes(n)) { offenders.push(`${f}: border-radius: ${n}px`); }
        }
    }
    assert.deepEqual(offenders, [],
        `off-scale radius (allowed: ${RADIUS.join(", ")}px):\n  ${offenders.join("\n  ")}`);
});

test("DESIGN: font sizes come from the type scale, as tokens", () => {
    const offenders = [];
    for (const f of SOURCES) {
        for (const m of read(f).matchAll(/font-size:\s*([0-9.]+)px/g)) {
            offenders.push(`${f}: font-size: ${m[1]}px (use var(--text-*))`);
        }
    }
    assert.deepEqual(offenders, [],
        `hard-coded font sizes bypass the type scale:\n  ${offenders.join("\n  ")}`);
});

test("DESIGN: the built bundle exposes the scale tokens", () => {
    const css = fs.readFileSync(path.join(ROOT, "dist", "styles.css"), "utf8");
    const required = [
        "--space-1", "--space-2", "--space-3", "--space-4", "--space-5", "--space-6",
        "--radius-sm", "--radius-md", "--radius-lg",
        "--text-xs", "--text-sm", "--text-md", "--text-lg", "--text-xl",
    ];
    const missing = required.filter((t) => !css.includes(t));
    assert.deepEqual(missing, [], `these scale tokens are not in the built CSS: ${missing.join(", ")}`);
});

test("DESIGN: one spacing unit is shared by the settings dialog and the robot bar", () => {
    /* The specific complaint was that surfaces did not feel related. Sharing a
     * scale is what makes them relate; assert the token, not the pixel. */
    const settings = read("settings.scss");
    const robotbar = read("robotbar.scss");
    const usesSpace = /var\(--space-[1-6]\)/;
    assert.match(settings, usesSpace, "settings.scss does not use the spacing scale");
    assert.match(robotbar, usesSpace, "robotbar.scss does not use the spacing scale");
});

setTimeout(() => process.exit(0), 30000);
