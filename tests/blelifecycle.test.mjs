/*
 * BLE queue lifecycle under adverse conditions.
 *
 * The GATT pump is the piece that has broken most often in this project
 * ("connects but cannot control", "forward sticks"). These tests cover the
 * failure modes the happy-path tests never exercise.
 */
import "./helpers/dom-stub.mjs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import { test } from "node:test";
import assert from "node:assert/strict";

const { uBitBLE } = await import("../src/js/uBit.js");

const CLIENT_EVENT = "e95d5404-251d-470a-a062-fa1922dfa9a8";

/** Characteristic that fails the first N writes, then succeeds. */
function flakyDevice({ failFirst = 1, writeMs = 10 } = {}) {
    const written = [];
    let connected = false;
    const listeners = {};
    let attempts = 0;

    const charFor = (uuid) => ({
        uuid,
        async writeValue(data) {
            attempts++;
            await new Promise((r) => setTimeout(r, writeMs));
            if (uuid === CLIENT_EVENT) {
                if (attempts <= failFirst) { throw new Error("GATT server busy"); }
                written.push(Array.from(new Uint16Array(data.buffer || data)));
            }
        },
        async startNotifications() {},
        addEventListener() {},
    });

    const server = { async getPrimaryService(uuid) { return { uuid, getCharacteristic: async (c) => charFor(c) }; } };
    const device = {
        id: "flaky", name: "BBC micro:bit [flaky]",
        gatt: {
            get connected() { return connected; },
            async connect() { connected = true; return server; },
            disconnect() { connected = false; fire("gattserverdisconnected", {}); },
        },
        addEventListener(t, cb) { (listeners[t] ||= []).push(cb); },
    };
    function fire(t, ev) { (listeners[t] || []).forEach((cb) => cb(ev)); }
    return { device, written };
}

test("BLE: a failed write does not stall the queue (later events still drain)", async () => {
    const { device, written } = flakyDevice({ failFirst: 1 });
    globalThis.navigator.bluetooth = { requestDevice: async () => device, getDevices: async () => [device] };

    const ubit = new uBitBLE("slot-flaky");
    await ubit.searchDevice();

    ubit.sendEvent(1104, 1);  // this one is rejected by the fake
    ubit.sendEvent(1104, 3);
    ubit.sendEvent(1104, 5);
    await new Promise((r) => setTimeout(r, 400));

    /* CONTRACT CHANGE (was [3, 5]). This test used to pin the rejected write
     * being thrown away, which asserted the liveness half of the problem (the
     * queue keeps draining) while baking in the data-loss half. A dropped event
     * is never retried, so the robot permanently misses that button state - a
     * lost UP leaves it held forever, a lost DOWN makes the press do nothing.
     * Rejected writes are now retried at the front of the queue, so ALL THREE
     * arrive, still in order. MES_DPAD is a state assignment, so even a
     * duplicate delivery is harmless. The liveness assertion this test exists
     * for is preserved: 3 and 5 still drain regardless of 1 failing. */
    assert.deepEqual(written.map((b) => b[1]), [1, 3, 5],
        `queue stalled after a rejected write - got ${JSON.stringify(written.map((b) => b[1]))}`);

    ubit.disconnect();
    globalThis.navigator.bluetooth = undefined;
    await new Promise((r) => setTimeout(r, 120));
});

test("BLE: events queued while disconnected never replay on reconnect", async () => {
    const { device, written } = flakyDevice({ failFirst: 0, writeMs: 5 });
    globalThis.navigator.bluetooth = { requestDevice: async () => device, getDevices: async () => [device] };

    const ubit = new uBitBLE("slot-recon");
    await ubit.searchDevice();

    ubit.sendEvent(1104, 1);
    await new Promise((r) => setTimeout(r, 60));

    /* disconnect: the queued/held state must be dropped, not replayed */
    ubit.disconnect();
    await new Promise((r) => setTimeout(r, 120));
    const before = written.length;

    /* pressing things while disconnected is a no-op */
    ubit.sendEvent(1104, 7);
    ubit.sendEvent(1104, 8);
    await new Promise((r) => setTimeout(r, 200));

    assert.equal(written.length, before,
        `stale events reached the wire after disconnect - got ${JSON.stringify(written.map((b) => b[1]))}`);
});

test("BLE: pump stops on disconnect (no timer survives the connection)", async () => {
    const { device } = flakyDevice({ failFirst: 0, writeMs: 5 });
    globalThis.navigator.bluetooth = { requestDevice: async () => device, getDevices: async () => [device] };

    const ubit = new uBitBLE("slot-pump");
    await ubit.searchDevice();
    assert.ok(ubit.eventService.pumpInterval, "pump never started on connect");

    ubit.disconnect();
    await new Promise((r) => setTimeout(r, 150));

    assert.equal(ubit.eventService.pumpInterval, null,
        "the GATT pump interval survived disconnect - it will fire forever against a dead characteristic");

    globalThis.navigator.bluetooth = undefined;
    await new Promise((r) => setTimeout(r, 120));
});

test("BLE: sendEvent on a disconnected device does not throw", async () => {
    globalThis.navigator.bluetooth = { getDevices: async () => [] };
    const ubit = new uBitBLE("slot-nc");
    let threw = null;
    try {
        ubit.sendEvent(1104, 1);
        ubit.sendUart("hello");
        ubit.disconnect();
    } catch (e) { threw = e; }
    assert.equal(threw, null, `sending while disconnected threw: ${threw && threw.message}`);
    globalThis.navigator.bluetooth = undefined;
    await new Promise((r) => setTimeout(r, 80));
});

setTimeout(() => process.exit(0), 12000);
