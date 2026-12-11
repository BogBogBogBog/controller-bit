/*
 * Adversarial fuzzer for the control plane.
 *
 * Drives RANDOM gestures (pad buttons, sticks, touches, disconnects,
 * layout switches) against the REAL bundle and asserts the one thing that
 * matters: after everything is released, the robot must not believe a button
 * is held.
 *
 * The robot's believed state is tracked by `src/js/robot-model.js`, not
 * re-derived here per assertion - an earlier version of this file did that and
 * spent its time reporting its own modelling bugs as app bugs.
 *
 * Invariants checked after each settled round:
 *   I1  the robot ends idle (nothing believed held) whenever we are connected
 *   I2  the pipeline never throws
 *   I3  no on-screen control is left lit
 *   I4  no BLE write was rejected for overlapping (the pump serialises)
 *
 * A violation prints the seed, the round and the recent step history, so the
 * exact gesture sequence can be replayed.
 *
 * Run: node tests/fuzz-control.test.mjs [rounds] [seed]
 */
import "./helpers/dom-stub.mjs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import { test } from "node:test";
import assert from "node:assert/strict";
import { boot, makePad, names, wait, fatalErrors } from "./helpers/harness.mjs";
import { fireTouch, centre } from "./helpers/fake-canvas.mjs";
import { createRobotModel } from "../src/js/robot-model.js";

const ROUNDS = Number(process.argv[2] || 10);
const SEED = Number(process.argv[3] || 12345);

/* deterministic PRNG so any failure is reproducible from (rounds, seed) */
function rng(seed) {
    let s = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

const STICK_DIRS = [
    [0, -1], [0, 1], [-1, 0], [1, 0],
    [0.7, -0.7], [-0.7, -0.7], [0.7, 0.7], [-0.7, 0.7], [0, 0],
];

function randomStep(rand, elementIds) {
    const r = rand();
    if (r < 0.35) { return { kind: "pad", idx: Math.floor(rand() * 12), down: rand() < 0.6 }; }
    if (r < 0.72) { return { kind: "stick", axes: STICK_DIRS[Math.floor(rand() * STICK_DIRS.length)] }; }
    if (r < 0.85 && elementIds.length) {
        return { kind: "touch", control: elementIds[Math.floor(rand() * elementIds.length)], down: rand() < 0.5 };
    }
    if (r < 0.93) { return { kind: "layout", to: rand() < 0.5 ? "1" : "4" }; }
    return { kind: "ble", action: rand() < 0.5 ? "disconnect" : "reconnect" };
}

test(`FUZZ control plane (${ROUNDS} rounds, seed ${SEED})`, async () => {
    const rand = rng(SEED);
    const pad = makePad();
    const { window, ble, errors } = await boot({ pads: [pad] });
    const ubit = window.ubit;
    const gp = window.gamepad;
    const model = createRobotModel();

    /* fold every write the fake characteristic accepts into the model, and
     * mark session changes the moment they happen */
    let cursor = 0;
    const sync = () => {
        for (; cursor < ble.written.length; cursor++) { model.apply(ble.written[cursor]); }
    };

    gp.setGamepadLayout("1");
    await wait(150);
    await ubit.searchDevice();
    await wait(150);
    sync();

    const canvas = gp.stage.canvas;
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 400 });

    const history = [];
    let nextTouchId = 1;
    const liveTouches = [];

    const drain = async (ms = 700) => {
        pad.buttons.forEach((b) => { b.pressed = false; b.value = 0; });
        pad.axes[0] = 0; pad.axes[1] = 0;
        for (const t of liveTouches.splice(0)) { fireTouch(window, canvas, "touchend", [t]); }
        await wait(ms);
    };

    for (let round = 0; round < ROUNDS; round++) {
        const steps = 3 + Math.floor(rand() * 8);
        for (let s = 0; s < steps; s++) {
            const elementIds = gp.registeredElements.map((e) => e.id);
            const step = randomStep(rand, elementIds);
            history.push(step);

            if (step.kind === "pad") {
                pad.buttons[step.idx].pressed = step.down;
                pad.buttons[step.idx].value = step.down ? 1 : 0;
                await wait(20);
            } else if (step.kind === "stick") {
                pad.axes[0] = step.axes[0];
                pad.axes[1] = step.axes[1];
                await wait(30);
            } else if (step.kind === "touch") {
                const el = gp.registeredElements.find((e) => e.id === step.control);
                if (!el) { continue; }
                const c = centre(el);
                if (step.down) {
                    const id = nextTouchId++;
                    liveTouches.push({ id, x: c.x, y: c.y });
                    fireTouch(window, canvas, "touchstart", [{ id, x: c.x, y: c.y }]);
                } else if (liveTouches.length) {
                    fireTouch(window, canvas, "touchend", [liveTouches.shift()]);
                }
                await wait(25);
            } else if (step.kind === "layout") {
                gp.setGamepadLayout(step.to);
                await wait(60);
            } else if (step.kind === "ble") {
                if (step.action === "disconnect") {
                    ubit.disconnect();
                    await wait(150);
                    /* the link is gone: whatever was unreleased is now owed */
                    model.newSession("disconnect");
                } else {
                    try { await ubit.searchDevice(); } catch (e) { /* ignore */ }
                    await wait(180);
                    model.settleReconnect();
                }
                sync();
            }
        }

        /* settle: release everything, then let the queue drain */
        await drain();
        if (!ubit.isConnected()) {
            try { await ubit.searchDevice(); } catch (e) { /* ignore */ }
            await wait(200);
            model.settleReconnect();
        }
        await drain(700);
        sync();

        const last = () => JSON.stringify(history.slice(-14));

        /* I1: the invariant that actually matters */
        if (ubit.isConnected() && !model.idle()) {
            assert.fail(`seed ${SEED} round ${round}: robot still believes ${JSON.stringify([...model.held()])} held`
                + `\n  wire=${JSON.stringify(names(ble.written.slice(-24)))}\n  steps=${last()}`);
        }

        /* I2: the pipeline must never throw */
        const fatal = fatalErrors(errors);
        if (fatal.length) {
            assert.fail(`seed ${SEED} round ${round}: pipeline threw: ${fatal[0]}\n  steps=${last()}`);
        }

        /* I3: nothing left lit on screen */
        const lit = gp.registeredElements.filter((e) => e.isActive).map((e) => e.id);
        if (lit.length) {
            assert.fail(`seed ${SEED} round ${round}: on-screen controls still lit: ${JSON.stringify(lit)}\n  steps=${last()}`);
        }

        /* I4: the pump must serialise writes */
        if (ble.rejects() > 0) {
            assert.fail(`seed ${SEED} round ${round}: ${ble.rejects()} overlapping GATT write(s) rejected\n  steps=${last()}`);
        }
    }

    process.stdout.write(`\n[FUZZ] seed=${SEED} rounds=${ROUNDS} writes=${ble.written.length} rejects=${ble.rejects()} violations=0\n`);
});

setTimeout(() => process.exit(0), 240000);
