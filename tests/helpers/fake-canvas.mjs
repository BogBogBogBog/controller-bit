/*
 * Real-geometry canvas fake for jsdom boot tests.
 *
 * The app draws controls onto a <canvas> and hit-tests touches with
 * ctx.isPointInPath(path, x, y). A stub that always returns false makes
 * every touch test vacuous (no element is ever hit), and a stub that always
 * returns true makes them meaningless. This fake records the shape each
 * Path2D was last built with and answers containment honestly, so a touch at
 * a control's coordinates really selects that control.
 *
 * Also patches getComputedStyle so CanvasStage.resize() sees a real size
 * instead of 0x0 (jsdom returns "" for unstyled elements, which the app
 * parses to 0 and then scales every control by zero).
 */

export function installCanvasGeometry(window, { width = 800, height = 400 } = {}) {
    const { document } = window;

    class FakePath2D {
        constructor() { this.shape = null; }
        arc(x, y, r) { this.shape = { kind: "arc", x, y, r }; }
        rect(x, y, w, h) { this.shape = { kind: "rect", x, y, w, h }; }
        moveTo() {}
        lineTo() {}
        closePath() {}
    }
    window.Path2D = FakePath2D;

    function insidePath(path, x, y) {
        const s = path && path.shape;
        if (!s) { return false; }
        if (s.kind === "arc") {
            return Math.hypot(x - s.x, y - s.y) <= s.r;
        }
        return x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h;
    }

    const oe = document.createElement.bind(document);
    document.createElement = (tag) => {
        const el = oe(tag);
        if (tag === "canvas") {
            const ctx = {
                canvas: el,
                clearRect() {}, beginPath() {}, arc() {}, rect() {},
                fill() {}, stroke() {}, fillText() {},
                isPointInPath(path, x, y) { return insidePath(path, x, y); },
                set fillStyle(v) {}, get fillStyle() { return ""; },
                set strokeStyle(v) {}, get strokeStyle() { return ""; },
                set font(v) {}, get font() { return ""; },
                set lineWidth(v) {}, get lineWidth() { return 1; },
                set textAlign(v) {}, get textAlign() { return "start"; },
                set textBaseline(v) {}, get textBaseline() { return "alphabetic"; },
                set globalAlpha(v) {}, get globalAlpha() { return 1; },
            };
            el.getContext = () => ctx;
            el.width = width;
            el.height = height;
        }
        return el;
    };

    /* CanvasStage.resize() reads computed height/width and parses "Npx" */
    const realGCS = window.getComputedStyle.bind(window);
    window.getComputedStyle = (el, pseudo) => {
        const cs = realGCS(el, pseudo);
        if (el && el.tagName === "CANVAS") {
            return new Proxy(cs, {
                get(target, prop) {
                    if (prop === "getPropertyValue") {
                        return (name) => (name === "height" ? `${height}px`
                            : name === "width" ? `${width}px`
                            : target.getPropertyValue(name));
                    }
                    const v = target[prop];
                    return typeof v === "function" ? v.bind(target) : v;
                },
            });
        }
        return cs;
    };

    return { width, height };
}

/** jsdom has no TouchEvent: fabricate the shape the app reads. */
export function fireTouch(window, canvas, type, touches) {
    const ev = new window.Event(type, { bubbles: true, cancelable: true });
    const list = touches.map((t) => ({
        identifier: t.id,
        clientX: t.x, clientY: t.y,
        pageX: t.x, pageY: t.y,
        target: canvas,
    }));
    ev.changedTouches = list;
    ev.touches = list;
    ev.preventDefault = () => {};
    canvas.dispatchEvent(ev);
}

/**
 * Canvas-space centre of a drawn element. Uses the same virtual->device-pixel
 * maths the app uses, so a touch fired here really lands on that control.
 */
export function centre(element, width = 800, height = 400) {
    const ctx = { canvas: { width, height } };
    return { x: element.getX(ctx), y: element.getY(ctx) };
}
