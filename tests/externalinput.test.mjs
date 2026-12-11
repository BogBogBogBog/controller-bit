/*
 * Input-ownership tests (BUG 1 + BUG 2).
 *
 * Several independent sources can hold the SAME micro:bit control:
 *   - pad stick      (direction map: up -> A)      source "stick"
 *   - pad face button(button map:   0  -> A)       source "button"
 *   - on-screen touch                              source "touch"
 *
 * A control is DOWN while AT LEAST ONE source holds it, so the wire must
 * see exactly one DOWN on the first hold and exactly one UP on the last
 * release - never an UP from whichever source happened to release first.
 *
 * These are pure module tests: no DOM, no bundle, no BLE.
 */
import "./helpers/dom-stub.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createExternalInput } = await import("../src/js/external-input.js");

/* Records everything the module asks the outside world to do. */
function harness() {
    const events = [];   // [{ id, action }]  -> what would go to BLE
    const visuals = [];  // [{ id, isDown }]   -> on-screen lights
    const input = createExternalInput({
        emit: (id, action) => events.push({ id, action }),
        setVisual: (id, isDown) => visuals.push({ id, isDown }),
        setStick: () => {},
    });
    return {
        input, events, visuals,
        /* wire-shape shortcuts */
        downs: (id) => events.filter((e) => e.id === id && e.action === "touchstart"),
        ups: (id) => events.filter((e) => e.id === id && e.action === "touchend"),
        wire: () => events.map((e) => `${e.id}${e.action === "touchstart" ? "↓" : "↑"}`),
        /* last visual state for a control, or undefined if never set */
        lit: (id) => {
            const last = visuals.filter((v) => v.id === id).pop();
            return last ? last.isDown : undefined;
        },
        /* build a poll sample: direction sector + physical button snapshot */
        sample(direction, pressed = []) {
            const physicalDown = {};
            for (let i = 0; i < 16; i++) { physicalDown[i] = pressed.includes(i); }
            return { direction, physicalDown };
        },
    };
}

/* 1. Two sources hold A: exactly one DOWN, and it stays held. */
test("ownership: stick up + pad button A => exactly one DOWN", () => {
    const h = harness();

    h.input.sample(h.sample("up"));                       // stick -> A
    assert.deepEqual(h.wire(), ["A↓"], "stick up alone must send one DOWN");

    h.input.sample(h.sample("up", [0]));                   // button 0 also -> A
    assert.equal(h.downs("A").length, 1,
        `button press on an already-held A must not send a second DOWN - wire=${JSON.stringify(h.wire())}`);
    assert.deepEqual(h.wire(), ["A↓"], "no churn when the second source joins");

    assert.ok(h.input.heldControls().includes("A"), "A must be reported as held");
    assert.deepEqual(h.input.holdersOf("A").sort(), ["button", "stick"],
        "both sources must be recorded as holders");
});

/* 2. Releasing the stick must NOT release a control the button still holds. */
test("ownership: releasing the stick keeps A down while the button holds it", () => {
    const h = harness();
    h.input.sample(h.sample("up"));
    h.input.sample(h.sample("up", [0]));   // button 0 joins

    h.input.sample(h.sample(null, [0]));   // stick back to centre, button held
    assert.equal(h.ups("A").length, 0,
        `stick release must NOT send UP while the button still holds A - wire=${JSON.stringify(h.wire())}`);
    assert.deepEqual(h.wire(), ["A↓"], `wire mid-sequence=${JSON.stringify(h.wire())}`);
    assert.equal(h.lit("A"), true, "on-screen A must stay lit while any source holds it");
    assert.ok(h.input.isDown("A"), "A is still down");
});

/* 3. ... and the UP finally comes from the LAST holder releasing. */
test("ownership: the button release sends the single UP", () => {
    const h = harness();
    h.input.sample(h.sample("up"));
    h.input.sample(h.sample("up", [0]));
    h.input.sample(h.sample(null, [0]));   // stick released, button still held
    h.input.sample(h.sample(null, []));    // button released

    assert.equal(h.ups("A").length, 1,
        `exactly one UP for one physical gesture - wire=${JSON.stringify(h.wire())}`);
    assert.deepEqual(h.wire(), ["A↓", "A↑"], "exactly one DOWN and one UP");
    assert.equal(h.lit("A"), false, "on-screen A clears on the final release");
    assert.equal(h.input.isDown("A"), false, "A is no longer down");
});

/* 4. Diagonal move shares A: no UP/DOWN churn, new control goes down. */
test("ownership: up -> upright keeps A down and adds D", () => {
    const h = harness();
    h.input.sample(h.sample("up"));         // A
    assert.deepEqual(h.wire(), ["A↓"]);

    h.input.sample(h.sample("upright"));    // A + D
    assert.equal(h.ups("A").length, 0, "A must not be released when the sector still holds it");
    assert.deepEqual(h.wire(), ["A↓", "D↓"], `no churn moving up -> upright - wire=${JSON.stringify(h.wire())}`);

    h.input.sample(h.sample("right"));      // D only
    assert.equal(h.ups("A").length, 1, "A is dropped once the sector no longer names it");
    assert.deepEqual(h.wire(), ["A↓", "D↓", "A↑"], "D stays down across the move");
});

/* 5. releaseAll with two sources holding: one UP per control, nothing stuck. */
test("ownership: releaseAll emits exactly one UP per held control", () => {
    const h = harness();
    h.input.sample(h.sample("up", [0]));    // stick A + button A (one DOWN)
    h.input.sample(h.sample("up", [0, 1])); // + button 1 -> B
    h.input.sample(h.sample("upright", [0, 1])); // A, D + B

    const before = h.wire().length;
    h.input.releaseAll();

    const after = h.wire().slice(before);
    assert.deepEqual(after.sort(), ["A↑", "B↑", "D↑"].sort(),
        `releaseAll must send one UP per held control, got ${JSON.stringify(after)}`);
    assert.deepEqual(h.input.heldControls(), [], "nothing may be left stuck");
    assert.equal(h.lit("A"), false, "visuals cleared");
    assert.equal(h.lit("B"), false, "visuals cleared");
    assert.equal(h.lit("D"), false, "visuals cleared");

    /* a second releaseAll is a no-op, not a duplicate UP storm */
    h.input.releaseAll();
    assert.equal(h.wire().length, before + after.length, "second releaseAll must emit nothing");
});

/* 6. Capture mode binds the next NEW physical press and drives no game event. */
test("capture: the next new press is bound, not sent", () => {
    const h = harness();
    h.input.sample(h.sample(null, []));     // baseline: nothing pressed

    let captured = null;
    h.input.beginCapture((idx) => { captured = idx; });
    assert.equal(h.input.isCapturing(), true);

    h.input.sample(h.sample(null, [3]));   // button 3 is the new press
    assert.equal(captured, 3, "capture must report the physical index that was pressed");
    assert.equal(h.input.isCapturing(), false, "capture ends after one press");
    assert.deepEqual(h.wire(), [], "capture mode must not send game events");
    assert.deepEqual(h.input.heldControls(), [], "capture must not hold anything");

    /* normal mapping resumes on the next sample */
    h.input.sample(h.sample(null, []));
    h.input.sample(h.sample("up"));
    assert.deepEqual(h.wire(), ["A↓"], "normal input works after capture");
});

/* 7. Cardinal move with no shared controls: old released, new pressed. */
test("ownership: up -> down releases A and presses B", () => {
    const h = harness();
    h.input.sample(h.sample("up"));
    h.input.sample(h.sample("down"));
    assert.deepEqual(h.wire(), ["A↓", "A↑", "B↓"],
        `cardinal move must release A before pressing B - wire=${JSON.stringify(h.wire())}`);
    assert.equal(h.input.isDown("A"), false);
    assert.equal(h.input.isDown("B"), true);
});

/* 8. The on-screen touch is a third source, not a second BLE writer. */
test("ownership: on-screen touch down/up with the pad holding the same control", () => {
    const h = harness();
    h.input.sample(h.sample("up", [0]));   // pad: stick + button hold A
    assert.deepEqual(h.wire(), ["A↓"]);

    h.input.touchDown("A");                // finger on the on-screen A
    assert.equal(h.downs("A").length, 1, "touching an already-held A must not emit a second DOWN");
    assert.equal(h.input.holdersOf("A").length, 3, "touch is recorded as a third holder");

    h.input.touchUp("A");                  // finger lifted, pad still holds it
    assert.equal(h.ups("A").length, 0, "lifting the finger must not release a pad-held A");
    assert.equal(h.lit("A"), true, "A stays lit");

    h.input.sample(h.sample(null, []));    // pad releases too
    assert.equal(h.ups("A").length, 1, "final release emits the single UP");
    assert.deepEqual(h.wire(), ["A↓", "A↑"]);
});

/* 9. Two instances are independent (multi-robot isolation). */
test("ownership: separate instances do not share state", () => {
    const a = harness();
    const b = harness();
    a.input.sample(a.sample("up"));
    assert.deepEqual(a.input.heldControls(), ["A"]);
    assert.deepEqual(b.input.heldControls(), [], "a second instance must start empty");
    b.input.releaseAll();
    assert.deepEqual(a.input.heldControls(), ["A"], "releasing one slot must not touch the other");
});

/* 10. The on-screen visual must survive a finger lift while the pad holds it. */
test("ownership: lifting the finger while the pad holds the control re-asserts the visual", () => {
    const h = harness();
    h.input.touchDown("A");                       // finger only
    assert.equal(h.lit("A"), true, "touch lights the control");
    h.input.touchUp("A");
    assert.equal(h.lit("A"), false, "no other holder: the visual clears");

    h.input.sample(h.sample("up", [0]));          // pad holds A (stick + button)
    assert.equal(h.lit("A"), true);
    const upsBefore = h.ups("A").length;
    h.input.touchDown("A");
    h.input.touchUp("A");                         // finger lifts, pad still holds
    assert.equal(h.input.isDown("A"), true,
        "the pad still holds A - the caller must be able to re-assert its look");
    assert.equal(h.ups("A").length, upsBefore, "and no UP may reach the wire");
});

setTimeout(() => process.exit(0), 2000);
