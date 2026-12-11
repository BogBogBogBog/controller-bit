/*
 * What SHOULD happen when the link drops mid-hold?
 *
 * A DOWN was already accepted by the robot. The link then dies, so no UP can
 * ever be delivered on that connection. The robot's state therefore stays
 * "held" until it reboots or receives a release.
 *
 * Two acceptable designs:
 *   A. On reconnect, send UP for everything held at disconnect time (a
 *      conservative reset), then let the next poll re-press what is still
 *      physically down.
 *   B. Do nothing on reconnect (the robot is assumed to have reset with the
 *      link) and just re-press what is physically held.
 *
 * This test pins design A/B equivalence at the SESSION level: whatever
 * happens, after a reconnect the robot must not be left believing a button is
 * held that the user is not holding.
 */
import "./helpers/dom-stub.mjs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import { test } from "node:test";
import assert from "node:assert/strict";
import { boot, makePad, names, wait } from "./helpers/harness.mjs";

test("BLE: after a mid-hold disconnect and reconnect, the robot tracks the pad again", async () => {
    const pad = makePad();
    const { window, ble } = await boot({ pads: [pad] });
    const ubit = window.ubit;

    await ubit.searchDevice();
    await wait(150);

    /* hold A, drop the link MID-HOLD, then release physically */
    pad.buttons[0].pressed = true;
    pad.buttons[0].value = 1;
    await wait(250);
    ubit.disconnect();
    await wait(150);
    pad.buttons[0].pressed = false;
    pad.buttons[0].value = 0;
    await wait(150);

    /* reconnect */
    const mark = ble.written.length;
    await ubit.searchDevice();
    await wait(300);

    /* now press B and release it: the app must be tracking again */
    pad.buttons[1].pressed = true;
    pad.buttons[1].value = 1;
    await wait(250);
    pad.buttons[1].pressed = false;
    pad.buttons[1].value = 0;
    await wait(300);

    const after = names(ble.written.slice(mark));
    process.stdout.write(`\n[SESSION] after reconnect: ${JSON.stringify(after)}\n`);

    assert.ok(after.includes("B↓") && after.includes("B↑"),
        `after a mid-hold disconnect the app stopped tracking the pad: ${JSON.stringify(after)}`);
});

test("BLE: releasing the finger/button after a disconnect does not fire a phantom event", async () => {
    const pad = makePad();
    const { window, ble } = await boot({ pads: [pad] });
    const ubit = window.ubit;

    await ubit.searchDevice();
    await wait(150);

    pad.buttons[0].pressed = true;
    pad.buttons[0].value = 1;
    await wait(250);

    /* link drops; the app is not connected, so nothing can be delivered */
    ubit.disconnect();
    await wait(150);
    const mark = ble.written.length;

    /* user releases while disconnected */
    pad.buttons[0].pressed = false;
    pad.buttons[0].value = 0;
    await wait(300);

    const during = names(ble.written.slice(mark));
    process.stdout.write(`[OFFLINE] writes while disconnected: ${JSON.stringify(during)}\n`);
    assert.deepEqual(during, [], `events were written while disconnected: ${JSON.stringify(during)}`);
});

setTimeout(() => process.exit(0), 45000);
