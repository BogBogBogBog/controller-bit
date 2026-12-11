/*
 * Are handleConnect / handleDisconnect safe for malformed events?
 *
 * Both read `e.gamepad.index` with no guard. A page that dispatches its own
 * gamepad event (tests, polyfills, extensions) sends a plain Event with no
 * `gamepad`, and some implementations omit it on `gamepaddisconnected`.
 * The throw happens inside a window listener, so it aborts
 * fireGamepadsChanged() for that event: the controller list and the
 * multi-robot cards silently stop refreshing.
 *
 * Instead of relying on a real event bus, this captures the listener that
 * controller.start() registers and calls it directly with the event shapes
 * a browser can deliver.
 */
import "./helpers/dom-stub.mjs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import { test } from "node:test";
import assert from "node:assert/strict";

const controller = await import("../src/js/controller.js");

const pad = {
    index: 0, id: "Pad", connected: true, mapping: "standard",
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    axes: [0, 0, 0, 0],
};
globalThis.navigator.getGamepads = () => [pad];

/* capture the listeners controller.start() installs */
const listeners = {};
globalThis.addEventListener = (type, cb) => { (listeners[type] ||= []).push(cb); };
globalThis.removeEventListener = () => {};

let changed = 0;
controller.onGamepadsChanged(() => { changed++; });
controller.start(() => {});

function fire(type, ev) {
    for (const cb of (listeners[type] || [])) { cb(ev); }
}

test("gamepaddisconnected without a gamepad payload does not throw", () => {
    const before = changed;
    let threw = null;
    try { fire("gamepaddisconnected", {}); } catch (e) { threw = e; }
    assert.equal(threw, null, `threw: ${threw && threw.message}`);
    assert.ok(changed > before, "fireGamepadsChanged never ran - the pad list would go stale");
});

test("gamepadconnected without a gamepad payload does not throw", () => {
    let threw = null;
    try { fire("gamepadconnected", {}); } catch (e) { threw = e; }
    assert.equal(threw, null, `threw: ${threw && threw.message}`);
});

test("a well-formed gamepadconnected is still handled", () => {
    const before = changed;
    fire("gamepadconnected", { gamepad: { index: 1, id: "Second Pad", connected: true } });
    assert.ok(changed > before, "a valid connect event stopped refreshing the pad list");
});

test("a well-formed gamepaddisconnected is still handled", () => {
    let threw = null;
    try { fire("gamepaddisconnected", { gamepad: { index: 1, id: "Second Pad", connected: false } }); }
    catch (e) { threw = e; }
    assert.equal(threw, null, `threw: ${threw && threw.message}`);
});

controller.stop();
setTimeout(() => process.exit(0), 3000);
