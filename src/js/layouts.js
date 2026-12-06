/*
 * Layout definitions for controller-bit. See PLAN.md 4.3.
 * Pure data - no DOM. Consumed by gamepad.js#setGamepadLayout.
 *
 * Element descriptors:
 *   { kind: "square",   id, x, y, alignX, alignY }
 *   { kind: "button",   id, x, y, alignX, alignY, shape, keyboardButton, altText, altTextAlign }
 *   { kind: "joystick", id, x, y, alignX, alignY, lockX, lockY, bindUp, bindDown, bindLeft, bindRight }
 *
 * Coordinates are the virtual canvas system from upstream gamepad.js
 * (scale = canvas height / 100; alignX/alignY position relative to edges).
 *
 * IMPORTANT (PLAN 4.3 / edge 6.19): layout "4"'s joystick id MUST NOT be
 * "left" or "right" - main.js's UART loop keys off those ids and would feed
 * layout 4 into the UART stream. It is "stick".
 *
 * Layout "4" (PLAN 2.21-2.24): left two-axis joystick + four round buttons
 * on the right labelled 1/2/3/4. Labels follow bindings at draw time
 * (gamepad.js renders element.id); defaults send 1/2/3/4 via CONTROL_CODES.
 * No UART. Works with stock MakeCode MES_DPAD firmware.
 */
export const LAYOUTS = {
    "1": [
        { kind: "square", id: "filler1", x: 40, y: 0, alignX: "left", alignY: "center" },
        { kind: "button", id: "C", x: 20, y: 0, alignX: "left", alignY: "center", shape: "square", keyboardButton: "ArrowLeft", altText: "◀", altTextAlign: "right" },
        { kind: "button", id: "D", x: 60, y: 0, alignX: "left", alignY: "center", shape: "square", keyboardButton: "ArrowRight", altText: "▶", altTextAlign: "left" },
        { kind: "button", id: "A", x: 40, y: -20, alignX: "left", alignY: "center", shape: "square", keyboardButton: "ArrowUp", altText: "▲", altTextAlign: "bottom" },
        { kind: "button", id: "B", x: 40, y: 20, alignX: "left", alignY: "center", shape: "square", keyboardButton: "ArrowDown", altText: "▼", altTextAlign: "top" },
        { kind: "button", id: "3", x: 20, y: 0, alignX: "right", alignY: "center", shape: "round", keyboardButton: "3", altText: "3", altTextAlign: "left" },
        { kind: "button", id: "4", x: 60, y: 0, alignX: "right", alignY: "center", shape: "round", keyboardButton: "4", altText: "4", altTextAlign: "right" },
        { kind: "button", id: "1", x: 40, y: -20, alignX: "right", alignY: "center", shape: "round", keyboardButton: "1", altText: "1", altTextAlign: "bottom" },
        { kind: "button", id: "2", x: 40, y: 20, alignX: "right", alignY: "center", shape: "round", keyboardButton: "2", altText: "2", altTextAlign: "top" },
    ],
    "2": [
        { kind: "square", id: "filler2", x: 40, y: 0, alignX: "right", alignY: "center" },
        { kind: "square", id: "filler1", x: 40, y: 0, alignX: "left", alignY: "center" },
        { kind: "button", id: "C", x: 20, y: 0, alignX: "left", alignY: "center", shape: "square", keyboardButton: "ArrowLeft", altText: "◀", altTextAlign: "right" },
        { kind: "button", id: "D", x: 60, y: 0, alignX: "left", alignY: "center", shape: "square", keyboardButton: "ArrowRight", altText: "▶", altTextAlign: "left" },
        { kind: "button", id: "A", x: 40, y: -20, alignX: "left", alignY: "center", shape: "square", keyboardButton: "ArrowUp", altText: "▲", altTextAlign: "bottom" },
        { kind: "button", id: "B", x: 40, y: 20, alignX: "left", alignY: "center", shape: "square", keyboardButton: "ArrowDown", altText: "▼", altTextAlign: "top" },
        { kind: "button", id: "3", x: 20, y: 0, alignX: "right", alignY: "center", shape: "square", keyboardButton: "3" },
        { kind: "button", id: "4", x: 60, y: 0, alignX: "right", alignY: "center", shape: "square", keyboardButton: "4" },
        { kind: "button", id: "1", x: 40, y: -20, alignX: "right", alignY: "center", shape: "square", keyboardButton: "1" },
        { kind: "button", id: "2", x: 40, y: 20, alignX: "right", alignY: "center", shape: "square", keyboardButton: "2" },
    ],
    "4": [
        { kind: "joystick", id: "stick", x: 40, y: 0, alignX: "left", alignY: "center" },
        { kind: "button", id: "3", x: 20, y: 0, alignX: "right", alignY: "center", shape: "round", keyboardButton: "3", altText: "3", altTextAlign: "left" },
        { kind: "button", id: "4", x: 60, y: 0, alignX: "right", alignY: "center", shape: "round", keyboardButton: "4", altText: "4", altTextAlign: "right" },
        { kind: "button", id: "1", x: 40, y: -20, alignX: "right", alignY: "center", shape: "round", keyboardButton: "1", altText: "1", altTextAlign: "bottom" },
        { kind: "button", id: "2", x: 40, y: 20, alignX: "right", alignY: "center", shape: "round", keyboardButton: "2", altText: "2", altTextAlign: "top" },
    ],
    "9": [
        { kind: "joystick", id: "left", x: 40, y: 0, alignX: "left", alignY: "center", lockX: true, bindUp: "ArrowUp", bindDown: "ArrowDown" },
        { kind: "joystick", id: "right", x: 40, y: 0, alignX: "right", alignY: "center", lockY: true, bindLeft: "ArrowLeft", bindRight: "ArrowRight" },
    ],
};

/* Layout ids for the settings <select>, in display order. */
export const LAYOUT_OPTIONS = [
    { value: "1", label: "DPad + Buttons" },
    { value: "2", label: "DPad + DPad" },
    { value: "4", label: "Joystick + Buttons (1/2/3/4)" },
    { value: "9", label: "Joystick + Joystick (Needs more advanced micro:bit code)" },
];
