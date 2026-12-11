/*
 * Disconnect must clear held input state.
 *
 * The fuzzer found a control receiving an UP while it had no outstanding DOWN
 * on the same connection: the app released a button it believed was held from
 * BEFORE the disconnect. The stale held-set also means a button pressed while
 * disconnected is "already held" on reconnect and never sends its DOWN.
 *
 * Multi-robot already does this (robot-manager calls releaseAll on
 * disconnect); single mode never did.
 */
import "./helpers/dom-stub.mjs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import { test } from "node:test";
import assert from "node:assert/strict";
import { boot, makePad, names, wait } from "./helpers/harness.mjs";

test("BLE: a control released after reconnect sends no phantom UP", async () => {
    const pad = makePad();
    const { window, ble } = await boot({ pads: [pad] });
    const ubit = window.ubit;

    await ubit.searchDevice();
    await wait(150);

    /* hold A, then drop the link mid-press */
    pad.buttons[0].pressed = true;
    pad.buttons[0].value = 1;
    await wait(250);

    ubit.disconnect();
    await wait(200);
    const markIndex = ble.written.length;

    /* physically release while disconnected */
    pad.buttons[0].pressed = false;
    pad.buttons[0].value = 0;
    await wait(200);

    /* reconnect. The app deliberately releases ALL controls on connect (a
     * repair sweep - a DOWN that the old link never got an UP for would
     * otherwise stick forever), so UPs for controls that were never pressed
     * are expected. What must NOT happen is a DOWN for the released button. */
    await ubit.searchDevice();
    await wait(400);

    const afterReconnect = names(ble.written.slice(markIndex));
    process.stdout.write(`\n[STALE] after reconnect: ${JSON.stringify(afterReconnect)}\n`);

    assert.ok(!afterReconnect.includes("A↓"),
        `reconnect re-pressed a control the user had already released: ${JSON.stringify(afterReconnect)}`);
});

test("BLE: a button pressed while disconnected sends its DOWN on reconnect", async () => {
    const pad = makePad();
    const { window, ble } = await boot({ pads: [pad] });
    const ubit = window.ubit;

    await ubit.searchDevice();
    await wait(150);

    /* hold A, drop the link */
    pad.buttons[0].pressed = true;
    pad.buttons[0].value = 1;
    await wait(250);
    ubit.disconnect();
    await wait(200);

    /* the user KEEPS holding A through the outage */
    const markIndex = ble.written.length;
    await ubit.searchDevice();
    await wait(400);

    const afterReconnect = names(ble.written.slice(markIndex));
    process.stdout.write(`[KEEP] after reconnect: ${JSON.stringify(afterReconnect)}\n`);

    /* The robot rebooted / lost state with the link, so it must be told A is
     * held. Otherwise the first press after an outage silently does nothing. */
    assert.ok(afterReconnect.includes("A↓"),
        `a button still physically held across a reconnect never sent its DOWN: ${JSON.stringify(afterReconnect)}`);
});

setTimeout(() => process.exit(0), 45000);
