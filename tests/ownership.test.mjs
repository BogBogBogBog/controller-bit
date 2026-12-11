/*
 * Input-ownership probe (real loop).
 *
 * A control can be driven by several sources at once: the pad's stick
 * (up -> A), the pad's face button (button 0 -> A), the D-pad, and the
 * on-screen touch. The old code kept ONE flat Set of held ids per source, so
 * whichever source released FIRST sent the UP while another still held the
 * control - the reported "forward stops working until I steer or press again".
 *
 * These run against the real bundle through real animation frames, so the
 * whole chain (controller poll -> external-input -> bindings -> BLE) is
 * exercised; the harness's fake characteristic serialises writes like Chrome.
 */
import "./helpers/dom-stub.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { boot, makePad, names, wait } from "./helpers/harness.mjs";

/** Last DOWN/UP code emitted for a control (1=A, 2=B, ...). */
function lastFor(written, controlNo) {
    const down = controlNo * 2 - 1, up = down + 1;
    let found = null;
    for (const b of written) { if (b[1] === down || b[1] === up) { found = b[1]; } }
    return found;
}

test("OWNERSHIP: stick 'up' + pad button A held together - releasing the stick must keep A down", async () => {
    const pad = makePad();
    const { window, ble } = await boot({ pads: [pad] });
    const ubit = window.ubit;
    await ubit.searchDevice();
    await wait(60);

    /* 1. stick up => A down */
    pad.axes[0] = 0; pad.axes[1] = -1;
    await wait(200);
    /* 2. ALSO press pad button 0 (bound to A) */
    pad.buttons[0].pressed = true; pad.buttons[0].value = 1;
    await wait(150);
    /* 3. release the stick but KEEP holding the button */
    pad.axes[0] = 0; pad.axes[1] = 0;
    await wait(250);
    await wait(200);

    const wire = names(ble.written);
    process.stdout.write(`\n[OWNERSHIP] ${wire.join(" ")}\n`);

    /* A is still physically held (button), so the last A event must be DOWN */
    assert.equal(lastFor(ble.written, 1), 1,
        `releasing the stick killed a control the BUTTON still holds - wire=${JSON.stringify(wire)}`);

    /* now release the button: A must finally go UP */
    pad.buttons[0].pressed = false; pad.buttons[0].value = 0;
    await wait(250);
    assert.equal(lastFor(ble.written, 1), 2,
        `button release never sent UP - wire=${JSON.stringify(names(ble.written))}`);
});

test("OWNERSHIP: holding the pad button while steering must not emit duplicate DOWNs", async () => {
    const pad = makePad();
    const { window, ble } = await boot({ pads: [pad] });
    const ubit = window.ubit;
    await ubit.searchDevice();
    await wait(60);

    pad.buttons[0].pressed = true; pad.buttons[0].value = 1;   // button A held
    await wait(120);
    pad.axes[0] = 0; pad.axes[1] = -1;                          // stick up => also A
    await wait(250);

    const aDowns = ble.written.filter((b) => b[1] === 1).length;
    process.stdout.write(`\n[DUP] wire=${JSON.stringify(names(ble.written))} A-downs=${aDowns}\n`);
    assert.equal(aDowns, 1,
        `A was sent DOWN ${aDowns} times for one physical press - wire=${JSON.stringify(names(ble.written))}`);
});

setTimeout(() => process.exit(0), 45000);
