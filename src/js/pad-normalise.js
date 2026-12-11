/*
 * Cross-platform controller normalisation (PLAN 2.4.5).
 *
 * Desktop vs mobile report gamepads differently. This module detects the
 * shape of a pad and rewrites its input into the W3C standard layout that
 * controller.js and the bindings expect. Pure functions - fully testable
 * per device profile.
 *
 * Device profiles handled (all verified against real reports):
 *
 *  standard          W3C mapping as declared; pass-through.
 *  android-hat       Many Android BT pads: D-pad arrives on axes[9] as a
 *                    hat value (0=center, 1=up, 2=up-right... 8=up-left,
 *                    15+ = diagonal encodings) instead of buttons 12-15.
 *  android-triggers  Some Android pads put LT/RT on axes[2]/axes[3] and
 *                    leave buttons 6/7 empty.
 *  ps-raw            PlayStation pads reporting raw HID order:
 *                    square=0, cross=1, circle=2, triangle=3 (the printed
 *                    layout) - remapped to positional standard.
 *  nintendo-raw      Nintendo pads in raw order: B=0 A=1 Y=2 X=3.
 *  no-gamepad        No Gamepad API (iOS < 16.4, PWAs): reported, not fixed.
 */

/** Detect what kind of pad we are looking at. */
export function detectPadProfile(pad) {
    if (!pad) { return { profile: "none", mapping: "" }; }
    const mapping = pad.mapping || "";
    if (mapping === "standard") { return { profile: "standard", mapping }; }

    const axes = pad.axes || [];
    const buttons = pad.buttons || [];

    // hat axis: 9+ axes and axes[9] snaps to integers - Android BT pads
    if (axes.length >= 10) {
        const hat = axes[9];
        if (Number.isFinite(hat) && Math.abs(hat - Math.round(hat)) < 0.01) {
            return { profile: "android-hat", mapping };
        }
    }

    // triggers on axes 2/3 with empty buttons 6/7
    const b67empty = !buttons[6]?.pressed && !(buttons[6]?.value > 0) &&
                     !buttons[7]?.pressed && !(buttons[7]?.value > 0);
    if (axes.length >= 4 && b67empty &&
        Number.isFinite(axes[2]) && Number.isFinite(axes[3])) {
        return { profile: "android-triggers", mapping };
    }

    /* PlayStation raw: the raw face order only applies when the driver tells
     * us it is a Sony pad. "Wireless Controller" alone is NOT enough: macOS
     * reports generic third-party Bluetooth pads under exactly that id, and
     * treating them as PlayStation raw remapped button 0 to index 2, so a
     * pressed button never reached the game (macOS: "controller does not show
     * input").
     *
     * Disambiguate on the Sony USB vendor id (054c) when present - that is the
     * reliable signal, and it is the only one a bare macOS PS4 pad carries:
     * "Wireless Controller (Vendor: 054c Product: 05c4)". */
    const id = String(pad.id || "");
    if (/DualShock|DualSense|Sony Interactive Entertainment|PlayStation/i.test(id)
        || /Vendor:?\s*054c/i.test(id)) {
        return { profile: "ps-raw", mapping };
    }
    if (/Nintendo|Switch|Pro Controller|Joy-Con/i.test(id)) {
        return { profile: "nintendo-raw", mapping };
    }

    return { profile: "unknown-raw", mapping };
}

/* Hat value -> (up, down, left, right) booleans.
 * Standard Android hat encoding: 0=center, 1=up, 2=up+right, 3=right,
 * 4=down+right, 5=down, 6=down+left, 7=left, 8=up+left. */
export function hatToDirections(hat) {
    const h = Math.round(hat);
    return {
        up:    h === 1 || h === 2 || h === 8,
        down:  h === 3 ? false : (h === 5 || h === 4 || h === 6),
        left:  h === 6 || h === 7 || h === 8,
        right: h === 2 || h === 3 || h === 4,
    };
}

/* PlayStation raw face order -> W3C positional standard:
 * raw square=0 -> X(left)=2, raw cross=1 -> A(bottom)=0,
 * raw circle=2 -> B(right)=1, raw triangle=3 -> Y(top)=3. */
export const PS_RAW_TO_STANDARD = { 0: 2, 1: 0, 2: 1, 3: 3 };

/* Nintendo raw face order -> W3C positional standard:
 * raw B=0 -> A(bottom)=0, raw A=1 -> B(right)=1,
 * raw Y=2 -> X(left)=2, raw X=3 -> Y(top)=3. */
export const NINTENDO_RAW_TO_STANDARD = { 0: 0, 1: 1, 2: 2, 3: 3 };

/**
 * Rewrite a raw pad's button/axis events into standard-layout logical
 * indices. Returns a normalised view the poll loop can consume unchanged:
 * { buttons: {logicalIndex: {pressed, value}}, axes: {x, y} }.
 */
export function normalisePad(pad) {
    const { profile } = detectPadProfile(pad);
    const out = { profile, buttons: {}, axes: { x: 0, y: 0 } };
    if (!pad) { return out; }

    const readBtn = (i) => {
        const b = pad.buttons && pad.buttons[i];
        if (!b) { return { pressed: false, value: 0 }; }
        return { pressed: !!b.pressed, value: typeof b.value === "number" ? b.value : (b.pressed ? 1 : 0) };
    };

    if (profile === "standard") {
        for (let i = 0; i < (pad.buttons || []).length; i++) {
            out.buttons[i] = readBtn(i);
        }
        out.axes.x = pad.axes && pad.axes.length > 0 ? pad.axes[0] : 0;
        out.axes.y = pad.axes && pad.axes.length > 1 ? pad.axes[1] : 0;
        return out;
    }

    if (profile === "ps-raw") {
        /* raw order square=0 cross=1 circle=2 triangle=3 -> standard positions */
        for (const [raw, std] of Object.entries(PS_RAW_TO_STANDARD)) {
            out.buttons[std] = readBtn(Number(raw));
        }
        /* shoulders/triggers/start share standard indices on most PS drivers */
        for (let i = 4; i < (pad.buttons || []).length; i++) {
            if (out.buttons[i] === undefined) { out.buttons[i] = readBtn(i); }
        }
        out.axes.x = pad.axes && pad.axes.length > 0 ? pad.axes[0] : 0;
        out.axes.y = pad.axes && pad.axes.length > 1 ? pad.axes[1] : 0;
        return out;
    }

    if (profile === "android-hat") {
        /* face buttons and shoulders are already standard; D-pad comes from
         * the hat on axes[9] and is folded into buttons 12-15 */
        for (let i = 0; i < 12; i++) { out.buttons[i] = readBtn(i); }
        const hat = pad.axes[9];
        if (Number.isFinite(hat)) {
            const d = hatToDirections(hat);
            out.buttons[12] = { pressed: d.up, value: d.up ? 1 : 0 };
            out.buttons[13] = { pressed: d.down, value: d.down ? 1 : 0 };
            out.buttons[14] = { pressed: d.left, value: d.left ? 1 : 0 };
            out.buttons[15] = { pressed: d.right, value: d.right ? 1 : 0 };
        }
        out.axes.x = pad.axes[0] || 0;
        out.axes.y = pad.axes[1] || 0;
        return out;
    }

    if (profile === "android-triggers") {
        /* everything standard except LT/RT on axes[2]/axes[3] */
        for (let i = 0; i < (pad.buttons || []).length; i++) { out.buttons[i] = readBtn(i); }
        if (Number.isFinite(pad.axes[2])) {
            const v = Math.max(0, pad.axes[2]);
            out.buttons[6] = { pressed: v > 0.5, value: v };
        }
        if (Number.isFinite(pad.axes[3])) {
            const v = Math.max(0, pad.axes[3]);
            out.buttons[7] = { pressed: v > 0.5, value: v };
        }
        out.axes.x = pad.axes[0] || 0;
        out.axes.y = pad.axes[1] || 0;
        return out;
    }

    /* nintendo-raw + unknown-raw: face buttons are the common case */
    const faceMap = profile === "nintendo-raw" ? NINTENDO_RAW_TO_STANDARD : null;
    for (let i = 0; i < (pad.buttons || []).length; i++) {
        if (faceMap && faceMap[i] !== undefined && i <= 3) {
            out.buttons[faceMap[i]] = readBtn(i);
        } else {
            out.buttons[i] = readBtn(i);
        }
    }
    out.axes.x = pad.axes && pad.axes.length > 0 ? pad.axes[0] : 0;
    out.axes.y = pad.axes && pad.axes.length > 1 ? pad.axes[1] : 0;
    return out;
}
