/*
 * Single source of truth for control -> MES event codes and physical
 * controller bindings. See PLAN.md 4.4. Pure data + localStorage; no DOM.
 *
 * CONTROL_CODES: what each on-screen control SENDS. Fixed by the micro:bit
 * MES_DPAD protocol (microbit-dal MESEvents.h; values cross-checked against
 * upstream uBit.js:26-44). Identity mapping by design so on-screen labels
 * always match what is sent (PLAN 2.23) - labels render from here.
 *
 * DEFAULT_BINDINGS: which PHYSICAL controller inputs drive which controls.
 * Row keys: "btn:<index>" (W3C standard mapping buttons 0..7) and
 * "dir:<sector>" (8 stick directions). Values: array of control ids -
 * one entry = single binding, multiple entries = combo (all must be held
 * for DOWN, any release fires UP; PLAN 2.14, edge 6.6).
 *
 * Note on defaults (PLAN 2.22): layout 4's four on-screen buttons are ids
 * 1/2/3/4 and the joystick sectors default to A/B/C/D, so nothing collides
 * out of the box.
 */

/* Matches uBit.js MESEvents exactly - keep in sync. */
export const CONTROL_CODES = {
    "A": { down: 1, up: 2 },
    "B": { down: 3, up: 4 },
    "C": { down: 5, up: 6 },
    "D": { down: 7, up: 8 },
    "1": { down: 9, up: 10 },
    "2": { down: 11, up: 12 },
    "3": { down: 13, up: 14 },
    "4": { down: 15, up: 16 },
};

export const CONTROL_IDS = Object.keys(CONTROL_CODES);

export const DEFAULT_BINDINGS = {
    "btn:0": ["A"],   // standard mapping: 0=A(bottom), 1=B(right),
    "btn:1": ["B"],   // 2=X(left), 3=Y(top), 4=LB, 5=RB, 6=LT, 7=RT
    "btn:2": ["C"],
    "btn:3": ["D"],
    "btn:4": ["1"],
    "btn:5": ["2"],
    "btn:6": ["3"],
    "btn:7": ["4"],
    "dir:up": ["A"],
    "dir:down": ["B"],
    "dir:left": ["C"],
    "dir:right": ["D"],
    "dir:upleft": ["A", "C"],
    "dir:upright": ["A", "D"],
    "dir:downleft": ["B", "C"],
    "dir:downright": ["B", "D"],
};

export const DIRECTION_ROWS = [
    "dir:up", "dir:down", "dir:left", "dir:right",
    "dir:upleft", "dir:upright", "dir:downleft", "dir:downright",
];

export const BUTTON_ROWS = [
    "btn:0", "btn:1", "btn:2", "btn:3", "btn:4", "btn:5", "btn:6", "btn:7",
];

const STORAGE_KEY = "controllerBindings";

/* ------------------------------------------------------------------ state */

let bindings = null;
const listeners = [];

function load() {
    if (bindings) { return bindings; }
    try {
        const raw = (typeof localStorage !== "undefined") ? localStorage.getItem(STORAGE_KEY) : null;
        if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === "object") {
                // merge over defaults so new rows added in later versions exist
                bindings = Object.assign({}, DEFAULT_BINDINGS, parsed);
                return bindings;
            }
        }
    } catch (e) {
        // corrupt JSON -> fall through to defaults (PLAN edge 6.10)
    }
    bindings = Object.assign({}, DEFAULT_BINDINGS);
    return bindings;
}

function save() {
    try {
        if (typeof localStorage !== "undefined") {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(bindings));
        }
    } catch (e) {
        // localStorage unavailable (private mode); session-only (PLAN edge 6.9)
    }
}

/* -------------------------------------------------------------------- api */

export function getBindings() {
    return Object.assign({}, load());
}

export function getBinding(rowKey) {
    return (load()[rowKey] || []).slice();
}

/**
 * Set the control ids bound to a physical row.
 * @param {string} rowKey e.g. "btn:0" or "dir:upleft"
 * @param {string[]} controlIds e.g. ["A"] or ["A","C"]; empty array clears
 */
export function setBinding(rowKey, controlIds) {
    const valid = controlIds.filter(id => CONTROL_CODES.hasOwnProperty(id));
    load()[rowKey] = valid;
    save();
    for (const cb of listeners) { cb(rowKey, valid); }
}

export function resetBindings() {
    bindings = Object.assign({}, DEFAULT_BINDINGS);
    save();
    for (const cb of listeners) { cb("*", null); }
}

export function onChange(cb) {
    listeners.push(cb);
}

/* Human-readable labels for the remap UI. */
export function rowLabel(rowKey) {
    if (rowKey.startsWith("btn:")) {
        const names = {
            0: "Button 0 (A / bottom)",
            1: "Button 1 (B / right)",
            2: "Button 2 (X / left)",
            3: "Button 3 (Y / top)",
            4: "Button 4 (LB)",
            5: "Button 5 (RB)",
            6: "Button 6 (LT)",
            7: "Button 7 (RT)",
        };
        return names[rowKey.slice(4)] || `Button ${rowKey.slice(4)}`;
    }
    if (rowKey.startsWith("dir:")) {
        const names = {
            up: "Stick up", down: "Stick down", left: "Stick left", right: "Stick right",
            upleft: "Stick up-left", upright: "Stick up-right",
            downleft: "Stick down-left", downright: "Stick down-right",
        };
        return names[rowKey.slice(4)] || rowKey;
    }
    return rowKey;
}

/** "A", "1", or "A + C" for combos. */
export function bindingLabel(controlIds) {
    return (controlIds || []).join(" + ") || "—";
}
