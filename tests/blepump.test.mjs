/*
 * BLE pump lifecycle tests - the "connects but doesn't control" regression
 * (2.2.0-2.4.4): #onConnect fired BEFORE the EventService was fetched, so
 * the per-connection pump never started and queued writes never drained.
 *
 * These tests simulate the exact Web Bluetooth call order of a real
 * connection and assert the ORIGINAL repo's observable contract:
 *   a sendEvent() queued write MUST be drained by the pump after connect.
 */
import "./helpers/dom-stub.mjs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import { test } from "node:test";
import assert from "node:assert/strict";

const { uBitBLE } = await import("../src/js/uBit.js");

/** A fake Web Bluetooth device with recording characteristics. */
function fakeDevice() {
    const written = [];
    let connected = false;
    const listeners = {};
    const charFor = (charUuid) => ({
        uuid: charUuid,
        writeValue: async (data) => {
            written.push({ char: charUuid, bytes: Array.from(new Uint16Array(data.buffer || data)) });
        },
        startNotifications: async () => {},
        addEventListener: () => {},
    });
    const fakeServer = {
        getPrimaryService: async (uuid) => ({
            uuid,
            getCharacteristic: async (charUuid) => charFor(charUuid),
        }),
    };
    const device = {
        id: "test-device-1",
        name: "BBC micro:bit [vartovig]",
        gatt: {
            get connected() { return connected; },
            async connect() { connected = true; return fakeServer; },
            disconnect() { connected = false; fire("gattserverdisconnected", {}); },
        },
        addEventListener(type, cb) { (listeners[type] ||= []).push(cb); },
        __writes: written,
    };
    function fire(type, ev) { (listeners[type] || []).forEach((cb) => cb(ev)); }
    device.__fire = fire;
    return device;
}

const EVENT_SERVICE = "e95d93af-251d-470a-a062-fa1922dfa9a8";
const CLIENT_EVENT = "e95d5404-251d-470a-a062-fa1922dfa9a8";

test("BLE: searchDevice drains queued writes - pump starts after services exist", async () => {
    const device = fakeDevice();
    const ubit = new uBitBLE("slot-test");
    let connectFired = false;
    ubit.onConnect(() => { connectFired = true; });

    /* stub requestDevice: the connection flow under test */
    const origNavigator = globalThis.navigator;
    globalThis.navigator.bluetooth = {
        requestDevice: async () => device,
        getDevices: async () => [device],
    };

    await ubit.searchDevice();

    /* the 2.2.0-2.4.4 regression: connect callback fired before services */
    assert.ok(connectFired, "#onConnect never fired");
    assert.ok(ubit.eventServiceAvailable, "EventService was not acquired");

    /* queue a DPAD event: A down (1) */
    ubit.sendEvent(1104, 1);
    /* pump runs at 40ms; allow 3 ticks */
    await new Promise((r) => setTimeout(r, 160));

    const evWrites = device.__writes.filter((x) => x.char === CLIENT_EVENT);
    assert.ok(evWrites.length >= 1,
        "QUEUED WRITE NEVER DRAINED - pump not running (the 'connects but cannot control' bug)");
    assert.deepEqual(evWrites[0].bytes, [1104, 1], "wrong bytes on the wire");

    /* cleanup: stop the pump so the test process can exit */
    ubit.disconnect();
    globalThis.navigator.bluetooth = undefined;
    await new Promise((r) => setTimeout(r, 100));
});

test("BLE: reattach (auto-reconnect) also drains queued writes", async () => {
    const device = fakeDevice();
    const ubit = new uBitBLE("slot-test2");
    globalThis.navigator.bluetooth = { getDevices: async () => [device] };

    await ubit.reattach(device);
    assert.ok(ubit.eventServiceAvailable, "EventService not acquired on reattach");

    ubit.sendEvent(1104, 3); // B down
    await new Promise((r) => setTimeout(r, 160));
    const evWrites = device.__writes.filter((x) => x.char === CLIENT_EVENT);
    assert.ok(evWrites.length >= 1, "reattach path never drains the queue");
    assert.deepEqual(evWrites[0].bytes, [1104, 3]);

    ubit.disconnect();
    globalThis.navigator.bluetooth = undefined;
    await new Promise((r) => setTimeout(r, 100));
});

test("BLE: writes go to the wire in FIFO order with real byte values", async () => {
    const device = fakeDevice();
    const ubit = new uBitBLE("slot-test3");
    globalThis.navigator.bluetooth = { requestDevice: async () => device, getDevices: async () => [device] };
    await ubit.searchDevice();

    /* rapid taps: A down, A up, B down - FIFO must be preserved (FIX.md #1) */
    ubit.sendEvent(1104, 1);
    ubit.sendEvent(1104, 2);
    ubit.sendEvent(1104, 3);
    await new Promise((r) => setTimeout(r, 200));

    const evWrites = device.__writes.filter((x) => x.char === CLIENT_EVENT);
    assert.ok(evWrites.length >= 3, "expected at least 3 drained writes");
    assert.deepEqual(evWrites.slice(0, 3).map((x) => x.bytes), [[1104, 1], [1104, 2], [1104, 3]],
        "FIFO order broken on the wire");

    ubit.disconnect();
    globalThis.navigator.bluetooth = undefined;
    await new Promise((r) => setTimeout(r, 100));
});

setTimeout(() => process.exit(0), 5000);
