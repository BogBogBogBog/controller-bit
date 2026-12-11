/*
 * Translates controller poll samples into the app's touch-event shape.
 * See PLAN.md 4.6 (rev 2: uses bindings v2 API). DOM-free.
 *
 * Events emitted: { id: <BLE control id like "A"|"3">, action: "touchstart"|"touchend" }
 *
 * Multi-robot (PLAN §4.6): accepts an optional `getBinding(kind, key)`
 * injection so each slot resolves bindings from ITS OWN profile. Defaults
 * preserve v2.1.5 behaviour (global active profile) - single mode unchanged.
 *
 * OWNERSHIP (the "forward stops working until I steer again" bug)
 * Several sources can hold the SAME control at once: the pad's stick
 * (up -> A), the pad's face button (button 0 -> A) and the on-screen touch.
 * A flat Set of held ids cannot express that: whichever source released
 * FIRST sent the UP while the other was still physically held, so the robot
 * thought the button was gone - and two sources pressing "A" sent a
 * duplicate DOWN. control-state.js keeps the reference counts and emits
 * exactly one DOWN on the 0 -> 1 transition and one UP on the 1 -> 0 one.
 * This module never diffs events itself; it only presses/releases the
 * source it owns.
 *
 * Semantics:
 *  - BUTTON_MAP is physicalIdx -> controlId, 1:1. Press -> DOWN, release -> UP.
 *  - DIRECTION_MAP is sector -> control ids; a diagonal fires both members.
 *  - capture mode (rebind): the next NEW physical press calls back with the
 *    physical index instead of driving the game.
 *  - disconnect: force UP for everything held (edge 6.3). Last event wins (2.26).
 */
import { getControlForButton, getDirectionControls } from "./bindings.js";
import { createControlState } from "./control-state.js";

/* Stable source ids: one per input kind, so a control held by two of them
 * survives whichever one releases first. */
export const SOURCE_BUTTON = "button";
export const SOURCE_STICK = "stick";
export const SOURCE_TOUCH = "touch";

export function createExternalInput({ emit, setVisual, setStick, getBinding } = {}) {
    /* default resolvers: global active profile (single mode = v2.1.5) */
    const resolveButton = getBinding
        ? (physicalIdx) => getBinding("button", physicalIdx)
        : getControlForButton;
    const resolveSector = getBinding
        ? (sector) => getBinding("direction", sector) || []
        : getDirectionControls;

    /* one state machine per input instance: multi-robot slots must not share */
    const state = createControlState();
    /* the single place a real transition turns into a BLE event + a visual */
    state.onChange((controlId, isDown) => {
        if (emit) { emit(controlId, isDown ? "touchstart" : "touchend"); }
        if (setVisual) { setVisual(controlId, isDown); }
    });

    let currentSector = null;     // stick sector currently applied
    let lastPhysicalDown = {};    // physical index -> bool snapshot
    let captureMode = false;
    let captureCallback = null;

    function handleButtons(physicalDown) {
        const indices = new Set([
            ...Object.keys(lastPhysicalDown),
            ...Object.keys(physicalDown),
        ]);

        // capture mode: first newly-pressed physical button binds (edge 6.5)
        if (captureMode && captureCallback) {
            for (const idx of indices) {
                if (physicalDown[idx] && !lastPhysicalDown[idx]) {
                    const cb = captureCallback;
                    exitCapture();
                    cb(Number(idx));
                    lastPhysicalDown = Object.assign({}, physicalDown);
                    return;
                }
            }
        }

        for (const idx of indices) {
            const now = !!physicalDown[idx];
            const before = !!lastPhysicalDown[idx];
            if (now === before) { continue; }
            const controlId = resolveButton(Number(idx));
            if (!controlId) { continue; }
            // press/release are idempotent: if the stick already holds this
            // control the state emits nothing and the DOWN stays singular.
            if (now) { state.press(SOURCE_BUTTON, controlId); }
            else { state.release(SOURCE_BUTTON, controlId); }
        }
        lastPhysicalDown = Object.assign({}, physicalDown);
    }

    function handleStick(sample) {
        const newSector = sample.direction; // hysteresis-filtered (controller.js)
        if (newSector === currentSector) { return; }
        const oldControls = resolveSector(currentSector);
        const newControls = resolveSector(newSector);
        // Leave the old sector first so a diagonal->cardinal move drops the
        // controls that stop being held (PLAN 4.6). The state decides whether
        // that is a real UP - a button still holding the same control keeps
        // it down.
        for (const id of oldControls) {
            if (!newControls.includes(id)) { state.release(SOURCE_STICK, id); }
        }
        for (const id of newControls) { state.press(SOURCE_STICK, id); }
        currentSector = newSector;
        if (setStick) { setStick(newSector); }
    }

    function exitCapture() {
        captureMode = false;
        captureCallback = null;
    }

    return {
        /** Feed one poll sample from controller.js. */
        sample(s) {
            if (!s) { return; }
            handleButtons(s.physicalDown || {});
            handleStick(s);
        },

        /** Force-release everything the controller holds (edge 6.3). */
        releaseAll() {
            /* drops every source at once, so each still-held control emits
             * exactly one UP and nothing is left stuck */
            state.releaseAll();
            currentSector = null;
            lastPhysicalDown = {};
        },

        /** On-screen control touched: press as the "touch" source. */
        touchDown(controlId) {
            state.press(SOURCE_TOUCH, controlId);
        },

        /** On-screen control released: drop only the "touch" source. */
        touchUp(controlId) {
            state.release(SOURCE_TOUCH, controlId);
        },

        /** Is this control down for ANY source? (on-screen visual re-assert) */
        isDown(controlId) {
            return state.isDown(controlId);
        },

        /** Capture mode: next newly-pressed physical button calls cb(index). */
        beginCapture(cb) {
            captureMode = true;
            captureCallback = cb;
        },

        exitCapture,

        isCapturing() {
            return captureMode;
        },

        /** For tests/debugging. */
        heldControls() {
            return state.downs();
        },

        /** Which sources hold a control (for tests/debugging). */
        holdersOf(controlId) {
            return state.holdersOf(controlId);
        },
    };
}
