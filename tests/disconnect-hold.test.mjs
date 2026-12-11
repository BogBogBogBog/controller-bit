/*
 * Disconnect while a button is held.
 *
 * The fuzzer found controls left DOWN across a disconnect/reconnect cycle.
 * Physical truth: the pad button is still held. Robot truth after reconnect:
 * unknown, because the UP was never delivered (the queue is flushed on
 * disconnect and sendEvent() no-ops while disconnected).
 *
 * Expected (any of these is acceptable IF the robot ends up consistent):
 *  - on reconnect the app re-syncs: it sends UP for everything it believed was
 *    held, then re-presses what is still physically held, OR
 *  - it emits a fresh DOWN for each still-held control
 *
 * NOT acceptable: the control stays silently dead - the user has to press it
 * twice to make it work again.
 */
import "./helpers/dom-stub.mjs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import { test } from "node:test";
import assert from "node:assert/strict";
import { boot, makePad, names, wait } from "./helpers/harness.mjs";

/** state the robot would believe, derived from the wire */
function robotState(written) {
    const held = new Set();
    for (const [type, code] of written) {
        if (type !== 1104) { continue; }
        const ctl = Math.ceil(code / 2);
        if (code % 2 === 1) { held.add(ctl); } else { held.delete(ctl); }
    }
    return held;
}

test("BLE: a button held across a disconnect must not leave the robot believing it is down", async () => {
    const pad = makePad();
    const { window, ble } = await boot({ pads: [pad] });
    const ubit = window.ubit;

    await ubit.searchDevice();
    await wait(150);

    /* press and hold A (pad button 0) */
    pad.buttons[0].pressed = true;
    pad.buttons[0].value = 1;
    await wait(250);
    const before = names(ble.written);
    assert.ok(before.includes("A↓"), `the press never reached the robot: ${JSON.stringify(before)}`);

    /* the pad/robot drops mid-press - exactly what the fuzzer did */
    ubit.disconnect();
    await wait(200);

    /* release physically while disconnected */
    pad.buttons[0].pressed = false;
    pad.buttons[0].value = 0;
    await wait(200);

    /* reconnect, then press A again: the SECOND press is what the user does
     * when the control "stopped working" */
    await ubit.searchDevice();
    await wait(250);

    const wireAfterReconnect = names(ble.written.slice(before.length));
    process.stdout.write(`\n[DISCONNECT] before=${JSON.stringify(before)} afterReconnect=${JSON.stringify(wireAfterReconnect)}\n`);

    pad.buttons[0].pressed = true;
    pad.buttons[0].value = 1;
    await wait(300);
    pad.buttons[0].pressed = false;
    pad.buttons[0].value = 0;
    await wait(300);

    const final = names(ble.written.slice(before.length));
    process.stdout.write(`[DISCONNECT] final=${JSON.stringify(final)}\n`);

    assert.ok(final.includes("A↓"),
        `after the reconnect, pressing A sent nothing - the control is dead until pressed twice (wire after reconnect: ${JSON.stringify(final)})`);
});

setTimeout(() => process.exit(0), 45000);
