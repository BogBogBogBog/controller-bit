/*
 * A touch stick held across a BLE reconnect must re-press.
 *
 * Bug 8 (v2.5.5) fixed this for pad buttons: onConnect calls
 * externalInput.releaseAll() and the next poll frame re-presses whatever is
 * still physically held. The touch sticks have no poll frame - they only
 * press on a SECTOR CHANGE - so after releaseAll() the app believes nothing
 * is held while the finger is still on the stick, and because stickStates
 * still records the sector, the next touchmove sees `dir === stick.sector`
 * and returns without pressing.
 *
 * User-visible result: the robot stops moving in the direction you are still
 * holding, and you have to return the stick to centre and push again before it
 * responds. Same class as bug 8, different input source.
 */
import "./helpers/dom-stub.mjs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import { test } from "node:test";
import assert from "node:assert/strict";
import { boot, makePad, names, wait } from "./helpers/harness.mjs";
import { fireTouch, centre } from "./helpers/fake-canvas.mjs";

/** Hold the only stick in `layout` up, drop the link, reconnect, keep holding. */
async function holdThroughReconnect(layout) {
    const pad = makePad();
    const { window, ble } = await boot({ pads: [pad] });
    const gp = window.gamepad;

    gp.setGamepadLayout(layout);
    await wait(120);
    await window.ubit.searchDevice();
    await wait(150);

    const canvas = gp.stage.canvas;
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 400 });

    const stick = gp.registeredElements.find((e) => e.type === "GamepadJoystick");
    assert.ok(stick, `layout ${layout} has no joystick`);

    const c = centre(stick);
    const up = { x: c.x, y: c.y - 65 };

    /* push up; two moves to clear the 2-sample hysteresis */
    fireTouch(window, canvas, "touchstart", [{ id: 1, x: c.x, y: c.y }]);
    await wait(40);
    fireTouch(window, canvas, "touchmove", [{ id: 1, x: up.x, y: up.y }]);
    await wait(40);
    fireTouch(window, canvas, "touchmove", [{ id: 1, x: up.x, y: up.y }]);
    await wait(150);

    assert.ok(names(ble.written).includes("A↓"),
        `the stick never pressed forward before the outage: ${JSON.stringify(names(ble.written))}`);

    /* the link drops with the finger still on the stick */
    window.ubit.disconnect();
    await wait(200);
    const mark = ble.written.length;

    await window.ubit.searchDevice();
    await wait(300);

    /* the finger never moved; nudge it to prove the app still tracks the hold */
    fireTouch(window, canvas, "touchmove", [{ id: 1, x: up.x, y: up.y }]);
    await wait(60);
    fireTouch(window, canvas, "touchmove", [{ id: 1, x: up.x, y: up.y }]);
    await wait(200);

    return names(ble.written.slice(mark));
}

test("TOUCH: a stick still held across a reconnect re-presses its direction", async () => {
    const after = await holdThroughReconnect("4");
    process.stdout.write(`\n[STICK-RECONNECT] after reconnect: ${JSON.stringify(after)}\n`);
    assert.ok(after.includes("A↓"),
        `the stick is still physically held up, but the robot was never told again: ${JSON.stringify(after)}`);
});

test("TOUCH: layout 9's sticks survive a reconnect while held", async () => {
    const after = await holdThroughReconnect("9");
    process.stdout.write(`[STICK-RECONNECT-9] after reconnect: ${JSON.stringify(after)}\n`);
    assert.ok(after.includes("A↓"),
        `left stick still held up after reconnect, robot never told: ${JSON.stringify(after)}`);
});

setTimeout(() => process.exit(0), 60000);
