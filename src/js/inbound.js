/*
 * Inbound feedback from the micro:bit (v2.7.0 T1.3).
 *
 * Until now the app was write-only: uBitBLE.onUartTx existed, notifications
 * were started, and NOTHING subscribed. So the robot could be connected, its
 * MakeCode program could have crashed, and the UI would look exactly like a
 * healthy session - which is the same class of failure as the blank page and
 * the stranded UP event: silence where the user needed information.
 *
 * The micro:bit's UART TX axis carries whatever the firmware writes with
 * `serial.writeLine()`. This module turns that byte stream into lines and
 * hands them to the app, plus a heartbeat so "connected" can mean "and alive".
 *
 * Deliberately small: a byte buffer, a decoder, a callback. No protocol, no
 * message schema - the firmware decides what to say.
 */

/** Trim a line for display and cap it, so a runaway write cannot flood the UI. */
export function cleanLine(raw) {
    if (typeof raw !== "string") { return ""; }
    const oneLine = raw.replace(/[\r\n]+/g, " ").trim();
    return oneLine.length > 160 ? `${oneLine.slice(0, 157)}...` : oneLine;
}

/**
 * Incremental UTF-8 line splitter.
 *
 * Bytes arrive in arbitrary chunks and split anywhere, including mid-character,
 * so this keeps a byte buffer and decodes only whole lines. A line with broken
 * UTF-8 still surfaces (with replacement characters) rather than vanishing -
 * a garbled message from a crashing robot is exactly when you want to see it.
 */
export function createLineDecoder({ onLine, maxBufferedBytes = 4096 } = {}) {
    let buf = new Uint8Array(0);
    const decoder = new TextDecoder("utf-8", { fatal: false });

    const flush = (bytes) => {
        const text = decoder.decode(bytes);
        for (const line of text.split("\n")) {
            const clean = cleanLine(line);
            if (clean && onLine) { onLine(clean); }
        }
    };

    return {
        push(bytes) {
            if (!bytes || !bytes.length) { return; }
            const next = new Uint8Array(buf.length + bytes.length);
            next.set(buf, 0);
            next.set(bytes, buf.length);
            /* Split on the LAST newline: everything before it is complete lines,
             * the tail is a partial line waiting for more bytes. */
            let cut = -1;
            for (let i = next.length - 1; i >= 0; i--) {
                if (next[i] === 0x0a) { cut = i; break; }
            }
            if (cut === -1) {
                if (next.length > maxBufferedBytes) {
                    /* no newline in 4KB: emit what we have rather than grow */
                    flush(next);
                    buf = new Uint8Array(0);
                    return;
                }
                buf = next;
                return;
            }
            flush(next.subarray(0, cut + 1));
            buf = next.subarray(cut + 1);
        },
        /** Deliver a trailing partial line (e.g. on disconnect). */
        flush() {
            if (buf.length) { flush(buf); buf = new Uint8Array(0); }
        },
        pending: () => buf.length,
    };
}
