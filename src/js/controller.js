/*
 * Gamepad API layer for external controllers. See PLAN.md 4.5.
 *
 * Pure helpers (applyDeadzone, directionOf, swappedIndex, buttonLabel) are
 * DOM-free and unit-tested. The polling loop uses requestAnimationFrame in
 * the browser; tests drive the helpers directly.
 *
 * Semantics (PLAN 2.9, 2.16-2.20):
 *  - one controller at a time: first connected wins
 *  - Nintendo swap: relabels standard indices 0<->1, 2<->3
 *  - deadzone: radial (Math.hypot), strictly-inside-is-dead
 *  - directions: 8 sectors of 45 degrees, y axis inverted (screen coords),
 *    hysteresis: 2 consecutive polls in a new sector (or 10-degree overshoot
 *    past the boundary) before switching
 */
import { normalisePad } from "./pad-normalise.js";

/* W3C standard mapping display names. */
export const STANDARD_BUTTON_NAMES = {
    0: "A / bottom", 1: "B / right", 2: "X / left", 3: "Y / top",
    4: "LB", 5: "RB", 6: "LT", 7: "RT",
    8: "Back", 9: "Start", 10: "L-stick", 11: "R-stick",
    12: "D-pad up", 13: "D-pad down", 14: "D-pad left", 15: "D-pad right",
};

export function buttonLabel(index) {
    return STANDARD_BUTTON_NAMES.hasOwnProperty(index)
        ? `Button ${index} (${STANDARD_BUTTON_NAMES[index]})`
        : `Button ${index}`;
}

/* Nintendo pads physically swap A/B and X/Y versus Xbox/PlayStation.
 * Swapping indices 0<->1 and 2<->3 makes "the button labelled A on the pad"
 * report as index 1, so label-vs-position stays truthful for the user. */
export function swappedIndex(index, isNintendo) {
    if (!isNintendo) { return index; }
    if (index === 0) { return 1; }
    if (index === 1) { return 0; }
    if (index === 2) { return 3; }
    if (index === 3) { return 2; }
    return index;
}

/**
 * Radial deadzone. Strictly inside the radius -> centred (PLAN edge 6.21).
 * @returns {{x:number, y:number}}
 */
export function applyDeadzone(x, y, deadzone) {
    const mag = Math.hypot(x, y);
    if (mag < deadzone) { return { x: 0, y: 0 }; }
    return { x, y };
}

/* 8 sector names in atan2 order (y inverted: -y is up). */
export const DIRECTION_SECTORS = [
    "right", "upright", "up", "upleft", "left", "downleft", "down", "downright",
];

/**
 * Map a (deadzoned) stick vector to one of the 8 direction sector keys
 * ("up", "upleft", ... "downright") or null at centre.
 * Screen coordinates: y grows downward, so invert before atan2.
 */
export function directionOf(x, y, deadzone) {
    const d = applyDeadzone(x, y, deadzone);
    if (d.x === 0 && d.y === 0) { return null; }
    const angle = Math.atan2(-d.y, d.x); // -PI..PI, 0 = right, PI/2 = up
    // each sector spans 45deg, centred on multiples of 45deg starting at 0
    let sector = Math.round(angle / (Math.PI / 4));
    if (sector < 0) { sector += 8; }
    return DIRECTION_SECTORS[sector % 8];
}

/* ------------------------------------------------------------------ config */

const DEBOUNCE_KEY = "controllerDeadzone";
const RUMBLE_KEY = "controllerRumble";
const NINTENDO_KEY = "controllerNintendoSwap";

export function getDeadzone() {
    try {
        const v = parseFloat(localStorage.getItem(DEBOUNCE_KEY));
        if (!isNaN(v) && v >= 0.05 && v <= 0.5) { return v; }
    } catch (e) { /* unavailable */ }
    return 0.30; // PLAN assumption A2
}

export function setDeadzone(v) {
    try { localStorage.setItem(DEBOUNCE_KEY, String(v)); } catch (e) { /* ignore */ }
}

export function getRumbleEnabled() {
    try { return localStorage.getItem(RUMBLE_KEY) === "true"; } catch (e) { return false; }
}

export function setRumbleEnabled(v) {
    try { localStorage.setItem(RUMBLE_KEY, v ? "true" : "false"); } catch (e) { /* ignore */ }
}

export function getNintendoSwap() {
    try { return localStorage.getItem(NINTENDO_KEY) === "true"; } catch (e) { return false; }
}

export function setNintendoSwap(v) {
    try { localStorage.setItem(NINTENDO_KEY, v ? "true" : "false"); } catch (e) { /* ignore */ }
}

/* --------------------------------------------------- per-player settings
 * Multi-robot (PLAN 2.2.0 §4.5): rumble / Nintendo swap / deadzone can be
 * overridden per slot under `playerSettings:<slotId>`. Single mode never
 * writes these keys - the global values above remain the only source. */
function playerSetting(slotId, key, fallbackReader) {
    try {
        const raw = JSON.parse(localStorage.getItem(`playerSettings:${slotId}`) || "{}");
        if (raw && Object.prototype.hasOwnProperty.call(raw, key)) { return raw[key]; }
    } catch (e) { /* corrupt: fall back */ }
    return fallbackReader();
}

function setPlayerSetting(slotId, key, value) {
    try {
        const raw = JSON.parse(localStorage.getItem(`playerSettings:${slotId}`) || "{}");
        raw[key] = value;
        localStorage.setItem(`playerSettings:${slotId}`, JSON.stringify(raw));
    } catch (e) { /* ignore */ }
}

export function getDeadzoneForSlot(slotId) {
    return playerSetting(slotId, "deadzone", getDeadzone);
}
export function setDeadzoneForSlot(slotId, v) {
    setPlayerSetting(slotId, "deadzone", v);
}
export function getRumbleForSlot(slotId) {
    return playerSetting(slotId, "rumble", getRumbleEnabled);
}
export function setRumbleForSlot(slotId, v) {
    setPlayerSetting(slotId, "rumble", v);
}
export function getNintendoForSlot(slotId) {
    return playerSetting(slotId, "nintendo", getNintendoSwap);
}
export function setNintendoForSlot(slotId, v) {
    setPlayerSetting(slotId, "nintendo", v);
}

/* ------------------------------------------------------------------- state */

const state = {
    running: false,
    rafId: null,
    activeIndex: null,       // gamepad index chosen as "the" controller
    gamepads: {},            // index -> {id, connected}
    lastDirection: null,     // current accepted sector
    pendingDirection: null,  // candidate sector (hysteresis)
    pendingCount: 0,
    lastButtons: {},         // raw index -> pressed bool (physical)
    onSample: null,          // callback(sample) each poll
    onGamepadsChanged: null, // callback(connectedList) on connect/disconnect
};

/**
 * Snapshot of connected pads as a REAL array.
 *
 * navigator.getGamepads() returns a GamepadList. On Safari (and therefore every
 * browser on macOS/iOS, plus some Chromium builds) that is array-LIKE - it has
 * `length` and numeric indices but no Symbol.iterator, so `for (const p of pads)`
 * throws "pads is not iterable". That exception fired inside chooseActive() /
 * poll(), which killed the animation-frame chain: the pad stayed listed as
 * connected and no input ever appeared. Always iterate through this.
 */
export function gamepadList() {
    const raw = (typeof navigator !== "undefined" && navigator.getGamepads)
        ? navigator.getGamepads()
        : null;
    if (!raw) { return []; }
    /* fast path: a real array (every platform we can index works either way) */
    const out = [];
    const len = typeof raw.length === "number" ? raw.length : 0;
    for (let i = 0; i < len; i++) { out.push(raw[i] || null); }
    return out;
}

export function activeGamepad() {
    if (state.activeIndex === null) { return null; }
    return gamepadList()[state.activeIndex] || null;
}

function connectedList() {
    const pads = gamepadList();
    const out = [];
    for (const p of pads) {
        if (p) { out.push({ index: p.index, id: p.id, active: p.index === state.activeIndex }); }
    }
    return out;
}

export function onGamepadsChanged(cb) {
    /* MULTI (2.4.2 regression fix): multiple subscribers, not one. main.js
     * registers the single-mode list renderer and initMultiRobot registers
     * the multi-mode auto-assign; the second registration used to OVERWRITE
     * the first, so pads appearing after boot never reached multi mode. */
    if (!state.onGamepadsChanged) { state.onGamepadsChanged = []; }
    if (typeof state.onGamepadsChanged === "function") {
        state.onGamepadsChanged = [state.onGamepadsChanged];
    }
    if (!state.onGamepadsChanged.includes(cb)) { state.onGamepadsChanged.push(cb); }
}

function fireGamepadsChanged() {
    if (!state.onGamepadsChanged) { return; }
    const subs = Array.isArray(state.onGamepadsChanged) ? state.onGamepadsChanged : [state.onGamepadsChanged];
    for (const cb of subs) {
        try { cb(connectedList()); } catch (e) { console.error("onGamepadsChanged handler failed:", e); }
    }
}

function chooseActive() {
    if (state.activeIndex !== null) { return; } // first wins (PLAN 2.9)
    const pads = gamepadList();
    for (const p of pads) {
        if (p) { state.activeIndex = p.index; break; }
    }
    if (state.activeIndex !== null) {
        fireGamepadsChanged();
    }
}

function handleConnect(e) {
    /* A gamepad event is not guaranteed to carry its `gamepad` payload: a page
     * that dispatches its own event (polyfill, extension, test) sends a plain
     * Event, and some implementations omit it. Reading e.gamepad.index threw
     * inside a window listener, which aborted fireGamepadsChanged() for that
     * event - the controller list and the multi-robot cards then silently
     * stopped refreshing. */
    const gp = e && e.gamepad;
    if (!gp || typeof gp.index !== "number") { fireGamepadsChanged(); return; }
    state.gamepads[gp.index] = { id: gp.id, connected: true };
    chooseActive();
    fireGamepadsChanged();
}

function handleDisconnect(e) {
    /* same guard as handleConnect: no `gamepad` payload must not throw */
    const gp = e && e.gamepad;
    if (!gp || typeof gp.index !== "number") { fireGamepadsChanged(); return; }
    delete state.gamepads[gp.index];
    if (gp.index === state.activeIndex) {
        state.activeIndex = null;
        state.lastDirection = null;
        state.pendingDirection = null;
        state.pendingCount = 0;
        state.lastButtons = {};
        // allow the next connected pad to take over
        chooseActive();
    }
    fireGamepadsChanged();
}

/**
 * Rumble the active pad (PLAN 2.17). Silent no-op when unsupported.
 */
export function rumble(durationMs = 5, strength = 0.5) {
    if (!getRumbleEnabled()) { return; }
    const pad = activeGamepad();
    const act = pad && pad.vibrationActuator;
    if (act && typeof act.playEffect === "function") {
        try {
            act.playEffect("dual-rumble", { duration: durationMs, strongMagnitude: strength, weakMagnitude: strength });
        } catch (e) {
            console.warn("rumble failed:", e);
        }
    }
}

/* ------------------------------------------------------------------- poll */

/* Multi-robot (PLAN 2.2.0 §4.5): per-pad state lives in perPadState, keyed by
 * gamepad index. Single mode uses exactly one entry (index -> activeIndex). */
const perPadState = {};

function padStateFor(index) {
    if (!perPadState[index]) {
        perPadState[index] = {
            lastDirection: null,
            pendingDirection: null,
            pendingCount: 0,
            lastButtons: {},
        };
    }
    return perPadState[index];
}

/* Multi-robot: gamepad index -> slotId. Single mode stores index -> "single". */
state.assignments = new Map();

export function assignPad(gamepadIndex, slotId) {
    const idx = Number(gamepadIndex);
    /* E1: a pad drives exactly one robot - clear any other slot holding it */
    for (const [existingIdx, existingSlot] of [...state.assignments]) {
        if (existingIdx === idx && existingSlot !== slotId) { state.assignments.delete(existingIdx); }
    }
    /* E2: a robot is driven by exactly one pad - clear any other pad on it */
    for (const [existingIdx, existingSlot] of [...state.assignments]) {
        if (existingSlot === slotId && existingIdx !== idx) { state.assignments.delete(existingIdx); }
    }
    state.assignments.set(idx, slotId);
    padStateFor(idx);
    fireGamepadsChanged();
}

export function unassignSlot(slotId) {
    let removed = false;
    for (const [existingIdx, existingSlot] of [...state.assignments]) {
        if (existingSlot === slotId) { state.assignments.delete(existingIdx); delete perPadState[existingIdx]; removed = true; }
    }
    if (removed) { fireGamepadsChanged(); }
    return removed;
}

export function listPads() {
    const pads = gamepadList();
    const out = [];
    for (const p of pads) {
        if (p) { out.push({ index: p.index, id: p.id, assignedSlot: state.assignments.get(p.index) || null }); }
    }
    return out;
}

/* Per-slot sample handler (multi mode): fn(slotId, sample). Single mode keeps
 * onSample(sample) exactly as v2.1.5. */
export function setSampleHandler(fn) { state.onSlotSample = fn; }

/* Shared poll body: builds a sample for one pad. State (hysteresis, button
 * tracking) is per pad so two pads never fight over pendingCount.
 * Cross-platform (2.4.5): the pad is first NORMALISED to the W3C standard
 * layout - Android BT pads report D-pads on a hat axis, triggers on axes,
 * PlayStation/Nintendo pads in raw face order. Desktop and mobile then
 * behave identically. */
function samplePad(pad, dz, nintendo) {
    const ps = padStateFor(pad.index);
    const norm = normalisePad(pad);
    const pressed = [];
    for (let i = 0; i < 17; i++) {
        const b = norm.buttons[i];
        const isDown = !!(b && (b.pressed || b.value > 0.5));
        const logical = swappedIndex(i, nintendo);
        ps.lastButtons[logical] = isDown || ps.lastButtons[logical] || false;
        if (isDown) { pressed.push(logical); }
    }
    const physicalDown = {};
    for (let i = 0; i < 17; i++) {
        const b = norm.buttons[i];
        const isDown = !!(b && (b.pressed || b.value > 0.5));
        /* Nintendo swap applies to the whole index space, so bindings and
         * visuals see the same swapped-logical indices as pressedLogical -
         * the printed-A-sends-micro:bit-A guarantee holds everywhere. */
        physicalDown[swappedIndex(i, nintendo)] = isDown;
    }

    const ax = norm.axes.x;
    const ay = norm.axes.y;
    const dir = directionOf(ax, ay, dz);
    if (dir !== ps.lastDirection) {
        if (dir === ps.pendingDirection) {
            ps.pendingCount++;
        } else {
            ps.pendingDirection = dir;
            ps.pendingCount = 1;
        }
        if (ps.pendingCount >= 2 || dir === null) {
            ps.lastDirection = dir;
            ps.pendingDirection = null;
            ps.pendingCount = 0;
        }
    } else {
        ps.pendingDirection = null;
        ps.pendingCount = 0;
    }

    return {
        pad,
        deadzone: dz,
        physicalDown,
        pressedLogical: pressed,
        direction: ps.lastDirection,
        rawDirection: dir,
        axes: { x: ax, y: ay },
    };
}

function poll() {
    if (!state.running) { return; }
    /* Some platforms don't report a connected pad until its first button
     * press, so keep trying to claim one (FIX.md #10) instead of only
     * checking at start()/gamepaddisconnected. */
    if (state.activeIndex === null) { chooseActive(); }

    if (state.onSlotSample) {
        /* multi mode: poll every assigned pad, each against its own state and
         * its own per-player settings */
        const pads = gamepadList();
        for (const [idx, slotId] of state.assignments) {
            const pad = pads[idx];
            if (!pad) { continue; }
            const dz = getDeadzoneForSlot(slotId);
            const nintendo = getNintendoForSlot(slotId);
            const sample = samplePad(pad, dz, nintendo);
            /* A throw in the consumer must never kill the poll loop - that
             * was the "controller pairs but no input" failure. */
            try {
                state.onSlotSample(slotId, sample);
            } catch (e) {
                console.error(`controller sample handler failed (slot ${slotId}):`, e);
            }
        }
    } else {
        /* single mode: exactly the v2.1.5 behaviour */
        const pad = activeGamepad();
        if (pad) {
            const dz = getDeadzone();
            const nintendo = getNintendoSwap();
            const sample = samplePad(pad, dz, nintendo);
            if (state.onSample) {
                /* A throw in the consumer must never kill the poll loop - that
                 * was the "controller pairs but no input" failure: one TypeError
                 * in the sample callback stopped requestAnimationFrame(poll)
                 * forever while gamepadconnected kept the device list alive. */
                try {
                    state.onSample(sample);
                } catch (e) {
                    console.error("controller sample handler failed:", e);
                }
            }
        }
    }
    state.rafId = requestAnimationFrame(poll);
}

/**
 * Start polling. Safe to call repeatedly.
 * @param {function} onSample receives the poll sample each frame
 */
export function start(onSample) {
    if (typeof navigator === "undefined" || !navigator.getGamepads) {
        console.warn("Gamepad API not supported; external controllers disabled.");
        return false;
    }
    state.onSample = onSample;
    if (!state.running) {
        state.running = true;
        addEventListener("gamepadconnected", handleConnect);
        addEventListener("gamepaddisconnected", handleDisconnect);
        chooseActive();
        state.rafId = requestAnimationFrame(poll);
    }
    fireGamepadsChanged();
    return true;
}

export function stop() {
    state.running = false;
    if (state.rafId !== null) { cancelAnimationFrame(state.rafId); state.rafId = null; }
    removeEventListener("gamepadconnected", handleConnect);
    removeEventListener("gamepaddisconnected", handleDisconnect);
}

/** For the settings UI "test" line: last physical button seen down. */
export function lastInputSummary(sample) {
    if (!sample) { return "—"; }
    const downs = Object.entries(sample.physicalDown || {})
        .filter(([, d]) => d).map(([i]) => buttonLabel(Number(i)));
    const dir = sample.rawDirection ? `stick ${sample.rawDirection}` : null;
    const parts = [...downs, dir].filter(Boolean);
    return parts.length ? parts.join(" + ") : "—";
}
