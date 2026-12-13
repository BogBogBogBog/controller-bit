/*
 * Settings two-pane navigation (v2.6.0).
 *
 * The reported problem: a single long scrolling column made it impossible to
 * tell which topic you were looking at. The fix is six topics with one pane
 * visible at a time.
 *
 * The other half of this file is the id-preservation guard. main.js and several
 * older tests query these elements directly, so restructuring the dialog must
 * not rename them - a nav rewrite that loses #remap-table breaks binding
 * rebinding silently.
 */
import "./helpers/dom-stub.mjs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import { test } from "node:test";
import assert from "node:assert/strict";
import { boot, wait } from "./helpers/harness.mjs";
import { TOPICS, DEFAULT_TOPIC, normaliseTopic } from "../src/js/settings-nav.js";

async function openSettings() {
    const ctx = await boot();
    ctx.document.getElementById("btn_show_settings").click();
    await wait(50);
    return ctx;
}

test("SETTINGS: six topics, all six panes, one visible at a time", async () => {
    const { document } = await openSettings();
    const dialog = document.querySelector(".settings-dialog");
    const buttons = document.querySelectorAll(".settings-nav button[data-topic]");
    const panes = document.querySelectorAll(".settings-section[data-topic]");

    assert.equal(buttons.length, 6, `expected 6 topic buttons, got ${buttons.length}`);
    assert.equal(panes.length, 6, `expected 6 panes, got ${panes.length}`);

    const visible = Array.from(panes).filter((p) => !p.hidden);
    assert.equal(visible.length, 1,
        `exactly one pane may be visible, saw ${visible.length}: ${visible.map((p) => p.dataset.topic)}`);
    assert.equal(dialog.getAttribute("data-active-topic"), DEFAULT_TOPIC);
});

test("SETTINGS: clicking a topic shows only that pane", async () => {
    const { document } = await openSettings();
    const dialog = document.querySelector(".settings-dialog");

    for (const topic of TOPICS) {
        document.querySelector(`.settings-nav button[data-topic="${topic}"]`).click();
        await wait(10);

        const visible = Array.from(document.querySelectorAll(".settings-section[data-topic]"))
            .filter((p) => !p.hidden);
        assert.equal(visible.length, 1, `${topic}: expected 1 visible pane, got ${visible.length}`);
        assert.equal(visible[0].dataset.topic, topic,
            `${topic}: wrong pane visible (${visible[0].dataset.topic})`);
        assert.equal(dialog.getAttribute("data-active-topic"), topic);
    }
});

test("SETTINGS: the active topic is marked for assistive tech", async () => {
    const { document } = await openSettings();
    document.querySelector('.settings-nav button[data-topic="bindings"]').click();
    await wait(10);
    for (const btn of document.querySelectorAll(".settings-nav button[data-topic]")) {
        const on = btn.dataset.topic === "bindings";
        assert.equal(btn.getAttribute("aria-selected"), on ? "true" : "false",
            `${btn.dataset.topic}: aria-selected should be ${on}`);
        assert.equal(btn.classList.contains("on"), on, `${btn.dataset.topic}: .on class out of sync`);
    }
});

test("SETTINGS: every element id the rest of the app queries still exists", async () => {
    const { document } = await openSettings();
    const ids = [
        "layout", "enable-haptic", "enable-debug", "show-touches", "show-gamepad-alt-text",
        "btn_edit_layout", "controller-list", "controller-test-input",
        "enable-controller-rumble", "enable-controller-nintendo", "controller-deadzone",
        "controller-deadzone-value", "remap-table", "remap-reset", "direction-table",
        "enable-multi-robot", "multi-robot-players",
    ];
    const missing = ids.filter((id) => !document.getElementById(id));
    assert.deepEqual(missing, [], `restructuring dropped these ids: ${missing.join(", ")}`);
});

test("SETTINGS: the three mode chips and three palette chips are separate controls", async () => {
    const { document } = await openSettings();
    const modes = document.querySelectorAll(".theme-chip");
    const palettes = document.querySelectorAll(".palette-chip");
    assert.equal(modes.length, 3, "mode chips must stay 3 (auto/light/dark)");
    assert.equal(palettes.length, 3, "palette chips must be 3 (mono/strict/graphite)");

    /* palette is a second axis: clicking one must set data-palette and leave
     * data-theme alone. Read the mode through the real control rather than
     * forcing the attribute by hand - applyTheme() recomputes it from the
     * stored mode, so a hand-set attribute is not the app's own state. */
    document.querySelector('.theme-chip[data-mode="dark"]').click();
    await wait(10);
    const modeBefore = document.documentElement.getAttribute("data-theme");
    assert.equal(modeBefore, "dark", "the dark mode chip should apply");

    palettes[1].click();                       // strict
    await wait(10);
    assert.equal(document.documentElement.getAttribute("data-palette"), "strict");
    assert.equal(document.documentElement.getAttribute("data-theme"), modeBefore,
        "a palette click must not change the mode");
    assert.equal(document.documentElement.getAttribute("data-theme"), "dark",
        "the mode must survive a palette change");
});

test("SETTINGS: normaliseTopic rejects anything unknown", () => {
    assert.equal(normaliseTopic("bindings"), "bindings");
    assert.equal(normaliseTopic("banana"), DEFAULT_TOPIC);
    assert.equal(normaliseTopic(undefined), DEFAULT_TOPIC);
});

setTimeout(() => process.exit(0), 60000);
