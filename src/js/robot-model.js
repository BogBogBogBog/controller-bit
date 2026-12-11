/*
 * Robot state model.
 *
 * The micro:bit firmware keeps a "which MES_DPAD buttons are down" table. That
 * table is the thing every input bug in this app has actually been about: the
 * UI thinks a button is held and the robot disagrees, or vice versa.
 *
 * Until now each test re-derived that table from the wire log with its own
 * ad-hoc loop, and every re-derivation disagreed slightly about session
 * boundaries - which is how a fuzzer ends up reporting its own modelling bugs
 * as app bugs. This module is the single, explicit model:
 *
 *   apply(write)        fold one BLE write into the modelled robot
 *   newSession()        a connection ended: the firmware's table is only
 *                       reachable over the old link, so the app must repair it
 *                       on the next connect
 *   held()              what the robot currently believes is DOWN
 *   missingReleases()   DOWNs this session sent that it never released -
 *                       i.e. the exact repairs the next connect owes it
 *
 * It is deliberately dumb data + pure functions so tests can assert against it
 * instead of re-implementing it.
 */

export const MES_DPAD_CONTROLLER_ID = 1104;

/** code -> control id ("A".."4"), matching bindings.js CONTROL_CODES. */
export const CONTROL_BY_CODE = {
    1: "A", 2: "A", 3: "B", 4: "B", 5: "C", 6: "C", 7: "D", 8: "D",
    9: "1", 10: "1", 11: "2", 12: "2", 13: "3", 14: "3", 15: "4", 16: "4",
};

export const isDownCode = (code) => code % 2 === 1;

export function createRobotModel() {
    /** controls the firmware currently believes are DOWN */
    const believed = new Set();
    /** DOWNs sent on the CURRENT session with no matching UP yet */
    const unreleased = new Set();
    /** every write ever, for replay/assertions */
    const log = [];
    let sessions = 1;

    /**
     * Fold one BLE write. `entry` is [controllerId, code] like the fake
     * characteristic records, or { session: n } to mark a connection change.
     */
    function apply(entry) {
        if (!entry) { return; }
        if (entry.session !== undefined) { newSession(entry.reason); return; }
        const [type, code] = entry;
        if (type !== MES_DPAD_CONTROLLER_ID) { return; }
        const control = CONTROL_BY_CODE[code];
        if (!control) { return; }
        log.push({ session: sessions, control, down: isDownCode(code) });
        if (isDownCode(code)) {
            believed.add(control);
            unreleased.add(control);
        } else {
            believed.delete(control);
            unreleased.delete(control);
        }
    }

    function applyAll(entries) {
        for (const e of entries) { apply(e); }
        return api;
    }

    /**
     * The connection ended. The firmware's table still holds whatever we last
     * told it, but we can no longer reach it, so the app owes it a repair on
     * the next connect. We keep `believed` (that is what the robot thinks) and
     * snapshot what is unreleased into `owed`.
     */
    let owed = new Set();
    function newSession(reason) {
        owed = new Set(unreleased);
        unreleased.clear();
        sessions += 1;
    }

    /** what the robot believes is DOWN right now */
    const held = () => new Set(believed);
    /** DOWNs sent this session with no UP yet */
    const inFlight = () => new Set(unreleased);
    /** releases the next connect must send, given the last session's DOWNs */
    const missingReleases = () => new Set(owed);
    /** a connect has happened: the owed repairs are now considered delivered */
    function settleReconnect() { owed = new Set(); }

    const api = {
        apply, applyAll, held, inFlight, missingReleases, settleReconnect,
        newSession,
        session: () => sessions,
        log: () => [...log],
        /** true when the robot believes nothing is held */
        idle: () => believed.size === 0,
    };
    return api;
}
