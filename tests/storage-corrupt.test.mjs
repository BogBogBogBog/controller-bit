/*
 * Corrupt / stale localStorage must not brick the app.
 *
 * Storage is user-editable (DevTools), survives upgrades, and is shared across
 * tabs. So the app has to treat whatever it finds there as hostile: a value
 * written by an older version, hand-edited, truncated, or left by a different
 * build must fall back to a working default rather than leave the user with a
 * remote that silently does nothing.
 *
 * Both bugs below are of the same shape: the stored JSON parses fine and has
 * the right top-level type, so the existing "is it an object?" guard waves it
 * through - but a nested value has the wrong type, and the failure only shows
 * up later, as a dead control.
 */
import "./helpers/dom-stub.mjs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import { test } from "node:test";
import assert from "node:assert/strict";
import { boot, makePad, names, wait } from "./helpers/harness.mjs";

/* A stick sector mapped to a non-array. Parses, passes the object guard, then
 * breaks every stick sample. */
const BAD_DIRECTION = JSON.stringify({ buttons: {}, directions: { up: 5 } });

test("STORAGE: a stick sector stored as a non-array does not kill the joystick", async () => {
    const pad = makePad();
    const { window, ble } = await boot({
        pads: [pad],
        storage: { controllerBindingsV2: BAD_DIRECTION },
    });

    await window.ubit.searchDevice();
    await wait(150);
    const mark = ble.written.length;

    /* push the left stick fully up: that sector is the corrupt one */
    pad.axes[0] = 0;
    pad.axes[1] = -1;
    await wait(300);
    pad.axes[0] = 0;
    pad.axes[1] = 0;
    await wait(300);

    const stick = names(ble.written.slice(mark));
    process.stdout.write(`\n[STORAGE] stick wire with a corrupt sector: ${JSON.stringify(stick)}\n`);

    assert.ok(stick.length > 0,
        "the stick sent nothing at all - a single corrupt sector killed every direction,"
        + ` so the joystick is dead until the user clears storage (wire: ${JSON.stringify(stick)})`);

    /* and the corrupt sector must fall back to its documented default: UP */
    assert.ok(stick.some((n) => n === "A\u2191"),
        `the corrupt sector did not fall back to its default binding (wire: ${JSON.stringify(stick)})`);
});

test("STORAGE: a removed layout id does not leave the user with no controls", async () => {
    /* layout "3" never shipped, but any future release that drops or renames a
     * layout leaves exactly this behind in the storage of every existing user */
    const { window } = await boot({ storage: { gamepadLayout: "3" } });
    await wait(200);

    const gp = window.gamepad;
    const count = gp.registeredElements.length;
    process.stdout.write(`\n[STORAGE] controls rendered for a removed layout id: ${count}\n`);

    assert.ok(count > 0,
        `a layout id that no longer exists rendered zero controls - the user has a`
        + ` completely blank stage and no way back except editing localStorage by hand`
        + ` (layout=${gp.currentLayoutId})`);
});

test("STORAGE: a stale layout id is repaired in place, not left stored", async () => {
    const { window } = await boot({ storage: { gamepadLayout: "77" } });
    await wait(200);

    const stored = window.localStorage.getItem("gamepadLayout");
    process.stdout.write(`[STORAGE] stored layout after boot: ${stored}\n`);

    assert.ok(stored !== "77",
        `the invalid layout id stayed in storage, so it will break the next load too (stored: ${stored})`);
});

test("STORAGE: a corrupt direction sector survives a reload", async () => {
    const pad = makePad();
    const { window, ble } = await boot({
        pads: [pad],
        storage: { controllerBindingsV2: BAD_DIRECTION },
    });
    await window.ubit.searchDevice();
    await wait(150);

    /* the sanitised value must have been written back, or the next boot
     * re-reads the same corruption and we are back to a dead stick */
    const stored = window.localStorage.getItem("controllerBindingsV2");
    process.stdout.write(`[STORAGE] stored bindings after repair: ${stored}\n`);

    let parsed = null;
    try { parsed = JSON.parse(stored); } catch (e) { /* asserted below */ }
    assert.ok(parsed, `bindings storage is not valid JSON after repair: ${stored}`);

    const up = parsed.directions && parsed.directions.up;
    assert.ok(Array.isArray(up),
        `the corrupt sector was tolerated in memory but written back unchanged,`
        + ` so the stick breaks again on every reload (up=${JSON.stringify(up)})`);
});

setTimeout(() => process.exit(0), 45000);
