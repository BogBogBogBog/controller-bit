/*
 * Dead code stays dead (v2.7.0).
 *
 * The 5x5 dot-matrix face was removed from the status line in v2.6.0 and from
 * the robot cards in v2.6.2. By v2.7.0 it had zero consumers, so the module,
 * its CSS and its unit test are gone.
 *
 * This guards the two ways dead code comes back: the file reappearing, or a
 * new module importing it. It also pins the onboarding copy, which had drifted
 * two releases behind the app - it still described an app with no themes, no
 * aliases and no multi-robot.
 */
import "./helpers/dom-stub.mjs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { ROOT, boot } from "./helpers/harness.mjs";
import { ONBOARD_STEPS } from "../src/js/shell.js";

const SRC = path.join(ROOT, "src");

test("CLEANUP: ubitface.js is gone and nothing references it", () => {
    assert.equal(fs.existsSync(path.join(SRC, "js", "ubitface.js")), false,
        "src/js/ubitface.js is back - it was deleted as dead code in v2.7.0");

    const offenders = [];
    for (const f of fs.readdirSync(path.join(SRC, "js"))) {
        if (!f.endsWith(".js")) { continue; }
        const src = fs.readFileSync(path.join(SRC, "js", f), "utf8");
        if (/ubitface|createUbitFace|IDLE_PATTERN|STATE_PATTERN/.test(src)) { offenders.push(f); }
    }
    assert.deepEqual(offenders, [], `still reference the deleted face module: ${offenders.join(", ")}`);
});

test("CLEANUP: no face CSS is left in the stylesheet", () => {
    const css = fs.readFileSync(path.join(SRC, "scss", "main.scss"), "utf8");
    assert.equal(/\.ubit-face|\.ubit-dot|face-breathe/.test(css), false,
        "main.scss still carries the removed face styles");
});

test("CLEANUP: onboarding copy mentions what the app actually does now", () => {
    /* The copy had not been touched since before themes and aliases shipped.
     * These assertions are about accuracy, not wording: each claim must
     * correspond to a real feature. */
    const all = ONBOARD_STEPS.map((s) => `${s.title} ${s.body}`).join(" ").toLowerCase();

    assert.ok(all.includes("keyboard"),
        "onboarding should mention keyboard input - it is a real input source and a laptop user's only option without a pad");
    assert.ok(all.includes("bluetooth"),
        "onboarding must still explain the Web Bluetooth requirement");
    assert.ok(all.includes("bluefy"),
        "iPhone users need the Bluefy hint or they will be stuck on Safari");
    assert.ok(all.includes("settings"),
        "onboarding should point at Settings for remapping");

    /* no stale claims: the app has no account, no cloud, no subscription */
    for (const banned of ["account", "cloud", "premium", "subscribe"]) {
        assert.equal(all.includes(banned), false, `onboarding promises "${banned}", which does not exist`);
    }
});

test("CLEANUP: the onboarding overlay still renders three steps", async () => {
    const { document } = await boot();
    assert.equal(ONBOARD_STEPS.length, 3, "the overlay's dot indicator is built for 3 steps");
    const dots = document.querySelectorAll(".onboard-dots span");
    assert.equal(dots.length, 3, "the dots must match the step count");
});

setTimeout(() => process.exit(0), 30000);
