/*
 * On-screen touch and external controller sharing one control.
 *
 * The on-screen buttons and the pad share ONE ownership state. This is the
 * easiest wiring to regress, so it gets a real-loop test against the built
 * bundle. The shared harness makes the assertions real: the fake GATT
 * characteristic serialises writes like Chrome, and the canvas hit-tests
 * honestly (so a touch really lands on the button it aims at).
 *
 *  1. touching the on-screen A sends exactly one DOWN
 *  2. lifting the finger sends exactly one UP
 *  3. touching A while the pad already holds A sends NOTHING extra
 *  4. lifting the finger while the pad still holds A sends NO UP, and the
 *     on-screen button stays lit (the pad is still pressing it)
 *  5. releasing the pad finally sends the single UP
 */
import "./helpers/dom-stub.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { boot, makePad, names, wait, fatalErrors } from "./helpers/harness.mjs";
import { fireTouch, centre } from "./helpers/fake-canvas.mjs";

/* Layout 1 is the touch layout; the pad must exist before boot so
 * controller.start() claims it. */
function setup(window, pad, controls = []) {
    const gp = window.gamepad;
    gp.setGamepadLayout("1");
    const canvas = gp.stage.canvas;
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 400 });
    const els = {};
    for (const id of ["A", "B", ...controls]) {
        els[id] = gp.registeredElements.find((e) => e.id === id);
        assert.ok(els[id], `${id} control missing from layout 1`);
    }
    return { gp, canvas, els };
}

const press = (window, pad, idx) => { pad.buttons[idx].pressed = true; pad.buttons[idx].value = 1; };
const release = (window, pad, idx) => { pad.buttons[idx].pressed = false; pad.buttons[idx].value = 0; };

test("TOUCH+PAD: one control shared by finger and pad emits one DOWN / one UP", async () => {
    const pad = makePad();
    const { window, ble, errors } = await boot({ pads: [pad] });
    const ubit = window.ubit;

    const { gp, canvas, els } = setup(window, pad);
    await wait(80);
    await ubit.searchDevice();
    await wait(60);

    const c = centre(els.A);

    /* 1. finger down on the on-screen A */
    fireTouch(window, canvas, "touchstart", [{ id: 1, x: c.x, y: c.y }]);
    await wait(120);
    assert.deepEqual(names(ble.written), ["A↓"], `finger press should send one DOWN: ${JSON.stringify(names(ble.written))}`);

    /* 2. finger up */
    fireTouch(window, canvas, "touchend", [{ id: 1, x: c.x, y: c.y }]);
    await wait(120);
    assert.deepEqual(names(ble.written), ["A↓", "A↑"], `finger lift should send one UP: ${JSON.stringify(names(ble.written))}`);

    /* 3. pad presses A, then the finger ALSO touches A: no extra events */
    press(window, pad, 0);
    await wait(150);
    assert.deepEqual(names(ble.written), ["A↓", "A↑", "A↓"],
        `pad press should send one DOWN: ${JSON.stringify(names(ble.written))}`);

    fireTouch(window, canvas, "touchstart", [{ id: 2, x: c.x, y: c.y }]);
    await wait(120);
    assert.deepEqual(names(ble.written), ["A↓", "A↑", "A↓"],
        `touching a control the pad already holds must not re-send: ${JSON.stringify(names(ble.written))}`);

    /* 4. lift the finger while the pad still holds A: no UP, still lit */
    fireTouch(window, canvas, "touchend", [{ id: 2, x: c.x, y: c.y }]);
    await wait(150);
    assert.deepEqual(names(ble.written), ["A↓", "A↑", "A↓"],
        `lifting the finger while the pad holds A must not send UP: ${JSON.stringify(names(ble.written))}`);
    assert.equal(gp.registeredElements.find((e) => e.id === "A").isActive, true,
        "on-screen A went dark while the pad is still pressing it");

    /* 5. release the pad: the single UP arrives */
    release(window, pad, 0);
    await wait(200);
    assert.deepEqual(names(ble.written), ["A↓", "A↑", "A↓", "A↑"],
        `pad release should send the final UP: ${JSON.stringify(names(ble.written))}`);
    assert.equal(gp.registeredElements.find((e) => e.id === "A").isActive, false,
        "on-screen A still lit after everything was released");

    assert.deepEqual(fatalErrors(errors), [], `pipeline threw: ${errors[0] || ""}`);
});

test("TOUCH+PAD: releasing everything never leaves a stuck control", async () => {
    const pad = makePad();
    /* start with pad button 1 (bound to B) already held by a later press */
    const { window, ble } = await boot({ pads: [pad] });
    const ubit = window.ubit;

    const { canvas, els } = setup(window, pad, ["B"]);
    await wait(80);
    await ubit.searchDevice();
    await wait(60);

    /* two different controls held by two different sources at once */
    fireTouch(window, canvas, "touchstart", [{ id: 1, x: centre(els.A).x, y: centre(els.A).y }]);
    press(window, pad, 1);   // pad B
    await wait(200);

    /* release both */
    fireTouch(window, canvas, "touchend", [{ id: 1, x: centre(els.A).x, y: centre(els.A).y }]);
    release(window, pad, 1);
    await wait(250);

    const bal = {};
    for (const b of ble.written) {
        const code = b[1];
        const idx = Math.ceil(code / 2);
        bal[idx] = (bal[idx] || 0) + (code % 2 === 1 ? 1 : -1);
        assert.ok(bal[idx] >= 0, `UP without DOWN for code ${code}: ${JSON.stringify(names(ble.written))}`);
    }
    const stuck = Object.entries(bal).filter(([, v]) => v !== 0);
    assert.deepEqual(stuck, [], `stuck control(s): ${JSON.stringify(stuck)} wire=${JSON.stringify(names(ble.written))}`);
});

setTimeout(() => process.exit(0), 45000);
