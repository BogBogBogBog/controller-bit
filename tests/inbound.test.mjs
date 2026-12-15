/*
 * Inbound feedback from the micro:bit (v2.7.0 T1.3).
 *
 * The app was write-only: uBitBLE.onUartTx existed and nothing subscribed. A
 * robot whose MakeCode program crashed looked exactly like a healthy one,
 * because silence was the only signal available.
 *
 * The decoder below is what turns the firmware's `serial.writeLine()` bytes
 * into lines. These tests feed it the shapes a real BLE characteristic
 * delivers - split mid-character, multiple lines per packet, a partial tail -
 * because that is what actually arrives over the wire.
 */
import "./helpers/dom-stub.mjs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanLine, createLineDecoder } from "../src/js/inbound.js";

const enc = (s) => new TextEncoder().encode(s);

test("INBOUND: complete lines in one chunk arrive one per line", () => {
    const out = [];
    const d = createLineDecoder({ onLine: (l) => out.push(l) });
    d.push(enc("hello\nworld\n"));
    assert.deepEqual(out, ["hello", "world"]);
    assert.equal(d.pending(), 0, "no partial line should be left");
});

test("INBOUND: a partial tail waits for the rest of the line", () => {
    const out = [];
    const d = createLineDecoder({ onLine: (l) => out.push(l) });
    d.push(enc("hel"));
    assert.deepEqual(out, [], "a partial line must not be emitted early");
    assert.equal(d.pending(), 3);
    d.push(enc("lo\n"));
    assert.deepEqual(out, ["hello"]);
    assert.equal(d.pending(), 0);
});

test("INBOUND: a multi-byte character split across packets still decodes", () => {
    /* BLE delivers whatever fits, so an em dash can arrive as two halves.
     * A naive per-packet decode turns that into mojibake. */
    const out = [];
    const d = createLineDecoder({ onLine: (l) => out.push(l) });
    const bytes = enc("robot ready \u2014 ok\n");
    const cut = 13;                       // inside the 3-byte em dash
    d.push(bytes.subarray(0, cut));
    assert.deepEqual(out, [], "nothing should be emitted before the newline");
    d.push(bytes.subarray(cut));
    assert.deepEqual(out, ["robot ready \u2014 ok"], "the em dash must survive the split");
});

test("INBOUND: several lines in one chunk all arrive", () => {
    const out = [];
    const d = createLineDecoder({ onLine: (l) => out.push(l) });
    d.push(enc("a\nb\nc\n"));
    assert.deepEqual(out, ["a", "b", "c"]);
});

test("INBOUND: blank lines are dropped, not shown as empty notifications", () => {
    const out = [];
    const d = createLineDecoder({ onLine: (l) => out.push(l) });
    d.push(enc("\n\nreal\n\n"));
    assert.deepEqual(out, ["real"]);
});

test("INBOUND: flush delivers a trailing partial line (e.g. on disconnect)", () => {
    const out = [];
    const d = createLineDecoder({ onLine: (l) => out.push(l) });
    d.push(enc("last words"));
    assert.deepEqual(out, []);
    d.flush();
    assert.deepEqual(out, ["last words"], "the final partial line should surface on flush");
    assert.equal(d.pending(), 0);
});

test("INBOUND: a runaway write without a newline is bounded, not buffered forever", () => {
    const out = [];
    const d = createLineDecoder({ onLine: (l) => out.push(l), maxBufferedBytes: 64 });
    d.push(enc("x".repeat(100)));          // never sends \n
    assert.equal(out.length, 1, "an over-long unterminated line must be emitted, not grow the buffer");
    assert.ok(d.pending() === 0, "the buffer should be released");
});

test("INBOUND: cleanLine trims, flattens and caps", () => {
    assert.equal(cleanLine("  hi  "), "hi");
    assert.equal(cleanLine("a\r\nb"), "a b", "embedded newlines flatten to one line");
    assert.equal(cleanLine("x".repeat(500)).length, 160, "long lines are capped for display");
    assert.equal(cleanLine(null), "");
    assert.equal(cleanLine(undefined), "");
});

test("INBOUND: invalid UTF-8 still surfaces rather than vanishing", () => {
    /* A crashing robot is exactly when garbled bytes matter: dropping them
     * would hide the one message the user needs. */
    const out = [];
    const d = createLineDecoder({ onLine: (l) => out.push(l) });
    d.push(Uint8Array.from([0x80, 0x80, 0x0a]));   // lone continuation bytes
    assert.equal(out.length, 1, "a garbled line must still be delivered");
});


test("INBOUND: the app actually subscribes, and a robot line reaches the UI", async () => {
    /* The decoder is useless unless main.js wires it up - that was the whole
     * bug: plumbing existed and nothing listened. This drives the app's real
     * subscription and asserts the text lands where a user can see it. */
    const { boot, wait } = await import("./helpers/harness.mjs");
    const { window, document } = await boot();

    const handlers = window.ubit.uartTxHandlers || [];
    assert.ok(handlers.length >= 1, "nothing subscribed to onUartTx - the app is write-only again");

    handlers[0](Array.from(new TextEncoder().encode("robot says hi\n")));
    await wait(80);

    const area = document.querySelector(".notification-area");
    assert.ok(area, "no notification area in the document");
    assert.match(area.textContent, /robot says hi/,
        "the robot's message never reached the UI: " + JSON.stringify(area.textContent));
});

setTimeout(() => process.exit(0), 30000);
