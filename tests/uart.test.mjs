/*
 * UART receive path.
 *
 * UartService.getService() is STATIC, but its characteristicvaluechanged
 * listener calls `this.#onUartTx(e)`. In a static method `this` is the CLASS
 * (UartService), not an instance, and #onUartTx is a private INSTANCE method.
 * Accessing it throws:
 *   TypeError: Cannot read private member #onUartTx from an object whose
 *              class did not declare it
 *
 * That listener fires every time the robot sends anything back over UART
 * (serial.writeLine, serial.writeNumber, ...). So the app throws inside a
 * Web Bluetooth event handler on real hardware.
 */
import "./helpers/dom-stub.mjs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import { test } from "node:test";
import assert from "node:assert/strict";

const { uBitBLE } = await import("../src/js/uBit.js");

/** Device that lets us fire a UART notification at will. */
function deviceWithUart() {
    const listeners = [];
    let connected = false;
    const serverListeners = {};

    const charFor = (uuid) => ({
        uuid,
        async writeValue() {},
        async startNotifications() {},
        addEventListener(type, cb) { (serverListeners[uuid + ":" + type] ||= []).push(cb); },
    });

    const server = {
        async getPrimaryService(uuid) { return { uuid, getCharacteristic: async (c) => charFor(c) }; },
    };

    const device = {
        id: "uart-dev", name: "BBC micro:bit [uartd]",
        gatt: {
            get connected() { return connected; },
            async connect() { connected = true; return server; },
            disconnect() { connected = false; (listeners["gattserverdisconnected"] || []).forEach((cb) => cb({})); },
        },
        addEventListener(t, cb) { (listeners[t] ||= []).push(cb); },
    };

    return {
        device,
        fireUart(data) {
            /* the UART TX characteristic (6e400002) is notify-capable: the
             * micro:bit sends data to us on it */
            const key = "6e400002-b5a3-f393-e0a9-e50e24dcca9e:characteristicvaluechanged";
            for (const cb of (serverListeners[key] || [])) {
                const value = new DataView(new Uint8Array(data).buffer);
                cb({ target: { value } });
            }
        },
        uartListenerCount() {
            return (serverListeners["6e400002-b5a3-f393-e0a9-e50e24dcca9e:characteristicvaluechanged"] || []).length;
        },
    };
}

test("UART: a notification from the robot does not throw", async () => {
    const u = deviceWithUart();
    globalThis.navigator.bluetooth = { requestDevice: async () => u.device, getDevices: async () => [u.device] };

    const ubit = new uBitBLE("slot-uart");
    await ubit.searchDevice();
    assert.ok(ubit.isConnected(), "did not connect");

    /* the listener must actually be registered */
    assert.equal(u.uartListenerCount(), 1, "UART TX notification listener was never attached");

    /* the robot sends "hello\r\n" back - this is what threw */
    let threw = null;
    try {
        u.fireUart([104, 101, 108, 108, 111, 13, 10]);
    } catch (e) {
        threw = e;
    }
    assert.equal(threw, null, `UART notification threw: ${threw && threw.message}`);

    ubit.disconnect();
    globalThis.navigator.bluetooth = undefined;
    await new Promise((r) => setTimeout(r, 120));
});

test("UART: registered onUartTx handlers receive the received bytes", async () => {
    const u = deviceWithUart();
    globalThis.navigator.bluetooth = { requestDevice: async () => u.device, getDevices: async () => [u.device] };

    const ubit = new uBitBLE("slot-uart2");
    const got = [];
    ubit.onUartTx((payload) => got.push(payload));

    await ubit.searchDevice();
    assert.ok(ubit.isConnected(), "did not connect");

    u.fireUart([65, 66, 67]);
    await new Promise((r) => setTimeout(r, 60));

    assert.equal(got.length, 1, "the registered UART handler was never called");
    assert.deepEqual(got[0], [65, 66, 67], `handler got ${JSON.stringify(got[0])} instead of the bytes`);

    ubit.disconnect();
    globalThis.navigator.bluetooth = undefined;
    await new Promise((r) => setTimeout(r, 120));
});

setTimeout(() => process.exit(0), 8000);
