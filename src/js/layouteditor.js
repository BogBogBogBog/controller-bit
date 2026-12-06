/*
 * Layout editor (W9, PLAN 12.7). Pure model + DOM-free helpers; the canvas
 * hit-testing lives in gamepad.js which calls into this model.
 *
 * Custom layout shape: { [layoutId]: { [elementId]: {x,y,scale?} } }
 * stored in localStorage["layoutCustom"].
 */

const KEY = "layoutCustom";

export function loadCustom() {
    try {
        const raw = localStorage.getItem(KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === "object") { return parsed; }
        }
    } catch (e) { /* corrupt -> defaults */ }
    return {};
}

function save(custom) {
    try { localStorage.setItem(KEY, JSON.stringify(custom)); } catch (e) { /* ignore */ }
}

/**
 * Apply a saved override to a layout descriptor list (returns a new list).
 * Semantics:
 *  - patch existing rows by id (x/y/scale)
 *  - rows with override.removed = true are dropped
 *  - overrides keyed "add:<kind>:<control>:<ts>" with .add set are appended
 *    as new rows (the layout editor's Add button)
 *
 * Overrides are stored PER ORIENTATION (FIX.md #5): callers pass the
 * storage key, gamepad.js uses layoutId for landscape and layoutId+":p"
 * for portrait, so dragged landscape positions never leak into portrait.
 */
export function applyCustom(layoutId, rows, custom) {
    const over = custom[layoutId];
    if (!over) { return rows; }
    const out = [];
    for (const row of rows) {
        const o = over[row.id];
        /* legacy sanitisation (pre-2.0.5 Remove wrote scale:0.0001 with no
         * removed flag): treat near-zero scale as removed, and never let a
         * corrupt override blank a control entirely */
        if (o && (o.removed || (typeof o.scale === "number" && o.scale < 0.05))) { continue; }
        if (!o) { out.push(row); continue; }
        out.push(Object.assign({}, row, {
            x: typeof o.x === "number" ? o.x : row.x,
            y: typeof o.y === "number" ? o.y : row.y,
            scale: typeof o.scale === "number" && o.scale >= 0.05 ? o.scale : row.scale,
        }));
    }
    for (const [key, o] of Object.entries(over)) {
        if (!key.startsWith("add:") || !o || !o.add) { continue; }
        const parts = key.split(":"); // add:<kind>:<control>:<ts>
        const control = o.control || parts[2];
        out.push({
            kind: o.add,
            id: control,
            x: typeof o.x === "number" ? o.x : 0,
            y: typeof o.y === "number" ? o.y : 0,
            alignX: "center", alignY: "center",
            scale: typeof o.scale === "number" && o.scale >= 0.05 ? o.scale : 1,
            shape: o.add === "joystick" ? undefined : "round",
            keyboardButton: o.add === "joystick" ? undefined : control,
        });
    }
    return out;
}

export function setElementOverride(layoutId, elementId, patch) {
    const custom = loadCustom();
    custom[layoutId] = custom[layoutId] || {};
    custom[layoutId][elementId] = Object.assign({}, custom[layoutId][elementId] || {}, patch);
    save(custom);
}

export function clearLayout(layoutId) {
    const custom = loadCustom();
    delete custom[layoutId];
    save(custom);
}

/* Coordinate conversions: virtual (0-100 units, origin centre) <-> fraction
 * of the canvas. Pure so tests can pin them. */
export function fractionToVirtual(fx, fy) {
    // virtual x: -50..50 from centre in percent-of-height units, same as
    // Element.getX/getY use (scale = canvasHeight/100)
    return { x: fx * 100, y: fy * 100 };
}
export function virtualToFraction(vx, vy) {
    return { fx: vx / 100, fy: vy / 100 };
}

/** Clamp a virtual coordinate into bounds computed from the live canvas
 * aspect (FIX.md #6: fixed ±60 let controls land off-screen in portrait).
 * In virtual units the visible half-width is (width/height)*50, so allow a
 * little overshoot (half a control) past the edge. */
export function virtualBounds(width, height, margin = 12) {
    if (!width || !height || width <= 0 || height <= 0) {
        return { min: -60, max: 60 };
    }
    const half = (width / height) * 50 + margin;
    return { min: -half, max: half };
}

export function clampVirtual(v, bounds = { min: -60, max: 60 }) {
    return Math.max(bounds.min, Math.min(bounds.max, v));
}
