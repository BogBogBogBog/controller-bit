/*
 * Translates controller poll samples into the app's touch-event shape.
 * See PLAN.md 4.6. DOM-free; the host provides callbacks.
 *
 * Events emitted (to both sinks configured in attach()):
 *   { id: <control id like "A"|"3">, action: "touchstart"|"touchend" }
 *
 * Semantics:
 *  - single binding [X]: DOWN on press, UP on release
 *  - combo [X,Y]: DOWN only when ALL held, UP when ANY released (PLAN 2.14)
 *  - stick sector change: UP for the old sector's set, DOWN for the new
 *  - disconnect: force UP for everything the controller held (edge 6.3)
 *  - last event wins; no reference counting (PLAN 2.26)
 */
import { getBindings } from "./bindings.js";

export function createExternalInput({ emit, setVisual, setStick }) {
    const held = new Set();       // control ids currently held by controller
    let currentSector = null;     // stick sector currently applied
    let lastPhysicalDown = {};    // physical index -> bool snapshot
    let captureMode = false;      // set while user is rebinding (edge 6.5)
    let captureCallback = null;

    function fire(controlId, action) {
        if (action === "touchstart") { held.add(controlId); }
        else { held.delete(controlId); }
        emit(controlId, action);
        if (setVisual) { setVisual(controlId, action === "touchstart"); }
    }

    function applyBindingSet(controlIds, action) {
        for (const id of controlIds) { fire(id, action); }
    }

    function sectorControls(sector) {
        if (!sector) { return []; }
        return getBindings()[`dir:${sector}`] || [];
    }

    function handleButtons(physicalDown) {
        const bindings = getBindings();
        const physicalIndices = new Set([
            ...Object.keys(lastPhysicalDown),
            ...Object.keys(physicalDown),
        ]);

        // capture mode: first newly-pressed physical button binds (edge 6.5)
        if (captureMode && captureCallback) {
            for (const idx of physicalIndices) {
                if (physicalDown[idx] && !lastPhysicalDown[idx]) {
                    const cb = captureCallback;
                    exitCapture();
                    cb(Number(idx));
                    lastPhysicalDown = Object.assign({}, physicalDown);
                    return;
                }
            }
        }

        for (const [rowKey, controlIds] of Object.entries(bindings)) {
            if (!rowKey.startsWith("btn:")) { continue; }
            const idx = Number(rowKey.slice(4));
            const now = !!physicalDown[idx];
            const before = !!lastPhysicalDown[idx];
            if (now === before) { continue; }
            if (now) {
                // DOWN: single -> fire; combo -> only when all members down
                const allDown = controlIds.length <= 1 ||
                    controlIds.every((_, _i) => true) && controlIds.length === 1 ||
                    comboFullyDown(bindings, physicalDown, controlIds);
                if (allDown) { applyBindingSet(controlIds, "touchstart"); }
            } else {
                // UP: any release fires the whole set (PLAN edge 6.6)
                applyBindingSet(controlIds, "touchend");
            }
        }
        lastPhysicalDown = Object.assign({}, physicalDown);
    }

    function comboFullyDown(bindings, physicalDown, controlIds) {
        // For a combo to fire DOWN, every physical row that lists any of the
        // combo members must be pressed. With 1:1 default rows this reduces
        // to "all rows pressed". Implementation: all rows currently bound to
        // any of these control ids are down.
        for (const [rowKey, ids] of Object.entries(bindings)) {
            if (!rowKey.startsWith("btn:")) { continue; }
            if (ids.some(id => controlIds.includes(id))) {
                const idx = Number(rowKey.slice(4));
                if (!physicalDown[idx]) { return false; }
            }
        }
        return true;
    }

    function handleStick(sample) {
        const newSector = sample.direction; // hysteresis-filtered (controller.js)
        if (newSector === currentSector) { return; }
        // leave the old sector first so a diagonal->cardinal move sends UP
        // for exactly the controls that stop being held (PLAN 4.6)
        const oldControls = sectorControls(currentSector);
        const newControls = sectorControls(newSector);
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
        /**
         * Feed one poll sample from controller.js.
         */
        sample(s) {
            if (!s) { return; }
            handleButtons(s.physicalDown || {});
            handleStick(s);
        },

        /**
         * Force-release everything the controller holds (edge 6.3).
         */
        releaseAll() {
            for (const id of [...held]) { fire(id, "touchend"); }
            if (currentSector) {
                for (const id of sectorControls(currentSector)) { fire(id, "touchend"); }
                currentSector = null;
            }
            lastPhysicalDown = {};
        },

        /**
         * Capture mode: the next newly-pressed physical button calls cb(index)
         * instead of driving the game (edge 6.5).
         */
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
