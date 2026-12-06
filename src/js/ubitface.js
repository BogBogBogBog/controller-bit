/*
 * micro:bit 5x5 face (W4, PLAN 12.2). Decorative dot-matrix component.
 * Signature element: reused in the status area and onboarding.
 * DOM-free logic lives here as pure functions; render() touches DOM.
 */

export const FACE_SIZE = 5;

/* Idle pattern: two soft "eyes" and a mouth line - a friendly robot face. */
export const IDLE_PATTERN = [
    [1,0,0,0,1],
    [1,0,0,0,1],
    [0,0,1,0,0],
    [0,1,0,1,0],
    [0,0,0,0,0],
];

/* Event pulse: the middle column flashes. */
export const PULSE_PATTERN = [
    [0,0,1,0,0],
    [0,0,1,0,0],
    [0,0,1,0,0],
    [0,0,1,0,0],
    [0,0,1,0,0],
];

/* Connection states as dot counts filled bottom-up. */
export const STATE_PATTERN = {
    disconnected: [
        [0,0,0,0,0],
        [0,0,0,0,0],
        [0,0,0,0,0],
        [0,0,0,0,0],
        [1,0,0,0,0],
    ],
    connected: [
        [0,0,0,0,0],
        [0,0,0,0,0],
        [0,0,0,0,0],
        [1,1,0,0,0],
        [1,1,0,0,0],
    ],
};

export function createUbitFace(document) {
    const root = document.createElement("div");
    root.className = "ubit-face idle";
    const dots = [];
    for (let i = 0; i < FACE_SIZE * FACE_SIZE; i++) {
        const d = document.createElement("span");
        d.className = "ubit-dot";
        root.appendChild(d);
        dots.push(d);
    }

    let reducedMotion = false;
    try {
        reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch (e) { /* not supported: assume motion ok */ }

    function applyPattern(pattern) {
        for (let r = 0; r < FACE_SIZE; r++) {
            for (let c = 0; c < FACE_SIZE; c++) {
                const dot = dots[r * FACE_SIZE + c];
                dot.classList.toggle("on", !!pattern[r][c]);
            }
        }
    }

    let pulseTimer = null;
    const api = {
        el: root,
        /** Show the idle face (and breathing when motion allowed). */
        idle() {
            if (pulseTimer) { clearInterval(pulseTimer); pulseTimer = null; }
            applyPattern(IDLE_PATTERN);
            root.classList.add("idle");
            dots.forEach((d, i) => d.classList.toggle("breathe", !reducedMotion && !!IDLE_PATTERN[Math.floor(i / FACE_SIZE)][i % FACE_SIZE]));
        },
        /** Flash a pulse pattern for ~180ms, then return to the base pattern. */
        pulse() {
            if (reducedMotion) { return; }
            applyPattern(PULSE_PATTERN);
            clearTimeout(pulseTimer);
            pulseTimer = setTimeout(() => api.showState(api._state || "disconnected"), 180);
        },
        /** Set the connection-state pattern. */
        showState(state) {
            api._state = state;
            root.classList.remove("idle");
            applyPattern(STATE_PATTERN[state] || STATE_PATTERN.disconnected);
        },
    };
    api.idle();
    return api;
}
