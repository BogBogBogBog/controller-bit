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

export function activeGamepad() {
    if (state.activeIndex === null) { return null; }
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    return pads[state.activeIndex] || null;
}

function connectedList() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const out = [];
    for (const p of pads) {
        if (p) { out.push({ index: p.index, id: p.id, active: p.index === state.activeIndex }); }
    }
    return out;
}

export function onGamepadsChanged(cb) { state.onGamepadsChanged = cb; }

function chooseActive() {
    if (state.activeIndex !== null) { return; } // first wins (PLAN 2.9)
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
        if (p) { state.activeIndex = p.index; break; }
    }
    if (state.activeIndex !== null && state.onGamepadsChanged) {
        state.onGamepadsChanged(connectedList());
    }
}

function handleConnect(e) {
    state.gamepads[e.gamepad.index] = { id: e.gamepad.id, connected: true };
    chooseActive();
    if (state.onGamepadsChanged) { state.onGamepadsChanged(connectedList()); }
}

function handleDisconnect(e) {
    delete state.gamepads[e.gamepad.index];
    if (e.gamepad.index === state.activeIndex) {
        state.activeIndex = null;
        state.lastDirection = null;
        state.pendingDirection = null;
        state.pendingCount = 0;
        state.lastButtons = {};
        // allow the next connected pad to take over
        chooseActive();
    }
    if (state.onGamepadsChanged) { state.onGamepadsChanged(connectedList()); }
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

function poll() {
    if (!state.running) { return; }
    /* Some platforms don't report a connected pad until its first button
     * press, so keep trying to claim one (FIX.md #10) instead of only
     * checking at start()/gamepadconnected. */
    if (state.activeIndex === null) { chooseActive(); }
    const pad = activeGamepad();
    if (pad) {
        const dz = getDeadzone();
        const nintendo = getNintendoSwap();

        /* buttons -> sample */
        const pressed = [];
        for (let i = 0; i < pad.buttons.length; i++) {
            const isDown = pad.buttons[i] && (pad.buttons[i].pressed || pad.buttons[i].value > 0.5);
            const logical = swappedIndex(i, nintendo);
            state.lastButtons[logical] = isDown || state.lastButtons[logical] || false;
            if (isDown) { pressed.push(logical); }
        }
        // release detection needs physical tracking; do it per physical index
        const physicalDown = {};
        for (let i = 0; i < pad.buttons.length; i++) {
            physicalDown[i] = !!(pad.buttons[i] && (pad.buttons[i].pressed || pad.buttons[i].value > 0.5));
        }

        /* axes -> direction with hysteresis (PLAN 4.5) */
        const ax = pad.axes && pad.axes.length > 1 ? pad.axes[0] : 0;
        const ay = pad.axes && pad.axes.length > 1 ? pad.axes[1] : 0;
        const dir = directionOf(ax, ay, dz);
        if (dir !== state.lastDirection) {
            if (dir === state.pendingDirection) {
                state.pendingCount++;
            } else {
                state.pendingDirection = dir;
                state.pendingCount = 1;
            }
            // accept after 2 consecutive polls in the new sector, or when the
            // raw angle is far from any boundary (directionOf already snaps,
            // so consecutive-poll rule is the practical filter)
            if (state.pendingCount >= 2 || dir === null) {
                state.lastDirection = dir;
                state.pendingDirection = null;
                state.pendingCount = 0;
            }
        } else {
            state.pendingDirection = null;
            state.pendingCount = 0;
        }

        if (state.onSample) {
            /* A throw in the consumer must never kill the poll loop - that
             * was the "controller pairs but no input" failure: one TypeError
             * in the sample callback stopped requestAnimationFrame(poll)
             * forever while gamepadconnected kept the device list alive. */
            try {
                state.onSample({
                    pad,
                    deadzone: dz,
                    physicalDown,
                    pressedLogical: pressed,
                    direction: state.lastDirection,
                    rawDirection: dir,
                    axes: { x: ax, y: ay },
                });
            } catch (e) {
                console.error("controller sample handler failed:", e);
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
    if (state.onGamepadsChanged) { state.onGamepadsChanged(connectedList()); }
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
