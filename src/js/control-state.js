/*
 * Control state: the single source of truth for "which micro:bit button is
 * currently DOWN".
 *
 * WHY THIS EXISTS
 * Several independent input sources can hold the SAME control at the same
 * time:
 *
 *   - the pad's stick          (direction map: up    -> A)
 *   - the pad's face button    (button map:   btn 0 -> A)
 *   - a D-pad button           (default map also routes 12 -> A)
 *   - the on-screen joystick   (up -> A)
 *   - an on-screen A button
 *
 * The old code kept one flat Set of held control ids per source and sent
 * whatever that source did. Two sources holding "A" therefore produced
 * either a duplicate DOWN, or - worse - an UP from whichever source
 * released FIRST while the other was still physically held. The robot then
 * believed the button was released and the user had to "press it again".
 * That is the reported "forward stops working until I steer or press".
 *
 * A control is DOWN while AT LEAST ONE source holds it. Transitions are
 * emitted only when that aggregate changes, so downstream (BLE, on-screen
 * visuals, haptics) sees exactly one DOWN and one UP per physical gesture -
 * no matter how many sources overlap.
 *
 * This is a factory, not a singleton: multi-robot mode needs one instance
 * per slot so two robots never share control state.
 */

/**
 * @returns {{
 *   press(sourceId: string, controlId: string): void,
 *   release(sourceId: string, controlId: string): void,
 *   releaseAll(): void,
 *   isDown(controlId: string): boolean,
 *   downs(): string[],
 *   holdersOf(controlId: string): string[],
 *   onChange(cb: (controlId: string, isDown: boolean) => void): void
 * }}
 */
export function createControlState() {
    /* controlId -> Set of sourceIds currently holding it */
    const holders = new Map();
    const listeners = [];

    function emitChange(controlId, isDown) {
        for (let i = 0; i < listeners.length; i++) {
            try {
                listeners[i](controlId, isDown);
            } catch (e) {
                /* a throwing consumer must not corrupt the state machine */
                console.error("control state listener failed:", e);
            }
        }
    }

    function press(sourceId, controlId) {
        if (!sourceId || !controlId) { return; }
        let set = holders.get(controlId);
        if (!set) {
            /* first holder: this is the 0 -> 1 transition */
            holders.set(controlId, new Set([sourceId]));
            emitChange(controlId, true);
            return;
        }
        if (set.has(sourceId)) { return; } // already held by this source
        set.add(sourceId);                 // extra holder: no new event
    }

    function release(sourceId, controlId) {
        if (!sourceId || !controlId) { return; }
        const set = holders.get(controlId);
        if (!set || !set.has(sourceId)) { return; }
        set.delete(sourceId);
        if (set.size === 0) {
            holders.delete(controlId);
            emitChange(controlId, false);  // last holder gone: 1 -> 0
        }
    }

    function releaseAll() {
        const remaining = [...holders.keys()];
        holders.clear();
        for (const controlId of remaining) { emitChange(controlId, false); }
    }

    function isDown(controlId) {
        return holders.has(controlId);
    }

    function downs() {
        return [...holders.keys()];
    }

    function holdersOf(controlId) {
        const set = holders.get(controlId);
        return set ? [...set] : [];
    }

    function onChange(cb) {
        if (typeof cb === "function" && !listeners.includes(cb)) { listeners.push(cb); }
    }

    return { press, release, releaseAll, isDown, downs, holdersOf, onChange };
}
