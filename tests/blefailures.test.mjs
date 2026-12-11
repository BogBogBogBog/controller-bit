/*
 * BLE failure modes beyond the plain overlap case.
 *
 * Two ways a single flaky GATT moment becomes a permanent, silent fault:
 *
 *  1. A write that REJECTS (not overlaps) is dropped on the floor. The pump
 *     moves on to the next job, so the rejected event is never retried and the
 *     robot never learns about it. The realistic trigger is a transient
 *     "GATT Server is disconnected" / "GATT operation failed" while the link
 *     is actually still up. Worst case: a DOWN is the event that vanishes.
 *
 *  2. Reconnecting re-binds `this.device`, but the PREVIOUS device keeps the
 *     `gattserverdisconnected` listener it was given. When that stale device
 *     finally drops (powers off, goes out of range - often long after you
 *     moved on), its handler tears down the CURRENT connection's pump. The
 *     live link then accepts events into a queue nothing drains: connected,
 *     no control, no error.
 *
 * Both are asserted on the bytes that reach the characteristic.
 */
import "./helpers/dom-stub.mjs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import { test } from "node:test";
import assert from "node:assert/strict";

const { uBitBLE } = await import("../src/js/uBit.js");

const CLIENT_EVENT = "e95d5404-251d-470a-a062-fa1922dfa9a8";

/**
 * A fake device. `failNext` makes that many writeValue calls reject with a
 * realistic transient GATT error instead of succeeding.
 */
function fakeDevice(id, { failNext = 0 } = {}) {
    const written = [];
    let connected = false;
    let failuresLeft = failNext;
    const listeners = {};
    const charFor = (uuid) => ({
        uuid,
        async writeValue(data) {
            if (failuresLeft > 0) {
                failuresLeft--;
                throw new Error("GATT Server is disconnected. Cannot perform GATT operations.");
            }
            await new Promise((r) => setTimeout(r, 1));
            if (uuid === CLIENT_EVENT) {
                written.push(Array.from(new Uint16Array(data.buffer || data)));
            }
        },
        async startNotifications() {},
        addEventListener() {},
    });
    const server = {
        getPrimaryService: async (uuid) => ({
            uuid,
            getCharacteristic: async (c) => charFor(c),
        }),
    };
    const device = {
        id,
        name: `BBC micro:bit [${id}]`,
        gatt: {
            get connected() { return connected; },
            async connect() { connected = true; return server; },
            disconnect() { connected = false; fire("gattserverdisconnected", {}); },
        },
        addEventListener(type, cb) { (listeners[type] ||= []).push(cb); },
        __written: written,
    };
    function fire(type, ev) { (listeners[type] || []).forEach((cb) => cb(ev)); }
    device.__fire = fire;
    return device;
}

const codes = (device) => device.__written.filter((b) => b[0] === 1104).map((b) => b[1]);

test("BLE: a transient write rejection must not silently lose the event", async () => {
    const device = fakeDevice("flaky", { failNext: 1 });
    globalThis.navigator.bluetooth = {
        requestDevice: async () => device,
        getDevices: async () => [device],
    };
    const ubit = new uBitBLE("slot-flaky");
    await ubit.searchDevice();

    ubit.sendEvent(1104, 1);          // A down - this write rejects
    await new Promise((r) => setTimeout(r, 200));
    ubit.sendEvent(1104, 2);          // A up - succeeds
    await new Promise((r) => setTimeout(r, 200));

    /* The DOWN must still reach the robot. FIFO also has to hold: an UP that
     * overtakes its own DOWN would leave the robot believing A is pressed. */
    assert.deepEqual(codes(device), [1, 2],
        `a rejected write was dropped instead of retried (wire: ${JSON.stringify(codes(device))})`);

    ubit.disconnect();
    await new Promise((r) => setTimeout(r, 80));
});

test("BLE: a stale device's disconnect does not kill the live connection's pump", async () => {
    const devA = fakeDevice("A");
    const devB = fakeDevice("B");
    let current = devA;
    globalThis.navigator.bluetooth = {
        requestDevice: async () => current,
        getDevices: async () => [devA, devB],
    };
    const ubit = new uBitBLE("slot-stale");
    await ubit.searchDevice();        // connects to A
    ubit.sendEvent(1104, 1);
    await new Promise((r) => setTimeout(r, 150));

    current = devB;
    await ubit.searchDevice();        // user reconnects; now on B
    ubit.sendEvent(1104, 3);
    await new Promise((r) => setTimeout(r, 150));
    assert.deepEqual(codes(devB), [3], "reconnect did not reach the new device");

    /* The abandoned device A powers off. This must not touch B's link. */
    devA.gatt.disconnect();
    await new Promise((r) => setTimeout(r, 150));

    ubit.sendEvent(1104, 5);
    await new Promise((r) => setTimeout(r, 300));

    assert.deepEqual(codes(devB), [3, 5],
        `the stale device's disconnect killed the live pump: after it dropped, nothing drains (wire: ${JSON.stringify(codes(devB))})`);

    ubit.disconnect();
    await new Promise((r) => setTimeout(r, 80));
});

setTimeout(() => process.exit(0), 8000);
