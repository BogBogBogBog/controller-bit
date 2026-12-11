/*
 * REAL-LOOP steering test.
 *
 * User (twice, still open): "when i use a external controller like xbox when i
 * steer from forward to forward right to right and back to forward again or
 * even other direction in same scenarios the forward will not work any more i
 * have to steer or press again" and "still bug make it silky smooth".
 *
 * Boots the REAL bundle (dist/app.js), feeds a fake gamepad through real
 * animation frames, and records the bytes that actually reach the robot via a
 * GATT characteristic that serialises writes the way Chrome does. A stuck
 * direction shows up as a DOWN whose matching UP never arrives.
 *
 * The shared harness is what makes this meaningful: the fake characteristic
 * REJECTS overlapping writes (so dropped events are visible), and the canvas
 * hit-tests honestly (so input paths are not silently bypassed).
 */
import "./helpers/dom-stub.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { boot, makePad, names, wait } from "./helpers/harness.mjs";

/* The exact gestures the user reported. Axes are maths orientation (y=-1 up). */
const GESTURES = {
    "up -> upright -> right -> up (reported)": [
        { axes: [0, -1], hold: 8 },
        { axes: [0.7, -0.7], hold: 8 },
        { axes: [1, 0], hold: 8 },
        { axes: [0, -1], hold: 12 },
    ],
    "up -> upleft -> left -> up": [
        { axes: [0, -1], hold: 8 },
        { axes: [-0.7, -0.7], hold: 8 },
        { axes: [-1, 0], hold: 8 },
        { axes: [0, -1], hold: 12 },
    ],
    "rapid full circle back to up": [
        { axes: [0, -1], hold: 4 },
        { axes: [0.7, -0.7], hold: 4 },
        { axes: [1, 0], hold: 4 },
        { axes: [0.7, 0.7], hold: 4 },
        { axes: [0, 1], hold: 4 },
        { axes: [-0.7, 0.7], hold: 4 },
        { axes: [-1, 0], hold: 4 },
        { axes: [-0.7, -0.7], hold: 4 },
        { axes: [0, -1], hold: 12 },
    ],
};

const frames = (n) => wait(n * 16);

for (const [name, steps] of Object.entries(GESTURES)) {
    test(`REAL LOOP: external controller ${name}`, async () => {
        const pad = makePad();
        const { window, ble, errors } = await boot({ pads: [pad] });
        const ubit = window.ubit;
        assert.ok(ubit, "app did not boot");

        await ubit.searchDevice();
        assert.ok(ubit.isConnected(), "fake micro:bit did not connect");
        assert.ok(ubit.eventServiceAvailable, "EventService missing");

        /* drive the gesture frame by frame, exactly like a thumbstick */
        for (const step of steps) {
            pad.axes[0] = step.axes[0];
            pad.axes[1] = step.axes[1];
            await frames(step.hold);
        }
        /* release to centre */
        pad.axes[0] = 0; pad.axes[1] = 0;
        await frames(8);
        await wait(2500); // let the GATT queue drain

        const wire = names(ble.written);
        const detail = `wire=${JSON.stringify(wire)} rejects=${ble.rejects()}`;
        process.stdout.write(`\n[WIRE] ${name} -> ${wire.join(" ")}\n`);

        assert.equal(ble.rejects(), 0, `overlapping GATT writes rejected: ${detail}`);

        /* Invariant: every DOWN must be matched by an UP. A stuck direction is
         * the reported bug - the robot believes a button is still held. */
        const downCount = {};
        for (const b of ble.written) {
            const code = b[1];
            const isDown = code % 2 === 1;  // odd codes are DOWN in MES_DPAD 1..16
            const idx = Math.ceil(code / 2); // 1|2 -> A, 3|4 -> B, ...
            downCount[idx] = (downCount[idx] || 0) + (isDown ? 1 : -1);
            assert.ok(downCount[idx] >= 0, `UP without DOWN for code ${code}: ${detail}`);
        }
        const stuck = Object.entries(downCount).filter(([, v]) => v !== 0);
        assert.deepEqual(stuck, [], `STUCK CONTROL(S) left DOWN after release: ${JSON.stringify(stuck)} ${detail}`);

        /* The last real event for "forward" must be the release (the reported
         * "forward stops working" symptom). */
        const lastA = [...ble.written].reverse().find((b) => b[1] === 1 || b[1] === 2);
        assert.ok(lastA, `forward never sent at all: ${detail}`);
        assert.equal(lastA[1], 2, `final A state wrong - expected the release: ${detail}`);

        const fatal = errors.filter((e) => /is not a function|Cannot read|undefined is not/.test(e));
        assert.deepEqual(fatal, [], `pipeline threw: ${fatal[0] || ""}`);
    });
}

setTimeout(() => process.exit(0), 60000);
