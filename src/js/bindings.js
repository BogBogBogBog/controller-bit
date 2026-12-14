/*
 * Single source of truth for control -> MES event codes and the physical
 * controller bindings. See PLAN.md 4.4 (rev 2). Pure data + localStorage.
 *
 * The v1 model (rows keyed by physical button, values = control ids) was
 * inverted and confusing: rebind captured a physical index and stored it as
 * a control id. The v2 model matches how users think:
 *
 *   CONTROL_CODES      what each micro:bit BLE button SENDS (fixed by the
 *                      MES_DPAD protocol; labels render from these so labels
 *                      never lie - PLAN 2.23)
 *   BUTTON_MAP         physical controller button index -> BLE control id
 *                      ("which pad button sends micro:bit A?")
 *   DIRECTION_MAP      stick sector -> BLE control ids fired (a diagonal
 *                      fires both members at once - PLAN 2.20)
 *
 * Bindings persist as JSON in localStorage["controllerBindingsV2"].
 */

/* Matches uBit.js MESEvents exactly - keep in sync. */
/* Protocol letter -> display alias, matching layouts.js by position:
 * A/1 up, B/2 down, C/3 left, D/4 right. Display only. */
export const ALIAS_BY_CONTROL = {
    "A": "▲", "B": "▼", "C": "◀", "D": "▶",
    "1": "C", "2": "D", "3": "E", "4": "F",
};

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

/* Explicit order, NOT Object.keys().
 * JS puts integer-like keys first regardless of declaration order, so
 * Object.keys(CONTROL_CODES) yields ["1","2","3","4","A","B","C","D"] and the
 * settings table listed the number pad before the d-pad. The firmware and the
 * physical pad both read A-D first, so the UI must too. */
export const CONTROL_IDS = ["A", "B", "C", "D", "1", "2", "3", "4"];

/* Default: physical button 0 (pad A/bottom) sends micro:bit A, and so on
 * across the standard mapping's face buttons; LB/RB/LT/RT send 1-4.
 * D-pad (12-15) mirrors the stick sectors so pads whose D-pad is the primary
 * input (many Android BT pads, hat-axis devices) work out of the box. */
export const DEFAULT_BUTTON_MAP = {
    "0": "A",   // pad A (bottom)      -> micro:bit A
    "1": "B",   // pad B (right)       -> micro:bit B
    "2": "C",   // pad X (left)        -> micro:bit C
    "3": "D",   // pad Y (top)         -> micro:bit D
    "4": "1",   // pad LB              -> micro:bit 1
    "5": "2",   // pad RB              -> micro:bit 2
    "6": "3",   // pad LT              -> micro:bit 3
    "7": "4",   // pad RT              -> micro:bit 4
    "12": "A",  // pad D-pad up        -> micro:bit A (same as stick up)
    "13": "B",  // pad D-pad down      -> micro:bit B (same as stick down)
    "14": "C",  // pad D-pad left      -> micro:bit C (same as stick left)
    "15": "D",  // pad D-pad right     -> micro:bit D (same as stick right)
};

/* Stick sectors fire the same BLE buttons the on-screen d-pad does. */
export const DEFAULT_DIRECTION_MAP = {
    "up": ["A"],
    "down": ["B"],
    "left": ["C"],
    "right": ["D"],
    "upleft": ["A", "C"],
    "upright": ["A", "D"],
    "downleft": ["B", "C"],
    "downright": ["B", "D"],
};

export const DIRECTION_ROWS = Object.keys(DEFAULT_DIRECTION_MAP);

const STORAGE_KEY = "controllerBindingsV2";

/* ------------------------------------------------------------------ state */

let state = null; // { buttons: {idxStr: controlId}, directions: {sector: [ids]} }
const listeners = [];

/**
 * One direction sector from stored data.
 *
 * Stored values are hostile: storage survives upgrades and is editable in
 * DevTools, so `directions` can hold anything. A non-array here used to reach
 * `.slice()` on the next stick sample and throw every frame, which killed the
 * whole joystick - not just that sector. Anything unusable falls back to the
 * documented default for that sector.
 */
function sanitiseDirections(raw) {
    const out = Object.assign({}, DEFAULT_DIRECTION_MAP);
    if (!raw || typeof raw !== "object") { return out; }
    for (const [sector, value] of Object.entries(raw)) {
        if (!Array.isArray(value)) { continue; }            // keep the default
        out[sector] = value.filter((id) => CONTROL_CODES.hasOwnProperty(id));
    }
    return out;
}

/** One physical-button -> control map from stored data (same reasoning). */
function sanitiseButtons(raw) {
    const out = Object.assign({}, DEFAULT_BUTTON_MAP);
    if (!raw || typeof raw !== "object") { return out; }
    for (const [idx, control] of Object.entries(raw)) {
        if (typeof control !== "string") { continue; }      // keep the default
        if (!CONTROL_CODES.hasOwnProperty(control)) { continue; }
        out[idx] = control;
    }
    return out;
}

function load() {
    if (state) { return state; }
    try {
        const raw = (typeof localStorage !== "undefined") ? localStorage.getItem(STORAGE_KEY) : null;
        if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === "object"
                && parsed.buttons && typeof parsed.buttons === "object"
                && parsed.directions && typeof parsed.directions === "object") {
                state = {
                    buttons: sanitiseButtons(parsed.buttons),
                    directions: sanitiseDirections(parsed.directions),
                };
                /* If we rejected anything, write the repaired form back.
                 * Otherwise the corruption stays in storage and every reload
                 * starts from the same broken value. */
                if (JSON.stringify(state) !== JSON.stringify({
                    buttons: parsed.buttons, directions: parsed.directions,
                })) {
                    save();
                }
                return state;
            }
        }
    } catch (e) {
        // corrupt JSON -> fall through to defaults (PLAN edge 6.10)
    }
    state = {
        buttons: Object.assign({}, DEFAULT_BUTTON_MAP),
        directions: Object.assign({}, DEFAULT_DIRECTION_MAP),
    };
    return state;
}

function save() {
    try {
        if (typeof localStorage !== "undefined") {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        }
    } catch (e) {
        // localStorage unavailable (private mode); session-only (PLAN edge 6.9)
    }
}

function changed() {
    for (const cb of listeners) { cb(); }
}

/* ------------------------------------------------ profile-backed editing */
/*
 * In single mode these tables edit the one global binding set (load()/save()).
 * In Multi-Robot mode each robot owns a PROFILE, so the Bindings pane must edit
 * the profile of whichever robot the user is configuring - otherwise the pane
 * silently edits a global set nothing is reading, which is exactly the bug the
 * user reported as "bindings disappear in multi mode".
 *
 * The delegation is a single optional hook rather than a second binding system:
 * setProfileTarget(hooks) points the table helpers at a profile; setProfileTarget(null)
 * restores single-mode behaviour. Runtime input never goes through here - the
 * slots resolve their own profiles via external-input - so this only affects
 * what the settings pane reads and writes.
 */
let profileTarget = null;

/**
 * @param {{getButtons:Function, setButton:Function, getDirections:Function,
 *          setDirections:Function, label:()=>string}|null} hooks
 */
export function setProfileTarget(hooks) {
    profileTarget = hooks;
    changed();
}

export function getProfileTargetLabel() {
    return profileTarget && typeof profileTarget.label === "function" ? profileTarget.label() : null;
}

/** The button map the settings pane should display. */
export function getEditableButtonMap() {
    return profileTarget ? Object.assign({}, profileTarget.getButtons()) : getButtonMap();
}

/** Which physical index currently drives `controlId`, in the editable target. */
export function getEditableButtonForControl(controlId) {
    const buttons = profileTarget ? profileTarget.getButtons() : load().buttons;
    for (const [idxStr, ctrl] of Object.entries(buttons)) {
        if (ctrl === controlId) { return Number(idxStr); }
    }
    return null;
}

/** Bind a control in whichever set the pane is editing. */
export function setEditableButtonBinding(controlId, physicalIdx) {
    if (!CONTROL_CODES.hasOwnProperty(controlId)) { return; }
    if (profileTarget) {
        profileTarget.setButton(controlId, physicalIdx);
        changed();
        return;
    }
    setButtonBinding(controlId, physicalIdx);
}

/* -------------------------------------------------------------------- api */

/** Copy of the physical->control map. Keys are physical index strings. */
export function getButtonMap() {
    return Object.assign({}, load().buttons);
}

/** Which control id a physical button currently sends (or null). */
export function getControlForButton(physicalIdx) {
    return load().buttons[String(physicalIdx)] || null;
}

/** Which physical index currently drives a control (or null). */
export function getButtonForControl(controlId) {
    const { buttons } = load();
    for (const [idxStr, ctrl] of Object.entries(buttons)) {
        if (ctrl === controlId) { return Number(idxStr); }
    }
    return null;
}

/**
 * Bind a physical controller button to a micro:bit button. Enforces
 * 1:1 for buttons: any other physical button bound to this control is
 * cleared first (one pad button per BLE button).
 * @param {string} controlId "A".."D"|"1".."4"
 * @param {number} physicalIdx
 */
export function setButtonBinding(controlId, physicalIdx) {
    if (!CONTROL_CODES.hasOwnProperty(controlId)) { return; }
    const { buttons } = load();
    // clear other physical buttons bound to this control
    for (const [idxStr, ctrl] of Object.entries(buttons)) {
        if (ctrl === controlId && Number(idxStr) !== physicalIdx) {
            delete buttons[idxStr];
        }
    }
    buttons[String(physicalIdx)] = controlId;
    save();
    changed();
}

/** Copy of the sector->controls map. */
export function getDirectionMap() {
    const out = {};
    for (const [k, v] of Object.entries(load().directions)) { out[k] = v.slice(); }
    return out;
}

/** Control ids fired by a stick sector (empty array at centre/unknown). */
export function getDirectionControls(sector) {
    return (load().directions[sector] || []).slice();
}

/** Rebind a stick sector to fire different control ids. */
export function setDirectionControls(sector, controlIds) {
    const valid = controlIds.filter(id => CONTROL_CODES.hasOwnProperty(id));
    load().directions[sector] = valid;
    save();
    changed();
}

export function resetBindings() {
    state = {
        buttons: Object.assign({}, DEFAULT_BUTTON_MAP),
        directions: Object.assign({}, DEFAULT_DIRECTION_MAP),
    };
    save();
    changed();
}

export function onChange(cb) {
    listeners.push(cb);
}

/* ------------------------------------------------------------ labels */

/** Human label for a physical controller button, e.g. "Button 0 (pad A)". */
export function physicalLabel(physicalIdx) {
    const names = {
        0: "Button 0 (pad A / bottom)", 1: "Button 1 (pad B / right)",
        2: "Button 2 (pad X / left)", 3: "Button 3 (pad Y / top)",
        4: "Button 4 (LB)", 5: "Button 5 (RB)",
        6: "Button 6 (LT)", 7: "Button 7 (RT)",
    };
    return names[physicalIdx] || `Button ${physicalIdx}`;
}

/** Human label for a micro:bit button row, e.g. "Up (A)".
 *  Alias leads because that is what the stage shows; the protocol letter stays
 *  in parentheses so the row still maps to the firmware event name. */
export function controlLabel(controlId) {
    const alias = ALIAS_BY_CONTROL[controlId];
    return alias ? `${alias} (${controlId})` : `micro:bit ${controlId}`;
}

/** Human label for a stick sector, e.g. "Stick up-left". */
export function sectorLabel(sector) {
    const names = {
        up: "Stick up", down: "Stick down", left: "Stick left", right: "Stick right",
        upleft: "Stick up-left", upright: "Stick up-right",
        downleft: "Stick down-left", downright: "Stick down-right",
    };
    return names[sector] || sector;
}
