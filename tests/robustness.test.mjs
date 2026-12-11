/*
 * Robustness probe: malformed / out-of-order input events must never throw.
 * A thrown error inside a canvas listener surfaces as an uncaught page error
 * and aborts the rest of that handler.
 */
import "./helpers/dom-stub.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { boot, makePad, wait, fatalErrors } from "./helpers/harness.mjs";
import { fireTouch, centre } from "./helpers/fake-canvas.mjs";

function mouse(window, canvas, type, x, y) {
    canvas.dispatchEvent(new window.MouseEvent(type, {
        bubbles: true, cancelable: true, clientX: x, clientY: y,
    }));
}

/** Boot on layout 1 and return the live A control plus the canvas. */
async function withA() {
    const { window, errors } = await boot();
    const gp = window.gamepad;
    gp.setGamepadLayout("1");
    await wait(80);
    const a = gp.registeredElements.find((e) => e.id === "A");
    assert.ok(a, "A control missing");
    return { window, gp, errors, canvas: gp.stage.canvas, a };
}

test("ROBUST: mouseup without a preceding mousedown does not throw", async () => {
    const { window, canvas, errors } = await withA();
    mouse(window, canvas, "mouseup", 100, 100);
    await wait(60);
    assert.deepEqual(fatalErrors(errors), [], `stray mouseup threw: ${errors[0]}`);
});

test("ROBUST: mousemove without a preceding mousedown does not throw", async () => {
    const { window, canvas, errors } = await withA();
    mouse(window, canvas, "mousemove", 120, 90);
    await wait(60);
    assert.deepEqual(fatalErrors(errors), [], `stray mousemove threw: ${errors[0]}`);
});

test("ROBUST: touchend for an unknown touch identifier does not throw", async () => {
    const { window, canvas, errors } = await withA();
    fireTouch(window, canvas, "touchend", [{ id: 999, x: 100, y: 100 }]);
    await wait(60);
    assert.deepEqual(fatalErrors(errors), [], `stray touchend threw: ${errors[0]}`);
});

test("ROBUST: touchcancel mid-press releases the control (no stuck button)", async () => {
    const { window, canvas, errors, a } = await withA();
    const c = centre(a);

    /* press on A, then the OS cancels the gesture (call / notification) */
    fireTouch(window, canvas, "touchstart", [{ id: 1, x: c.x, y: c.y }]);
    await wait(40);
    assert.equal(a.isActive, true, "press never registered on A");

    fireTouch(window, canvas, "touchcancel", [{ id: 1, x: c.x, y: c.y }]);
    await wait(80);
    assert.equal(a.isActive, false, "touchcancel left the control stuck down");
    assert.deepEqual(fatalErrors(errors), [], `touchcancel threw: ${errors[0]}`);
});

test("ROBUST: rotating orientation mid-press does not leave a stuck control", async () => {
    const { window, gp, canvas, errors, a } = await withA();
    const c = centre(a);

    fireTouch(window, canvas, "touchstart", [{ id: 7, x: c.x, y: c.y }]);
    await wait(50);
    assert.equal(a.isActive, true, "press never registered before rotation");

    /* rotate while the finger is still down. refreshLayout() rebuilds every
     * element, so `a` becomes detached - query the LIVE list afterwards. */
    gp.refreshLayout();
    await wait(60);
    fireTouch(window, canvas, "touchend", [{ id: 7, x: c.x, y: c.y }]);
    await wait(80);

    const stillDown = gp.registeredElements.filter((e) => e.isActive);
    assert.deepEqual([...stillDown.map((e) => e.id)], [],
        `stuck after rotation: down=${JSON.stringify(stillDown.map((e) => e.id))}`);

    /* and the pad must still work after the rotation: a fresh press registers
     * (a wedged touch bookkeeping map would swallow it forever) */
    const liveA = gp.registeredElements.find((e) => e.id === "A");
    const c2 = centre(liveA);
    fireTouch(window, canvas, "touchstart", [{ id: 8, x: c2.x, y: c2.y }]);
    await wait(60);
    assert.equal(liveA.isActive, true, "controls stopped responding after a rotation");
    fireTouch(window, canvas, "touchend", [{ id: 8, x: c2.x, y: c2.y }]);
    await wait(60);
    assert.equal(liveA.isActive, false, "release after rotation left the control stuck");

    assert.deepEqual(fatalErrors(errors), [], `rotation threw: ${errors[0]}`);
});

setTimeout(() => process.exit(0), 40000);
