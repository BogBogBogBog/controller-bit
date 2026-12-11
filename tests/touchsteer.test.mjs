/*
 * REAL-LOOP touch joystick test.
 *
 * User: "the joystick layout doesnt work just for the touch stick tho".
 * Layout 9 has TWO joysticks ("left" = X-locked, "right" = Y-locked). Both
 * flow through the same touch -> MES_DPAD converter in main.js, which used to
 * keep ONE module-level sector for every stick - so pushing the second one
 * released the first.
 *
 * Boots the real bundle, drives independent touch pointers per joystick, and
 * records the bytes reaching the robot. The shared harness supplies the two
 * things that make the assertions real: a GATT characteristic that serialises
 * writes like Chrome, and honest canvas hit-testing (a ctx that always misses
 * would make every touch silently hit nothing).
 */
import "./helpers/dom-stub.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { boot, names, wait } from "./helpers/harness.mjs";
import { fireTouch, centre } from "./helpers/fake-canvas.mjs";

/** Push a stick to an offset and hold it long enough to clear the hysteresis
 * (the app needs 2 consecutive move frames in a new sector). */
async function push(window, canvas, id, from, to, frames = 4) {
    fireTouch(window, canvas, "touchstart", [{ id, x: from.x, y: from.y }]);
    for (let i = 0; i < frames; i++) {
        fireTouch(window, canvas, "touchmove", [{ id, x: to.x, y: to.y }]);
        await wait(20);
    }
    await wait(60);
}

async function release(window, canvas, id, at) {
    fireTouch(window, canvas, "touchend", [{ id, x: at.x, y: at.y }]);
    await wait(150);
}

/** Every DOWN must be balanced by an UP: returns the stuck control indexes. */
function stuckControls(written) {
    const bal = {};
    for (const b of written) {
        const code = b[1];
        const idx = Math.ceil(code / 2);
        bal[idx] = (bal[idx] || 0) + (code % 2 === 1 ? 1 : -1);
        assert.ok(bal[idx] >= 0, `UP without DOWN for code ${code}: ${JSON.stringify(names(written))}`);
    }
    return Object.entries(bal).filter(([, v]) => v !== 0);
}

function layout9(window) {
    const gp = window.gamepad;
    gp.setGamepadLayout("9");
    const canvas = gp.stage.canvas;
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 400 });
    const left = gp.registeredElements.find((e) => e.id === "left");
    const right = gp.registeredElements.find((e) => e.id === "right");
    assert.ok(left, "left joystick missing from layout 9");
    assert.ok(right, "right joystick missing from layout 9");
    return { gp, canvas, left, right };
}

/** The stage draws on rAF; cR (the drawn radius) is only set by draw().
 * A touch needs real geometry, so let a couple of frames land first. */
async function drawn(window) {
    await wait(80);
    const el = window.gamepad.registeredElements.find((e) => e.id === "left");
    assert.ok(el && el.cR > 0, "joystick never drawn (cR=0) - no frame landed");
}

test("REAL LOOP: layout 9 - left joystick sends forward, right joystick sends right", async () => {
    const { window, ble, errors } = await boot();
    const ubit = window.ubit;
    assert.ok(ubit, "app did not boot");

    const { canvas, left, right } = layout9(window);
    await drawn(window);

    await ubit.searchDevice();
    assert.ok(ubit.isConnected(), "fake micro:bit did not connect");

    /* --- push LEFT stick UP (forward) --- */
    const l = centre(left);
    await push(window, canvas, 1, l, { x: l.x, y: l.y - 60 });
    await release(window, canvas, 1, { x: l.x, y: l.y - 60 });

    const afterLeft = names(ble.written);
    process.stdout.write(`\n[WIRE-9] after left-up: ${afterLeft.join(" ")}\n`);
    assert.ok(afterLeft.includes("A↓"), `left stick up did not send forward (A↓): ${JSON.stringify(afterLeft)}`);
    assert.ok(afterLeft.includes("A↑"), `left stick up never released forward: ${JSON.stringify(afterLeft)}`);

    /* --- push RIGHT stick RIGHT --- */
    const before = ble.written.length;
    const r = centre(right);
    await push(window, canvas, 2, r, { x: r.x + 60, y: r.y });
    await release(window, canvas, 2, { x: r.x + 60, y: r.y });

    const afterRight = names(ble.written.slice(before));
    process.stdout.write(`[WIRE-9] after right-right: ${afterRight.join(" ")}\n`);
    assert.ok(afterRight.includes("D↓"), `right stick right did not send D↓: ${JSON.stringify(afterRight)}`);
    assert.ok(afterRight.includes("D↑"), `right stick right never released: ${JSON.stringify(afterRight)}`);

    assert.deepEqual(stuckControls(ble.written), [],
        `stuck control(s) wire=${JSON.stringify(names(ble.written))}`);
    const fatal = errors.filter((e) => /is not a function|Cannot read|undefined is not/.test(e));
    assert.deepEqual(fatal, [], `pipeline threw: ${fatal[0] || ""}`);
});

test("REAL LOOP: two sticks at once do not steal each other's sector", async () => {
    const { window, ble } = await boot();
    const ubit = window.ubit;

    const { canvas, left, right } = layout9(window);
    await drawn(window);
    await ubit.searchDevice();
    await wait(60);

    /* BOTH sticks held simultaneously: left pushed up, right pushed right.
     * Both directions must be held at the same time. */
    const l = centre(left), r = centre(right);
    fireTouch(window, canvas, "touchstart", [{ id: 1, x: l.x, y: l.y }]);
    fireTouch(window, canvas, "touchstart", [{ id: 2, x: r.x, y: r.y }]);
    for (let i = 0; i < 4; i++) {
        fireTouch(window, canvas, "touchmove", [{ id: 1, x: l.x, y: l.y - 60 }]);
        await wait(20);
    }
    await wait(80);
    for (let i = 0; i < 4; i++) {
        fireTouch(window, canvas, "touchmove", [{ id: 2, x: r.x + 60, y: r.y }]);
        await wait(20);
    }
    await wait(120);

    const wire = names(ble.written);
    process.stdout.write(`\n[WIRE-2STICK] ${wire.join(" ")}\n`);

    /* Both forward (A) and right (D) must currently be DOWN. */
    const lastOf = (downCode) => {
        for (let i = ble.written.length - 1; i >= 0; i--) {
            const c = ble.written[i][1];
            if (c === downCode || c === downCode + 1) { return c; }
        }
        return null;
    };
    assert.equal(lastOf(1), 1, `forward is not held while both sticks are pushed - wire=${JSON.stringify(wire)}`);
    assert.equal(lastOf(7), 7, `right is not held while both sticks are pushed - wire=${JSON.stringify(wire)}`);
});

setTimeout(() => process.exit(0), 45000);
