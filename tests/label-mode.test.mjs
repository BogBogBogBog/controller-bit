/*
 * Button label display modes (v2.6.2).
 *
 * User request: "change up down left right to arrow symbols, and add a mode to
 * display raw A B C D / 1 2 3 4 or arrows and C D E F".
 *
 * Two things are asserted here:
 *   1. the four direction aliases are arrow glyphs, not words;
 *   2. the Alias/Raw selector changes what the stage draws and persists.
 *
 * The drawing itself is read from the element model the renderer consumes
 * (jsdom has no Path2D and its 2d context returns null, so pixels are not
 * observable; tests/helpers/fake-canvas.mjs is what the harness fakes).
 */
import "./helpers/dom-stub.mjs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import { test } from "node:test";
import assert from "node:assert/strict";
import { boot, makePad, wait } from "./helpers/harness.mjs";
import { LAYOUTS } from "../src/js/layouts.js";

const ARROW = { A: "\u25B2", B: "\u25BC", C: "\u25C0", D: "\u25B6" };

test("LABELS: the four direction buttons show arrow glyphs", () => {
    for (const [layoutId, elements] of Object.entries(LAYOUTS)) {
        for (const el of elements) {
            if (el.kind !== "button") { continue; }
            if (!ARROW[el.id]) { continue; }
            assert.equal(el.alias, ARROW[el.id],
                `layout ${layoutId}: button ${el.id} shows "${el.alias}", expected the arrow ${ARROW[el.id]}`);
        }
    }
});

test("LABELS: the right cluster keeps C D E F", () => {
    const expected = { "1": "D", "2": "E", "3": "F", "4": "C" };
    for (const el of LAYOUTS["1"]) {
        if (el.kind !== "button" || !expected[el.id]) { continue; }
        assert.equal(el.alias, expected[el.id], `button ${el.id} should read ${expected[el.id]}`);
    }
});

test("LABELS: the Alias/Raw selector exists in the Layout pane and defaults to Alias", async () => {
    const { document } = await boot();
    const sel = document.getElementById("control-labels");
    assert.ok(sel, "no #control-labels selector - the display mode cannot be changed");
    assert.equal(sel.value, "alias", `expected the default to be alias, got "${sel.value}"`);
    const values = [...sel.options].map((o) => o.value);
    assert.deepEqual(values, ["alias", "raw"], `expected alias+raw options, got ${JSON.stringify(values)}`);
});

test("LABELS: choosing Raw hides the alias layer; Alias restores it", async () => {
    const { document, window } = await boot({ pads: [makePad()] });
    const gp = window.gamepad;
    const sel = document.getElementById("control-labels");

    assert.equal(gp.showAliases, true, "alias mode should be on by default");

    sel.value = "raw";
    sel.dispatchEvent(new window.Event("change", { bubbles: true }));
    await wait(30);
    assert.equal(gp.showAliases, false, "Raw must stop drawing aliases");
    assert.equal(gp.showProtocolLetter, false,
        "in Raw the small protocol letter must be off too, or every button shows the same letters twice");
    assert.equal(window.localStorage.getItem("controlLabels"), "raw", "the mode must persist");

    sel.value = "alias";
    sel.dispatchEvent(new window.Event("change", { bubbles: true }));
    await wait(30);
    assert.equal(gp.showAliases, true, "Alias mode must come back");
    assert.equal(gp.showProtocolLetter, true, "Alias keeps the small protocol letter");

    process.stdout.write(`\n[LABELS] alias=${gp.showAliases} letter=${gp.showProtocolLetter}\n`);
});

test("LABELS: a stored Raw preference is honoured on the next boot", async () => {
    const { window } = await boot({ storage: { controlLabels: "raw" } });
    assert.equal(window.gamepad.showAliases, false,
        "a persisted Raw preference was ignored at boot");
});

setTimeout(() => process.exit(0), 60000);
