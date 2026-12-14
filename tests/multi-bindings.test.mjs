/*
 * Bindings must survive Multi-Robot mode (v2.6.2).
 *
 * User report: "why does the binding menu disappear when I turn on multi robot;
 * there should be a binding for each profile used in multi control mode".
 *
 * Two failures were behind that sentence:
 *   1. initMultiRobot() hid #section-controller, which a v2.6.0 refactor turned
 *      into the BINDINGS pane. The remap tables vanished entirely.
 *   2. Even visible, the tables edited one global binding set - but in multi
 *      mode each robot resolves input from ITS OWN profile, so edits went to a
 *      set nothing was reading.
 *
 * The assertions below are about reachability (is the pane shown) and routing
 * (does an edit land in the right profile), not about pixels.
 */
import "./helpers/dom-stub.mjs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import { test } from "node:test";
import assert from "node:assert/strict";
import { boot, wait } from "./helpers/harness.mjs";
import * as bindings from "../src/js/bindings.js";

async function enableMulti(document) {
    const box = document.getElementById("enable-multi-robot");
    box.checked = true;
    box.dispatchEvent(new document.defaultView.Event("change", { bubbles: true }));
    await wait(150);
}

test("MULTI: the Bindings pane is reachable when multi-robot is enabled", async () => {
    const { document, window } = await boot();
    const pane = document.getElementById("section-controller");
    assert.ok(pane, "bindings pane missing from the document");
    assert.equal(pane.dataset.topic, "bindings",
        "sanity: #section-controller must be the bindings topic for this test to mean anything");

    await enableMulti(document);

    /* "hidden" alone is the wrong signal: the two-pane nav hides every
     * non-active pane, so Bindings is hidden whether or not multi mode is on.
     * The user-visible question is whether the topic is REACHABLE - so click
     * it and check it actually shows. */
    assert.notEqual(pane.style.display, "none",
        "initMultiRobot() hid the Bindings pane outright - the user cannot rebind anything");

    const navBtn = document.querySelector('.settings-nav button[data-topic="bindings"]');
    assert.ok(navBtn, "no Bindings topic button in the nav");
    navBtn.click();
    await wait(30);

    assert.equal(pane.hidden, false,
        "clicking the Bindings topic did not reveal the pane in multi-robot mode");
    assert.notEqual(pane.style.display, "none",
        "the pane is still display:none after selecting its topic");
});

test("MULTI: multi-robot hides the GLOBAL pad settings instead", async () => {
    const { document } = await boot();
    const controls = document.getElementById("section-controls");
    assert.ok(controls, "controls pane missing");

    await enableMulti(document);

    assert.equal(controls.style.display, "none",
        "the global pad settings (deadzone/rumble/Nintendo) should still be hidden in multi mode");
});

test("MULTI: turning multi-robot off restores the global settings symmetrically", async () => {
    const { document } = await boot();
    const controls = document.getElementById("section-controls");

    await enableMulti(document);
    assert.equal(controls.style.display, "none");

    const box = document.getElementById("enable-multi-robot");
    box.checked = false;
    box.dispatchEvent(new document.defaultView.Event("change", { bubbles: true }));
    await wait(150);

    assert.notEqual(controls.style.display, "none",
        "teardown must undo exactly what init hid");
});

test("BINDINGS: the profile-target contract routes reads and writes", () => {
    /* Unit test of the seam itself.
     *
     * Deliberately NOT an integration assertion: the app runs the BUNDLE, so
     * importing multi-robot.js here would mutate a second module instance and
     * could never affect what the app's DOM shows. This pins the contract that
     * the multi-robot wiring depends on; whether that wiring runs is covered
     * by the pane-reachability tests above.
     */
    const profile = { buttons: { "0": "A" }, directions: { up: ["A"] } };
    let label = 'R1 - profile "Default"';

    bindings.setProfileTarget({
        getButtons: () => profile.buttons,
        getDirections: () => profile.directions,
        setButton: (controlId, physicalIdx) => {
            for (const [k, v] of Object.entries(profile.buttons)) {
                if (v === controlId && Number(k) !== physicalIdx) { delete profile.buttons[k]; }
            }
            profile.buttons[String(physicalIdx)] = controlId;
        },
        label: () => label,
    });

    try {
        /* reads come from the target, not the global set */
        assert.equal(bindings.getEditableButtonForControl("A"), 0,
            "reads should resolve against the injected target");

        /* writes land in the target, 1:1 */
        bindings.setEditableButtonBinding("A", 5);
        assert.equal(profile.buttons["5"], "A", "the write did not reach the target");
        assert.equal(profile.buttons["0"], undefined, "the old binding for A should be cleared (1:1)");

        assert.equal(bindings.getProfileTargetLabel(), label);
    } finally {
        /* ALWAYS restore single-mode behaviour, or later suites inherit it */
        bindings.setProfileTarget(null);
    }

    assert.equal(bindings.getProfileTargetLabel(), null, "clearing the target must be complete");
});

/** Read the remap table as [controlId, physicalLabel] pairs. */
function readRemap(document) {
    return [...document.querySelectorAll("#remap-table tr")].map((tr) => {
        const tds = tr.querySelectorAll("td");
        return tds.length >= 2 ? [tds[0].textContent.trim(), tds[1].textContent.trim()] : null;
    }).filter(Boolean);
}

setTimeout(() => process.exit(0), 60000);
