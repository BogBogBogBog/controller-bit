class CanvasStage {
    canvas;
    #dpi = window.devicePixelRatio;
    #width;
    #height;
    #ctx;
    #elements = [];
    touches = {};
    showTouches = false;

    constructor(id, node) {
        this.canvas = document.createElement("canvas");
        this.canvas.setAttribute("id", id);
        node.appendChild(this.canvas);

        this.onOrientationChange = null;
        this._lastPortrait = this.isPortrait();
        addEventListener("resize", () => {
            this.resize();
            const p = this.isPortrait();
            if (p !== this._lastPortrait) {
                this._lastPortrait = p;
                if (this.onOrientationChange) { this.onOrientationChange(p); }
            }
        });
        this.resize();

        console.debug("Created canvas", this.canvas);

        /* REALTIME loop, as it always was: paint continuously on rAF.
         * The "on-demand" scheduler added during the overhaul caused every
         * reported symptom (blank canvas, laggy presses) by trying to be
         * clever about WHEN to draw. A gamepad redraws every frame - that is
         * what it did before the rewrite and what it does again.
         *
         * Only two pauses remain, both invisible to the user:
         *  - page hidden (browser throttles rAF anyway)
         *  - settings modal open (the canvas is fully covered)
         * Both resume instantly because the rAF chain never stops. */
        this._activeCount = 0;
        this.onKnobProbe = null;
        this._rafId = null;
        const frame = () => {
            this._rafId = requestAnimationFrame(frame);
            try {
                if (document.hidden) { return; }
                if (document.querySelector(".settings-dialog.shown")) { return; }
                this.drawElements();
            } catch (e) {
                console.error("repaint loop error:", e);
            }
        };
        this._frame = frame;
        this._rafId = requestAnimationFrame(frame);
    }

    /* Kept for callers (external input, modal close): with a continuous
     * loop there is nothing to schedule - drawing is already running. */
    scheduleFrame() {}
    scheduleIdle() {}

    /* State changed (press/release/knob): with the continuous loop there is
     * nothing to kick - the next frame is already scheduled and will paint
     * it. Kept as a no-op so external-input and the modal handlers don't
     * need to know the loop is unconditional. */
    notifyActivity(delta) {
        this._activeCount = Math.max(0, this._activeCount + delta);
    }

    /* Orientation probe (W6): shared by layout selection. */
    isPortrait() {
        try { return matchMedia("(orientation: portrait)").matches; }
        catch (e) { return innerHeight > innerWidth; }
    }

    /* Resizes the canvas to the correct size for the current screen */
    resize() {
        this.#ctx = this.canvas.getContext("2d");
        this.#height = +getComputedStyle(this.canvas).getPropertyValue("height").slice(0, -2);
        this.#width = +getComputedStyle(this.canvas).getPropertyValue("width").slice(0, -2);
        this.canvas.setAttribute('height', this.#height * this.#dpi);
        this.canvas.setAttribute('width', this.#width * this.#dpi);
    }

    /* Read a themed colour for canvas drawing (W1/W3): falls back sensibly
     * when the token is missing. */
    themeColor(name, fallback) {
        try {
            const v = getComputedStyle(this.canvas.parentElement || document.documentElement)
                .getPropertyValue(name).trim();
            return v || fallback;
        } catch (e) { return fallback; }
    }

    /* Translate a screen x coordinate to a canvas x coordinate */
    screenToCanvasX(x) { return x * this.#dpi; }

    /* Translate a screen y coordinate to a canvas y coordinate */
    screenToCanvasY(y) { return y * this.#dpi; }

    /* Get target at position, i.e. the element that intersects said position */
    getTarget(x, y) {
        x *= this.#dpi;
        y *= this.#dpi;
        for (let i = 0; i < this.#elements.length; i++) {
            if ((this.#elements[i] instanceof TouchElement)
                && (this.#elements[i].collides(this.#ctx, x, y))) {
                return this.#elements[i];
            }
        }
    }

    /* Redraws all elements of the stage on the screen.
     * Per-element try/catch: one broken element must never blank the whole
     * gamepad or kill the repaint chain (the v2.0.5 lesson). */
    drawElements() {
        this.#ctx.clearRect(0, 0, this.#width * this.#dpi, this.#height * this.#dpi);
        for (let i = 0; i < this.#elements.length; i++) {
            try {
                this.#elements[i].draw(this.#ctx);
            } catch (e) {
                console.error("control draw failed:", this.#elements[i].id, e);
            }
        }
        if (this.showTouches) {
            try { this.drawTouches(); } catch (e) { console.error("touch debug draw failed:", e); }
        }
    }

    /* Draws all touches on the screen, used to debug.
     * Colour index by position, not touch id (FIX.md #15): ids can be any
     * number, colours[6] is undefined and paints black blobs. */
    drawTouches(e) {
        const colors = ["200, 0, 0", "0, 200, 0", "0, 0, 200", "200, 200, 0", "200, 200, 200"]
        const ids = Object.keys(this.touches);
        for (let i = 0; i < ids.length; i++) {
            const touch = this.touches[ids[i]];
            const color = colors[i % colors.length];
            this.#ctx.beginPath();
            this.#ctx.arc(touch.x * this.#dpi, touch.y * this.#dpi, 20 * this.#dpi, 0, 2*Math.PI, true);
            this.#ctx.fillStyle = `rgba(${color}, 0.2)`;
            this.#ctx.fill();

            this.#ctx.lineWidth = 2.0;
            this.#ctx.strokeStyle = `rgba(${color}, 0.8)`;
            this.#ctx.stroke();
        }
    }

    /* Add a element to the stage */
    addElement(element) {
        this.#elements.push(element);
        element.init();
    }

    /* Remove a element from the stage by id */
    removeElementById(id) {
        for (let i = 0; i < this.#elements.length; i++) {
            if (id === this.#elements[i].id) {
                this.#elements.splice(i, 1);
                return;
            }
        }
    }

    /* Wipe all elements from the stage */
    removeAllElements() {
        this.#elements.splice(0, this.#elements.length);
    }

}

/* Shared canvas palette (W3): read from theme tokens.
 * PERF: getComputedStyle forces a synchronous style recalc. Calling it per
 * element per frame (measured: 9 calls/frame) is a documented jank source
 * on phones. Cache the palette and invalidate only when the theme changes. */
let _paletteCache = null;
export function invalidatePalette() { _paletteCache = null; }

function canvasPalette(ctx) {
    if (_paletteCache) { return _paletteCache; }
    const host = (ctx.canvas && ctx.canvas.parentElement) || document.documentElement;
    const cs = getComputedStyle(host);
    const v = (name, fb) => cs.getPropertyValue(name).trim() || fb;
    _paletteCache = {
        idle: v("--idle-fill", "rgba(255,255,255,0.07)"),
        active: v("--press-fill", "rgba(255,255,255,0.14)"),
        idleStroke: v("--hairline", "rgba(255,255,255,0.08)"),
        label: v("--fg-z2", "#e6e9ee"),
        alt: v("--fg-base", "#9aa1ad"),
    };
    return _paletteCache;
}

class Element {
    gamepad;
    id;
    alias;
    x;
    y;
    alignX;
    alignY;
    path;
    isInside;
    isActive;
    type = "Element";
    /* Layout editor scale factor (W9): 1 = default size. */
    scale = 1;

    constructor(opts, gamepad) {
        let _opts = Object.assign({
            id: null,
            alias: null,
            x: 0,
            y: 0,
            alignX: null,
            alignY: null
        }, opts);
        this.id = _opts.id;
        this.alias = _opts.alias;
        this.x = _opts.x;
        this.y = _opts.y;
        this.alignX = _opts.alignX;
        this.alignY = _opts.alignY;
        this.gamepad = gamepad;
        if (typeof _opts.scale === "number") { this.scale = _opts.scale; }
    }

    /* Used for initializing the element onto the stage */
    init() {}

    /* Get the x-axis scaling factor */
    getScaleX(ctx) {
        return ctx.canvas.width / 100;
    }

    /* Get the y-axis scaling factor */
    getScaleY(ctx) {
        return ctx.canvas.height / 100;
    }

    /*
     * The control scale. Buttons are sized and horizontally placed from ONE
     * factor, so it has to be the smaller of the two axes: using height alone
     * (the original behaviour) made every control 20% of the canvas HEIGHT and
     * pushed the left/right clusters past the edges on a tall phone - 170px
     * circles on a 390px-wide screen, three of them across.
     *
     * min() keeps the layout intact on any aspect ratio: landscape is still
     * driven by height, portrait is now constrained by width.
     */
    getScale(ctx) {
        return Math.min(this.getScaleX(ctx), this.getScaleY(ctx));
    }

    /* Get the canvas x position of this element, adjusted from the virtual canvas coordinates */
    getX(ctx) {
        let x = this.x * this.getScale(ctx);
        if (this.alignX === "center") {
            x = (ctx.canvas.width / 2) + x;
        }
        if (this.alignX === "right") {
            x = ctx.canvas.width - x;
        }
        return x;
    }

    /* Get the canvas y position of this element, adjusted from the virtual canvas coordinates */
    getY(ctx) {
        let y = this.y * this.getScale(ctx);
        if (this.alignY === "center") {
            y = (ctx.canvas.height / 2) + y;
        }
        if (this.alignY === "bottom") {
            y = ctx.canvas.height - y;
        }
        return y;
    }

    /* Used to draw the element onto a canvas context */
    draw(ctx) {}

    /* Used to check wether the coordinates is inside this element */
    collides(ctx, x, y) {
        this.isInside = ctx.isPointInPath(this.path, x, y);
        return this.isInside;
    }

}

export class Square extends Element {
    draw(ctx) {
        this.path = new Path2D();
        const p = canvasPalette(ctx);
        let w = this.getScale(ctx) * 20 * this.scale;
        this.path.rect(this.getX(ctx) - (w/2), this.getY(ctx) - (w/2), w, w);
        ctx.fillStyle = p.idle;
        ctx.fill(this.path);
    }
}

class TouchElement extends Element {
    type = "TouchElement";
    touchCount = 0;

    setActive(e, doCallbacks = true) {
        if (["end", "cancel"].includes(e.type)) { this.touchCount--; }
        let eState = e.type == "start";
        if ((eState !== this.isActive) && (this.touchCount == 0)) {
            this.isActive = eState;
            if (this.gamepad && this.gamepad.notifyActivity) {
                this.gamepad.notifyActivity(eState ? 1 : -1);
            }
            if (doCallbacks) {
                this.gamepad.handleTouchEventCallbacks(this.createTouchEventObject(
                    this.isActive ? "touchstart" : "touchend"
                ));
            }
        }
        if (e.type == "start") { this.touchCount++; }
    }

    createTouchEventObject(action) {
        return {
            id: this.id,
            action: action,
            type: this.type
        }
    }

}

export class GamepadButton extends TouchElement {
    shape;
    altText;
    altTextAlign;
    type = "GamepadButton";

    constructor(opts) {
        let _opts = Object.assign({
            keyboardButton: null,
            altText: null,
            altTextAlign: "left",
            shape: "round"
        }, opts);
        super(opts);
        this.keyboardButton = _opts.keyboardButton;
        this.shape = _opts.shape;
        this.altText = _opts.altText;
        this.altTextAlign = _opts.altTextAlign;
    }

    init() {
        if (this.keyboardButton !== null) {
            this.gamepad.registerKeybinding(this.keyboardButton, this);
        }
    }

    draw(ctx) {
        this.path = new Path2D();
        const p = canvasPalette(ctx);
        /* NO lerp animation (user: "remove the slop animation") - the
         * pressed state is instant and tracks the finger 1:1. The only
         * visual press feedback: smaller + brighter, applied immediately. */
        const press = this.isActive ? 1 : 0;
        const r = this.getScale(ctx) * 10 * this.scale * (1 - 0.07 * press);
        if (this.shape === "round") {
            this.path.arc(this.getX(ctx), this.getY(ctx), r, 0, 4*Math.PI, true);
        } else if (this.shape === "square") {
            let w = r * 2;
            this.path.rect(this.getX(ctx) - (w/2), this.getY(ctx) - (w/2), w, w);
        }
        if (this.isActive) {
            ctx.fillStyle = p.active;
        } else {
            ctx.fillStyle = p.idle;
        }
        ctx.fill(this.path);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = press ? p.active : p.idleStroke;
        ctx.stroke(this.path);

        /* Label rides the press (same scale as the button face).
         * The alias is what the user reads; the protocol letter stays visible
         * beneath it in small type, so the screen still maps to the micro:bit.
         * Both are display only - the byte sent is unchanged (PLAN 5.2). */
        const alias = this.alias || this.id;
        const faceSize = Math.max(14, Math.floor(r * 0.9));
        /* Raw mode shows the protocol letter alone; Alias mode shows the alias
         * with the protocol letter small beneath it so the screen still maps to
         * the firmware. */
        const useAlias = this.alias && this.gamepad.showAliases !== false;
        const showLetter = useAlias && this.gamepad.showProtocolLetter;
        ctx.font = `500 ${faceSize}px 'Kufam', monospace`;
        ctx.textBaseline = "middle";
        ctx.textAlign = "center";
        ctx.fillStyle = p.label;
        /* nudge the alias up only when the letter shares the face */
        ctx.fillText(useAlias ? alias : this.id, this.getX(ctx), this.getY(ctx) - (showLetter ? r * 0.16 : 0));

        if (showLetter) {
            ctx.font = `400 ${Math.max(9, Math.floor(r * 0.42))}px 'Kufam', monospace`;
            ctx.fillStyle = p.alt;
            ctx.fillText(this.id, this.getX(ctx), this.getY(ctx) + r * 0.42);
        }

        /* The alt-text hint is a SECOND sub-label. When the protocol letter is
         * already drawn under the alias, showing both stacks two glyphs in the
         * same spot (C over 1, ▲ over A) and reads as a rendering bug. One
         * sub-label at a time: the letter wins because it carries the firmware
         * mapping. */
        if ((this.altText !== null) && (this.gamepad.showAltText) && !showLetter) {
            ctx.beginPath();
            ctx.font = `400 ${Math.max(12, Math.floor(r * 0.45))}px 'Kufam', monospace`;
            ctx.textBaseline = "middle";
            ctx.textAlign = "center";
            ctx.fillStyle = p.alt;
            let ax = this.getX(ctx);
            let ay = this.getY(ctx);
            switch (this.altTextAlign) {
                case "left":
                    ax -= (this.getScaleY(ctx) * 13);
                    break;
                case "right":
                    ax += (this.getScaleY(ctx) * 13);
                    break;
                case "top":
                    ay -= (this.getScaleY(ctx) * 13);
                    break;
                case "bottom":
                    ay += (this.getScaleY(ctx) * 13);
                    break;
            }
            ctx.fillText(this.altText, ax, ay);
        }
    }

}

export class GamepadJoystick extends TouchElement {
    type = "GamepadJoystick";
    mouseX = 0;
    mouseY = 0;
    cR = 0;
    cX = 0;
    cY = 0;

    #lockX;
    #lockY;

    #pressedKeys = {};

    constructor(opts) {
        let _opts = Object.assign({
            lockX: false,
            lockY: false,
            autoCenter: true,
            bindUp: null,
            bindLeft: null,
            bindRight: null,
            bindDown: null
        }, opts);
        super(opts);
        this.#lockX = _opts.lockX;
        this.#lockY = _opts.lockY;
        this.bindUp = _opts.bindUp;
        this.bindLeft = _opts.bindLeft;
        this.bindRight = _opts.bindRight;
        this.bindDown = _opts.bindDown;
    }

    init() {
        if (this.bindUp !== null) {
            this.gamepad.registerKeybinding(this.bindUp, this);
        }
        if (this.bindLeft !== null) {
            this.gamepad.registerKeybinding(this.bindLeft, this);
        }
        if (this.bindRight !== null) {
            this.gamepad.registerKeybinding(this.bindRight, this);
        }
        if (this.bindDown !== null) {
            this.gamepad.registerKeybinding(this.bindDown, this);
        }
    }

    isKeyPressed(key) {
        return ((key !== null)
                && (this.#pressedKeys.hasOwnProperty(key))
                && (this.#pressedKeys[key] > 0));
    }

    createTouchEventObject(action) {
        return {
            id: this.id,
            action: action,
            type: this.type,
            x: Math.round((this.mouseX / this.cR) * 100),
            y: Math.round((this.mouseY / this.cR) * 100)
        }
    }

    setActive(e) {
        super.setActive(e, false);
        if (e.hasOwnProperty("key")) {
            if (!this.#pressedKeys.hasOwnProperty(e.key)) {
                this.#pressedKeys[e.key] = 0;
            }
            if (["start"].includes(e.type)) {
                this.#pressedKeys[e.key]++;
            }
            if (["end", "cancel"].includes(e.type)) {
                this.#pressedKeys[e.key]--;
            }
        }

        let max = this.cR
        if (!this.#lockX) {
            if (e.hasOwnProperty("x")) {
                this.mouseX = this.cX - this.gamepad.stage.screenToCanvasX(e.x);
                this.mouseX = Math.min(Math.abs(this.mouseX), max) * Math.sign(this.mouseX); 
                this.mouseX *= -1;
            }
            if (this.isKeyPressed(this.bindLeft)) { this.mouseX = -max; } 
            if (this.isKeyPressed(this.bindRight)) { this.mouseX = max; }
            if (this.isKeyPressed(this.bindLeft) && this.isKeyPressed(this.bindRight)) { this.mouseX = 0; }
            if (!this.isActive) { this.mouseX = 0; }
        }
        if (!this.#lockY) {
            if (e.hasOwnProperty("y")) {
                this.mouseY = this.cY - this.gamepad.stage.screenToCanvasY(e.y);
                this.mouseY = Math.min(Math.abs(this.mouseY), max) * Math.sign(this.mouseY); 
            } 
            if (this.isKeyPressed(this.bindUp)) { this.mouseY = max; } 
            if (this.isKeyPressed(this.bindDown)) { this.mouseY = -max; }
            if (this.isKeyPressed(this.bindUp) && this.isKeyPressed(this.bindDown)) { this.mouseY = 0; }
            if (!this.isActive) { this.mouseY = 0; }
        }

        let action = "touchmove";
        if (this.isActive && (this.touchCount == 1) && (e.type === "start")) {
            action = "touchstart";
        }
        if (!this.isActive) {
            action = "touchend";
        }
        this.gamepad.handleTouchEventCallbacks(this.createTouchEventObject(action));
    }

    draw(ctx) {
        this.cX = this.getX(ctx);
        this.cY = this.getY(ctx);
        /* instant press state (no lerp - see GamepadButton.draw) */
        this.cR = this.getScale(ctx) * 25 * this.scale * (this.isActive ? 0.95 : 1);

        const p = canvasPalette(ctx);
        this.path = new Path2D();
        this.path.arc(this.cX, this.cY, this.cR, 0, 4*Math.PI, true);
        if (this.isActive) {
            ctx.fillStyle = p.active;
        } else {
            ctx.fillStyle = p.idle;
        }
        ctx.fill(this.path);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = p.idleStroke;
        ctx.stroke(this.path);

        ctx.beginPath();
        ctx.arc(this.cX + this.mouseX, this.cY - this.mouseY, this.getScale(ctx) * 15 * this.scale, 0, 4*Math.PI, true);
        ctx.fillStyle = p.label;
        ctx.globalAlpha = 0.25;
        ctx.fill();
        ctx.globalAlpha = 1;

    }

}

/* Gamepad axes use maths orientation (y = -1 is UP); the on-screen knob
 * uses screen orientation (positive = UP, drawn at cY - mouseY). This pure
 * mapping converts one to the other; unit-tested against the reported
 * "stick up shows down" regression. The `|| 0` normalises -0 to 0 so
 * strict-equality tests and downstream math stay clean. */
export function joystickKnobOffset(nx, ny, radius) {
    return { x: nx * radius || 0, y: -(ny * radius) || 0 };
}

import { LAYOUTS, LAYOUTS_PORTRAIT } from "./layouts.js";
import { applyCustom, loadCustom } from "./layouteditor.js";

export class Gamepad {
    stage;
    #width;
    #height;
    /* Layout editor flag (W9): while true, touch handlers stop driving
     * controls and the editor's own pointer handlers take over (edge E2). */
    editMode = false;

    #touches = {};
    #keybindings = {};
    #keystates = {};
    #touchEventCallbacks = [];
    /* Mirrors of stage elements for external-input visual feedback
     * (setElementActive/setJoystickAxes). CanvasStage's #elements is
     * private, so we keep our own registration here. Declared before the
     * ctor body runs: CanvasStage's repaint loop can tick immediately. */
    registeredElements = [];

    showDebug = false;
    showAltText = true;
    /* The micro:bit protocol letter stays visible under the alias by default
     * (PLAN Q6): the screen means something without breaking the MakeCode map. */
    showProtocolLetter = true;
    /* Alias mode is the default; Raw hides the whole alias layer. */
    showAliases = true;
    enableVibration = true;

    /* Multi-robot (PLAN §4.4): interactive=false makes this a display-only
     * gamepad - no touch/mouse/keyboard listeners, so a player canvas shows
     * that slot's controller input without reacting to THIS device's touch.
     * All other APIs (draw/setElementActive/setJoystickAxes/refreshLayout)
     * work unchanged. */
    interactive = true;

    constructor(node, { interactive = true, stageId = "GamePad" } = {}) {
        this.interactive = interactive;
        const target = node || document.querySelector(".gamepad-wrapper");
        this.stage = new CanvasStage(stageId, target);
        if (!interactive) { this.stage.canvas.classList.add("in-grid"); }
        /* knob-motion probe for the stage's repaint loop (fast cadence) */
        this.stage.onKnobProbe = () => this._knobsMoving();
        if (interactive) { this.addEventListeners(); }
    }

    /* Any joystick whose knob is not centred? */
    /* Anything animating? Only joystick knobs mid-move (presses are now
     * instant - no ease to wait out). */
    _knobsMoving() {
        for (const el of this.registeredElements) {
            if (el instanceof GamepadJoystick && (el.mouseX !== 0 || el.mouseY !== 0)) { return true; }
        }
        return false;
    }

    addEventListeners() {
        let ev = ["keydown", "keyup"];
        for(var e in ev) {
            document.addEventListener(ev[e], (e) => this.handleKeyEvent(e), false);
        }
        /* passive:false is REQUIRED - we preventDefault() to stop scroll/
         * double-tap handling, and passive listeners delay/prevent that
         * (contributes to the "press feels delayed" report) */
        ev = ["touchstart", "touchend", "touchcancel", "touchmove"];
        for(var e in ev) {
            this.stage.canvas.addEventListener(ev[e], (e) => this.handleTouchEvent(e), { passive: false });
        }
        ev = ["mousedown", "mouseup", "mousemove"];
        for(var e in ev) {
            this.stage.canvas.addEventListener(ev[e], (e) => this.handleMouseEvent(e), false);
        }
    }

    /* Used by stage elements to register themselves with some keybinding */
    registerKeybinding(binding, element) {
        this.#keybindings[binding] = element;
    }

    /* Event handler for keyboard events */
    handleKeyEvent(e) {
        const typedict = {"keydown": "start", "keyup": "end"}
        if (!this.#keystates.hasOwnProperty(e.keyCode)) {
            this.#keystates[e.keyCode] = {pressed: false};
        }
        if (this.#keybindings.hasOwnProperty(e.key)) {
            let id = `Key ${e.key}`
            let target = this.#keybindings[e.key];
            let gtEvent = {
                touchId: id,
                key: e.key,
                type: typedict[e.type]
            };
            switch (e.type) {
                case "keydown":
                    if (this.#keystates[e.keyCode].pressed) { return; }
                    this.#keystates[e.keyCode].pressed = true;

                    this.#touches[id] = {};
                    this.#touches[id].target = target;
                    if (this.#touches[id].hasOwnProperty("target")
                        && this.#touches[id].target != null) {
                        this.#touches[id].target.setActive(gtEvent);
                    }
                    break;
                case "keyup":
                    if (!this.#keystates[e.keyCode].pressed) { return; }
                    this.#keystates[e.keyCode].pressed = false;

                    if (this.#touches[id].hasOwnProperty("target")
                        && this.#touches[id].target != null) {
                        this.#touches[id].target.setActive(gtEvent);
                    }
                    delete this.#touches[id];
                    break;
            }
        }
        this.stage.touches = this.#touches;
        this.debugTouches();
    }

    /* Event handler for mouse events, will just translate the event to a more common form
     * before further processing. */
    handleMouseEvent(e) {
        if (this.editMode) { return; } // editor owns the canvas (edge E2)
        const typedict = {"mousedown": "start", "mouseup": "end", "mousemove": "move"}
        this.processGamepadTouchEvent({
            x: e.clientX,
            y: e.clientY,
            touchId: "mouse",
            type: typedict[e.type]
        });
    }

    /* Event handler for touch events, will just translate the event to a more common form
     * before further processing. */
    handleTouchEvent(e) {
        if (this.editMode) { return; } // editor owns the canvas (edge E2)
        e.preventDefault();
        const typedict = {"touchstart": "start", "touchend": "end", "touchcancel": "end", "touchmove": "move"}
        for (let i = 0; i < e.changedTouches.length; i++) {
            let touch = e.changedTouches[i];
            this.processGamepadTouchEvent({
                x: touch.clientX,
                y: touch.clientY,
                touchId: touch.identifier,
                type: typedict[e.type]
            });
        }
    }

    /* Event handler for processing standarized touch/mouse events. */
    processGamepadTouchEvent(gtEvent) {
        let target = this.stage.getTarget(gtEvent.x, gtEvent.y)
        switch (gtEvent.type) {
            case "start":
                this.#touches[gtEvent.touchId] = {};
                this.#touches[gtEvent.touchId].target = target;
            case "move":
                if (this.#touches.hasOwnProperty(gtEvent.touchId)) {
                    this.#touches[gtEvent.touchId].x = gtEvent.x;
                    this.#touches[gtEvent.touchId].y = gtEvent.y;

                    if (this.#touches[gtEvent.touchId].hasOwnProperty("target")
                        && this.#touches[gtEvent.touchId].target != null) {
                        this.#touches[gtEvent.touchId].target.setActive(gtEvent);
                    }
                }
                break;

            case "end":
            case "cancel": {
                /* A release can arrive for a touch we never saw start:
                 *  - a `mouseup` with no matching `mousedown` (pointer left
                 *    the canvas, then released elsewhere)
                 *  - a `touchend` for an identifier already removed
                 *  - an OS-cancelled gesture racing a release (call arrives)
                 *  - a layout switch wiping the bookkeeping mid-gesture
                 * Reading .hasOwnProperty on the missing entry threw a
                 * TypeError inside a canvas listener, aborting the rest of
                 * the handler. Nothing to release here, so just stop. */
                const tracked = this.#touches[gtEvent.touchId];
                if (!tracked) { break; }
                if (tracked.target != null) {
                    tracked.target.setActive(gtEvent);
                }
                delete this.#touches[gtEvent.touchId];
                break;
            }

            default:
                console.log("Unknown touch event", gtEvent.type);
        }
        this.stage.touches = this.#touches;
        this.debugTouches();
    }

    /* Update the debug text with all current touches */
    debugTouches() {
        let s = "";
        if (this.showDebug) {
            for (const [i, t] of Object.entries(this.#touches)) {
                s += `[${i}] `
                if (t.hasOwnProperty("x")) {
                    s += `x: ${Math.round(t.x, 2)}, y: ${Math.round(t.y)},`
                }
                s += `target: ${t.target ? t.target.id : null}\n`;
            }
        }
        document.querySelector(".gamepad-touches").innerHTML = s;
    }

    /* Used by elements to process callbacks on actions to outside the gamepad */
    handleTouchEventCallbacks(e) {
        if (this.enableVibration && ["touchstart", "touchend"].includes(e.action)) {
            try {
                window.navigator.vibrate(5);
            } catch (e) {
                console.error(e);
            }
        }
        for (let i = 0; i < this.#touchEventCallbacks.length; i++) {
            this.#touchEventCallbacks[i](e);
        }
    }

    /* Register a method as a callback for gamepad touch events */
    onTouchEvent(callback) {
        this.#touchEventCallbacks.push(callback);
    }

    /* Add a list of elements to the gamepad stage */
    addElements(elements) {
        for (let i = 0; i < elements.length; i++) {
            elements[i].gamepad = this;
            this.stage.addElement(elements[i]);
            this.registeredElements.push(elements[i]);
        }
    }

    /* Remove a list of elements from the gamepad stage by id */
    removeElementsById(elementIds) {
        for (let i = 0; i < elementIds.length; i++) {
            this.stage.removeElementById(elementIds[i]);
            const at = this.registeredElements.findIndex(e => e.id === elementIds[i]);
            if (at >= 0) { this.registeredElements.splice(at, 1); }
        }
    }

    /* Remove all elements from the gamepad stage */
    removeAllElements() {
        this.stage.removeAllElements();
        this.registeredElements.splice(0, this.registeredElements.length);
    }

    /* Initialize gamepad with a predefined layout.
     * Orientation-aware (W6): portrait variants for layouts 1/2/4; layout 9
     * keeps its landscape arrangement. User overrides from the layout editor
     * (W9) are stored per orientation (FIX.md #5) so dragged landscape
     * positions never leak into portrait. */
    setGamepadLayout(variant) {
        console.debug(`Setting the gamepad layout to ${variant}, deleting all current elements.`);
        this.currentLayoutId = variant;
        this.removeAllElements();
        const portrait = this.stage.isPortrait();
        this.currentOrientationKey = variant + (portrait ? ":p" : "");
        const source = (portrait && LAYOUTS_PORTRAIT[variant]) ? LAYOUTS_PORTRAIT[variant] : (LAYOUTS[variant] || []);
        const rows = applyCustom(this.currentOrientationKey, source, loadCustom());
        for (const row of rows) {
            let element;
            if (row.kind === "square") {
                element = new Square(row);
            } else if (row.kind === "joystick") {
                element = new GamepadJoystick(row);
            } else {
                element = new GamepadButton(row);
            }
            if (typeof row.scale === "number") { element.scale = row.scale; }
            this.addElements([element]);
        }
    }

    /* Re-apply the current layout (orientation flip, editor change). */
    refreshLayout() {
        if (this.currentLayoutId) { this.setGamepadLayout(this.currentLayoutId); }
    }

    /* --------------------------------------------------------------------
     * External input support (PLAN 4.6 / 2.11).
     * These let controller.js light up on-screen controls and move the
     * on-screen joystick knob without synthesising DOM touch events.
     * -------------------------------------------------------------------- */

    /* Find a registered stage element by id. */
    #findElement(id) {
        const stage = this.stage;
        // CanvasStage keeps #elements private; walk via a redraw-safe probe:
        // getTarget uses collides(), so instead we track elements ourselves.
        for (const element of this.registeredElements) {
            if (element.id === id) { return element; }
        }
        return null;
    }

    /* Set the pressed/active visual state of an on-screen control by id.
     * NOTE: this is a Gamepad method; notifyActivity/scheduleFrame live on
     * CanvasStage (this.stage). Calling them unqualified threw a TypeError
     * on every controller press, and poll()'s rAF chain died with it -
     * that was the "controller pairs but no input" bug. */
    setElementActive(id, isActive) {
        const element = this.#findElement(id);
        if (!element) { return; }
        if (element.isActive !== isActive) {
            element.isActive = isActive;
            if (this.stage && this.stage.notifyActivity) {
                this.stage.notifyActivity(isActive ? 1 : -1);
            }
        }
    }

    /* Move an on-screen joystick knob by normalized axes (-1..1).
     * No-ops until the element has been drawn once (cR === 0, edge 6.20).
     * Gamepad axes use maths orientation (y = -1 is UP); the on-screen knob
     * uses screen orientation (positive = UP, drawn at cY - mouseY), hence
     * the y inversion. See joystickKnobOffset() and its unit test. */
    setJoystickAxes(id, nx, ny) {
        const element = this.#findElement(id);
        if (!element || !(element instanceof GamepadJoystick)) { return; }
        if (!element.cR) { return; }
        const offset = joystickKnobOffset(nx, ny, element.cR);
        element.mouseX = Math.max(-element.cR, Math.min(element.cR, offset.x));
        element.mouseY = Math.max(-element.cR, Math.min(element.cR, offset.y));
        if (this.stage && this.stage.scheduleFrame) { this.stage.scheduleFrame(); }
    }

    /* Reset any externally-forced visual state (layout switches, etc.). */
    clearExternalState() {
        for (const element of this.registeredElements) {
            element.isActive = false;
            if (element instanceof GamepadJoystick) {
                element.mouseX = 0;
                element.mouseY = 0;
            }
        }
    }

}
