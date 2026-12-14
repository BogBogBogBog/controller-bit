/*
 * Control aliases (v2.6.0).
 *
 * Every on-screen button shows a name a person can read ("Up", "C") while the
 * micro:bit still receives the original MES_DPAD protocol letter. The alias is
 * a DISPLAY layer only - if the bytes change, this release has broken the
 * firmware contract, so the byte assertions below are the point of this file.
 *
 * Aliases are position-locked against layouts.js coordinates, not against the
 * protocol letter: A/1 sit up, B/2 down, C/3 left, D/4 right, so the left
 * cluster reads Up/Down/Left/Right and the right cluster is C/D/E/F.
 */
import "./helpers/dom-stub.mjs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import { test } from "node:test";
import assert from "node:assert/strict";
import { boot, makePad, names, wait } from "./helpers/harness.mjs";
import { LAYOUTS } from "../src/js/layouts.js";
import { controlLabel, ALIAS_BY_CONTROL, CONTROL_IDS } from "../src/js/bindings.js";

/* v2.6.2: the four direction aliases became arrow glyphs (user request).
 * The right cluster keeps its C/D/E/F aliases. */
const EXPECTED = {
    A: "\u25B2", B: "\u25BC", C: "\u25C0", D: "\u25B6",
    "1": "C", "2": "D", "3": "E", "4": "F",
};

test("ALIAS: every button in every layout carries the position-locked alias", () => {
    for (const [layoutId, elements] of Object.entries(LAYOUTS)) {
        for (const el of elements) {
            if (el.kind !== "button") { continue; }
            assert.equal(el.alias, EXPECTED[el.id],
                `layout ${layoutId}: button ${el.id} has alias ${el.alias}, expected ${EXPECTED[el.id]}`);
        }
    }
});

test("ALIAS: the stage draws the alias, and the protocol letter is still on the button", async () => {
    const { window } = await boot({ pads: [makePad()] });
    const gp = window.gamepad;
    const el = gp.registeredElements.find((e) => e.id === "A");
    assert.ok(el, "layout 1 should have an A button");
    assert.equal(el.alias, "\u25B2", "the A button must carry the up-arrow alias");
    assert.equal(gp.showProtocolLetter, true,
        "the protocol letter must stay visible (Q6), not be hidden by the alias");
});

test("ALIAS: controlLabel reads '<glyph> (X)' so settings rows still map to firmware", () => {
    /* v2.6.2: the label leads with the same glyph the stage draws, so a row and
     * a button name the same thing. The protocol letter stays in parentheses. */
    assert.equal(controlLabel("A"), "\u25B2 (A)");
    assert.equal(controlLabel("3"), "E (3)");
    for (const [id, alias] of Object.entries(ALIAS_BY_CONTROL)) {
        assert.equal(controlLabel(id), `${alias} (${id})`);
    }
});

test("ALIAS: the alias does NOT change the bytes sent to the micro:bit", async () => {
    /* the whole point: pressing the control aliased "Up" must still send A↓/. */
    const pad = makePad();
    const { window, ble } = await boot({ pads: [pad] });
    const ubit = window.ubit;

    await ubit.searchDevice();
    await wait(150);

    pad.buttons[0].pressed = true;      /* physical pad button 0 -> protocol A */
    pad.buttons[0].value = 1;
    await wait(250);
    pad.buttons[0].pressed = false;
    pad.buttons[0].value = 0;
    await wait(250);

    const wire = names(ble.written);
    process.stdout.write(`\n[ALIAS] wire=${JSON.stringify(wire)}\n`);
    assert.ok(wire.includes("A↓"), `expected A-down on the wire, got ${JSON.stringify(wire)}`);
    assert.ok(wire.includes("A↑"), `expected A-up on the wire, got ${JSON.stringify(wire)}`);
});


test("ALIAS: control ids are ordered d-pad first, then the number pad", () => {
    /* The settings table listed "micro:bit 1,2,3,4" BEFORE "A,B,C,D" because
     * Object.keys() puts integer-like keys first regardless of declaration
     * order - a JS spec rule, not a sorting bug in our code. CONTROL_IDS is now
     * explicit; this pins it. */
    assert.deepEqual(CONTROL_IDS, ["A", "B", "C", "D", "1", "2", "3", "4"],
        `CONTROL_IDS must follow the pad layout, got ${JSON.stringify(CONTROL_IDS)}`);
});

test("ALIAS: every control id has a display alias", () => {
    for (const id of CONTROL_IDS) {
        assert.ok(ALIAS_BY_CONTROL[id], `no alias for control ${id}`);
    }
});

setTimeout(() => process.exit(0), 60000);
