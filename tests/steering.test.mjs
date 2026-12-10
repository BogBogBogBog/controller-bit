/*
 * Steering regression (user: "steer forward -> forward-right -> right ->
 * forward ... the forward will not work any more").
 *
 * Real BLE serializes GATT operations: a second writeValue on the same
 * characteristic while the first is still pending is REJECTED by the
 * browser. The old pump fired every 40ms without awaiting, so during quick
 * steering the overlapping writes - typically the UP events - were dropped,
 * leaving the robot believing a button was still held. Pressing that
 * direction again then did nothing until you wiggled to release it.
 *
 * This test fakes that constraint (slow writes + rejection of overlap) and
 * asserts a complete steer sequence delivers every event, in order.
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
 * A device whose writeValue takes BLE_WRITE_MS and REJECTS a write that
 * starts while another is still in flight - the behaviour Chrome enforces
 * and the reason UP events were being lost.
 */
function strictDevice(written, onReject) {
    let connected = false;
    const listeners = {};
    let busy = false;
    const BLE_WRITE_MS = 90; // deliberately slower than the 40ms pump tick

    const charFor = (charUuid) => ({
        uuid: charUuid,
        writeValue: async (data) => {
            if (busy) {
                onReject();
                throw new Error("GATT operation already in progress");
            }
            busy = true;
            try {
                await new Promise((r) => setTimeout(r, BLE_WRITE_MS));
                if (charUuid === CLIENT_EVENT) {
                    written.push(Array.from(new Uint16Array(data.buffer || data)));
                }
            } finally {
                busy = false;
            }
        },
        startNotifications: async () => {},
        addEventListener: () => {},
    });

    const server = {
        getPrimaryService: async (uuid) => ({
            uuid,
            getCharacteristic: async (c) => charFor(c),
        }),
    };

    return {
        id: "u1", name: "BBC micro:bit [x]",
        gatt: {
            get connected() { return connected; },
            async connect() { connected = true; return server; },
            disconnect() { connected = false; (listeners.g || []).forEach((cb) => cb({})); },
        },
        addEventListener(t, cb) { (listeners[t] ||= []).push(cb); },
    };
}

test("STEER: every event survives a busy GATT characteristic (no dropped UPs)", async () => {
    const written = [];
    let rejects = 0;
    const device = strictDevice(written, () => { rejects++; });

    globalThis.navigator.bluetooth = { requestDevice: async () => device, getDevices: async () => [device] };
    const ubit = new uBitBLE("slot-steer");
    await ubit.searchDevice();
    assert.ok(ubit.isConnected(), "did not connect");

    /* forward (A down) -> forward-right (A up, D down) -> right (D stays)
     * -> forward again (D up, A down). This is the exact gesture that broke. */
    const sequence = [
        1,   // A down  (forward)
        2,   // A up    (leaving forward for forward-right)
        7,   // D down  (forward-right / right)
        8,   // D up    (leaving right)
        1,   // A down  (forward again - the one that stopped working)
        2,   // A up
    ];
    for (const code of sequence) {
        ubit.sendEvent(1104, code);
    }

    /* wait long enough for the sequential drain (6 writes x 90ms + slack) */
    await new Promise((r) => setTimeout(r, 6 * 90 + 400));

    const delivered = written.map((b) => b[1]);
    assert.equal(rejects, 0, `overlapping GATT writes were rejected ${rejects} time(s) - the pump is not serializing`);
    assert.deepEqual(delivered, sequence, `events lost or reordered, got ${JSON.stringify(delivered)}`);
    /* the critical assertion: after returning to forward, A must be DOWN */
    assert.equal(delivered[delivered.length - 2], 1, "final forward press never reached the robot");

    ubit.disconnect();
    globalThis.navigator.bluetooth = undefined;
    await new Promise((r) => setTimeout(r, 120));
});

test("STEER: a burst of events is not throttled to one per 40ms tick", async () => {
    const written = [];
    const device = strictDevice(written, () => {});
    globalThis.navigator.bluetooth = { requestDevice: async () => device, getDevices: async () => [device] };
    const ubit = new uBitBLE("slot-burst");
    await ubit.searchDevice();

    const burst = [1, 2, 3, 4, 5, 6, 7, 8];
    for (const code of burst) { ubit.sendEvent(1104, code); }

    /* 8 writes x 90ms ≈ 720ms if drained sequentially; allow 1.4s. The old
     * pump would need 8 x 40ms minimum but would also DROP most of them. */
    await new Promise((r) => setTimeout(r, 1500));
    assert.deepEqual(written.map((b) => b[1]), burst, `burst lost events: ${JSON.stringify(written.map((b) => b[1]))}`);

    ubit.disconnect();
    globalThis.navigator.bluetooth = undefined;
    await new Promise((r) => setTimeout(r, 120));
});

setTimeout(() => process.exit(0), 12000);
