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

/** Apply a saved override to a layout descriptor list (returns a new list). */
export function applyCustom(layoutId, rows, custom) {
    const over = custom[layoutId];
    if (!over) { return rows; }
    return rows.map(row => {
        const o = over[row.id];
        if (!o) { return row; }
        return Object.assign({}, row, {
            x: typeof o.x === "number" ? o.x : row.x,
            y: typeof o.y === "number" ? o.y : row.y,
            scale: typeof o.scale === "number" ? o.scale : row.scale,
        });
    });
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

/** Clamp a virtual coordinate into the drawable range. */
export function clampVirtual(v, min = -60, max = 60) {
    return Math.max(min, Math.min(max, v));
}
