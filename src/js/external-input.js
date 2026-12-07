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
 * Semantics:
 *  - BUTTON_MAP is physicalIdx -> controlId, 1:1. Press -> DOWN, release -> UP.
 *  - DIRECTION_MAP is sector -> control ids; a diagonal fires both members.
 *  - capture mode (rebind): the next NEW physical press calls back with the
 *    physical index instead of driving the game.
 *  - disconnect: force UP for everything held (edge 6.3). Last event wins (2.26).
 */
import { getControlForButton, getDirectionControls } from "./bindings.js";

export function createExternalInput({ emit, setVisual, setStick, getBinding } = {}) {
    /* default resolvers: global active profile (single mode = v2.1.5) */
    const resolveButton = getBinding
        ? (physicalIdx) => getBinding("button", physicalIdx)
        : getControlForButton;
    const resolveSector = getBinding
        ? (sector) => getBinding("direction", sector) || []
        : getDirectionControls;
    const held = new Set();       // control ids currently held by controller
    let currentSector = null;     // stick sector currently applied
    let lastPhysicalDown = {};    // physical index -> bool snapshot
    let captureMode = false;
    let captureCallback = null;

    function fire(controlId, action) {
        if (action === "touchstart") { held.add(controlId); }
        else { held.delete(controlId); }
        emit(controlId, action);
        if (setVisual) { setVisual(controlId, action === "touchstart"); }
    }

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
            fire(controlId, now ? "touchstart" : "touchend");
        }
        lastPhysicalDown = Object.assign({}, physicalDown);
    }

    function handleStick(sample) {
        const newSector = sample.direction; // hysteresis-filtered (controller.js)
        if (newSector === currentSector) { return; }
        const oldControls = resolveSector(currentSector);
        const newControls = resolveSector(newSector);
        // leave the old sector first so a diagonal->cardinal move sends UP
        // for exactly the controls that stop being held (PLAN 4.6)
        for (const id of oldControls) {
            if (!newControls.includes(id)) { fire(id, "touchend"); }
        }
        for (const id of newControls) {
            if (!oldControls.includes(id)) { fire(id, "touchstart"); }
        }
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
            for (const id of [...held]) { fire(id, "touchend"); }
            if (currentSector) {
                for (const id of resolveSector(currentSector)) { fire(id, "touchend"); }
                currentSector = null;
            }
            lastPhysicalDown = {};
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
            return [...held];
        },
    };
}
