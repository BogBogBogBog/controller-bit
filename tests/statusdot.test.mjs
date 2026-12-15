/*
 * Status dot (PLAN §5.3): the status line used to carry the 5x5 micro:bit
 * face. The face is now decoration for MULTI-ROBOT CARDS ONLY - the status
 * line shows one colour-coded dot with four states instead.
 *
 * The last test is the regression guard for the trap: `ubitface.js` has two
 * consumers, and the status-line one is the only one removed here. If someone
 * later "cleans up" the module, robot cards lose their face and this fails.
 */
import "./helpers/dom-stub.mjs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import { test } from "node:test";
import assert from "node:assert/strict";
import { boot, wait } from "./helpers/harness.mjs";

const dotState = (document) => document.getElementById("status-dot")?.dataset.state;

test("DOT1: boots with a status dot in the unknown/unavailable state", async () => {
    const { document } = await boot();
    const dot = document.querySelector(".statusline #status-dot");
    assert.ok(dot, "no #status-dot inside .statusline");
    assert.ok(["unknown", "unavailable"].includes(dot.dataset.state),
        `initial dot state must be unknown or unavailable, got ${dot.dataset.state}`);
    assert.ok(document.getElementById("status-label"), "no #status-label");
});

test("DOT2: connecting turns the dot green (data-state=connected)", async () => {
    const { window, document } = await boot();
    assert.notEqual(dotState(document), "connected", "dot claimed connected before connecting");
    await window.ubit.searchDevice();
    await wait(250);
    assert.equal(dotState(document), "connected", "dot did not follow the connection");
});

test("DOT3: disconnecting turns the dot red (data-state=disconnected)", async () => {
    const { window, document } = await boot();
    await window.ubit.searchDevice();
    await wait(250);
    window.ubit.disconnect();
    await wait(250);
    assert.equal(dotState(document), "disconnected", "dot did not follow the disconnect");
});

test("DOT4: the status line no longer renders a face", async () => {
    const { document } = await boot();
    assert.equal(document.querySelector(".statusline .ubit-face"), null,
        "the status line still carries a ubit face");
    assert.equal(document.getElementById("status-face"), null,
        "#status-face markup survived");
});

test("DOT5: multi-robot cards use the status dot, not the 5x5 face", async () => {
    /* Contract changed in v2.6.2 on the user's request: the card's decorative
     * face is gone. The card keeps its own .robot-dot lamp in the title row, so
     * "am I connected" is one shape across the whole app. */
    const { document } = await boot({ storage: { multiRobotMode: "true" } });
    await wait(250);
    const card = document.querySelector(".robot-card");
    assert.ok(card, "multi mode rendered no robot card");

    assert.equal(card.querySelector(".ubit-face, .robot-face"), null,
        "robot cards still render the 5x5 face - it was removed in v2.6.2");
    assert.ok(card.querySelector(".robot-dot"),
        "robot cards lost their connection lamp entirely");
});

test("DOT6: the 5x5 face module is gone for good", async () => {
    /* It had zero consumers after v2.6.2 removed the status-line face and the
     * card face; v2.7.0 deletes it. This fails if anyone re-adds the file or
     * starts importing it again - the face quietly returning is the failure
     * mode, because a decorative element with no data is what we removed. */
    const fs = await import("node:fs");
    const path = await import("node:path");
    const { ROOT } = await import("./helpers/harness.mjs");

    assert.equal(fs.existsSync(path.join(ROOT, "src", "js", "ubitface.js")), false,
        "ubitface.js is back - it was deleted in v2.7.0 as dead code");

    const offenders = [];
    for (const f of fs.readdirSync(path.join(ROOT, "src", "js"))) {
        if (!f.endsWith(".js")) { continue; }
        const src = fs.readFileSync(path.join(ROOT, "src", "js", f), "utf8");
        if (src.includes("createUbitFace") || src.includes("ubitface")) { offenders.push(f); }
    }
    assert.deepEqual(offenders, [], `these modules still reference the face: ${offenders.join(", ")}`);
});

/* the app leaves its GATT/UART intervals running - force-exit like the others */
setTimeout(() => process.exit(0), 30000);
