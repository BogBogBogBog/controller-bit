/*
 * Document structure guard (v2.6.0).
 *
 * This exists because of a real shipped breakage: adding `.settings-body` to
 * the settings dialog left one <div> unclosed, so every element after the
 * dialog -- the gamepad canvas wrapper, the status line, the connect buttons --
 * got parsed INSIDE the dialog. The dialog is display:none, so the whole app
 * rendered as a blank black page. Nothing caught it: jsdom tests still passed
 * because they query by selector, and a swallowed element still answers to
 * querySelector.
 *
 * The invariant: the major top-level regions must be children of <body>, not
 * descendants of a container that can be hidden. Asserting on ancestry, not on
 * presence, is the part that makes this test able to fail.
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
import { JSDOM } from "jsdom";

/* Regions that must live directly under <body>. If any of these ends up inside
 * another positioned/hidden container the app blanks out. */
const BODY_LEVEL = [
    ".settings-dialog",
    ".gamepad-wrapper",
    ".statusline",
    "#helper-card",
    "#onboarding",
    "#btn_connect",
    "#btn_disconnect",
];

test("STRUCTURE: the built document keeps its regions at body level", () => {
    const html = fs.readFileSync(path.join(ROOT, "dist", "index.html"), "utf8");
    /* JSDOM parses the same way the browser does, including error recovery for
     * unclosed tags - that is exactly the failure mode being guarded. */
    const dom = new JSDOM(html);
    const document = dom.window.document;

    const missing = BODY_LEVEL.filter((sel) => !document.querySelector(sel));
    assert.deepEqual(missing, [],
        `these regions vanished from the document (an unclosed tag ate them): ${missing.join(", ")}`);

    const notBodyLevel = BODY_LEVEL.filter((sel) => {
        const el = document.querySelector(sel);
        return el && el.parentElement !== document.body;
    });
    assert.deepEqual(notBodyLevel, [],
        `these regions are nested inside another element instead of <body>, so a hidden ancestor blanks the app: ${notBodyLevel.join(", ")}`);
});

test("STRUCTURE: the gamepad canvas wrapper is not inside the settings dialog", async () => {
    /* the specific shipped bug, stated directly */
    const { document } = await boot();
    const wrapper = document.querySelector(".gamepad-wrapper");
    assert.ok(wrapper, "gamepad-wrapper is missing");
    assert.equal(wrapper.closest(".settings-dialog"), null,
        "the canvas wrapper is inside .settings-dialog, which is display:none - the stage would never be visible");
    const status = document.querySelector(".statusline");
    assert.equal(status.closest(".settings-dialog"), null,
        "the status line is inside .settings-dialog - it would never be visible");
});

setTimeout(() => process.exit(0), 30000);
