/*
 * Minimal DOM stub so pure modules can be imported under Node's test
 * runner. Modules under test (bindings.js, controller.js helpers,
 * layouts.js, external-input.js) must not touch DOM at import time; this
 * stub only guards against accidental access. See PLAN.md 4.3-4.6, 7.
 */

const noop = () => {};

const elementStub = () => ({
    addEventListener: noop,
    removeEventListener: noop,
    appendChild: noop,
    setAttribute: noop,
    getAttribute: () => null,
    classList: { add: noop, remove: noop, contains: () => false },
    style: {},
    innerHTML: "",
    textContent: "",
    value: "",
    checked: false,
    querySelector: () => null,
    querySelectorAll: () => [],
});

globalThis.document = {
    createElement: elementStub,
    createTextNode: () => ({}),
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: () => null,
    addEventListener: noop,
    removeEventListener: noop,
    body: elementStub(),
    hidden: false,
};

globalThis.window = globalThis;
/* Node >=21 exposes a read-only global navigator; patch its properties in
 * place (assignment to globalThis.navigator throws). */
const nav = globalThis.navigator || {};
nav.bluetooth = undefined;
nav.getGamepads = undefined;
nav.serviceWorker = undefined;
nav.vibrate = undefined;
globalThis.addEventListener = noop;
globalThis.removeEventListener = noop;
globalThis.requestAnimationFrame = () => 0;
globalThis.cancelAnimationFrame = noop;
globalThis.localStorage = {
    _data: {},
    getItem(k) { return Object.prototype.hasOwnProperty.call(this._data, k) ? this._data[k] : null; },
    setItem(k, v) { this._data[k] = String(v); },
    removeItem(k) { delete this._data[k]; },
    clear() { this._data = {}; },
};
