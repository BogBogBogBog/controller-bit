/*
 * The robot-state model is test infrastructure, so it gets its own tests:
 * if it lies, every fuzz result built on it lies too.
 */
import "./helpers/dom-stub.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRobotModel, MES_DPAD_CONTROLLER_ID } from "../src/js/robot-model.js";

const D = (code) => [MES_DPAD_CONTROLLER_ID, code];   // odd = down
const U = (code) => [MES_DPAD_CONTROLLER_ID, code];   // even = up
const OTHER = [9999, 1];                              // not a DPAD event

test("MODEL: down then up leaves the robot idle", () => {
    const m = createRobotModel();
    m.apply(D(1));
    assert.deepEqual([...m.held()], ["A"]);
    m.apply(U(2));
    assert.deepEqual([...m.held()], []);
    assert.ok(m.idle());
});

test("MODEL: ignores non-DPAD writes", () => {
    const m = createRobotModel();
    m.apply(OTHER);
    assert.ok(m.idle());
    assert.equal(m.log().length, 0);
});

test("MODEL: a second DOWN for the same control is recorded but stays one hold", () => {
    const m = createRobotModel();
    m.apply(D(1));
    m.apply(D(1));
    assert.deepEqual([...m.held()], ["A"]);
    m.apply(U(2));
    assert.deepEqual([...m.held()], [], "one UP must clear the hold");
});

test("MODEL: unreleased DOWNs are the releases the next connect owes", () => {
    const m = createRobotModel();
    m.apply(D(1));   // A down
    m.apply(D(3));   // B down
    m.apply(U(4));   // B up
    /* link dies with A still down */
    m.newSession("disconnect");
    assert.deepEqual([...m.missingReleases()], ["A"], "only A was left unreleased");

    /* the app repairs it on connect */
    m.apply(U(2));
    m.settleReconnect();
    assert.deepEqual([...m.missingReleases()], []);
    assert.deepEqual([...m.held()], []);
});

test("MODEL: an UP with no DOWN still clears the believed state (idempotent release)", () => {
    const m = createRobotModel();
    m.apply(U(2));
    assert.ok(m.idle());
    /* the release sweep sends these legitimately */
    assert.deepEqual([...m.inFlight()], []);
});

test("MODEL: sessions increment and unreleased resets per session", () => {
    const m = createRobotModel();
    assert.equal(m.session(), 1);
    m.apply(D(1));
    m.newSession("disconnect");
    assert.equal(m.session(), 2);
    assert.deepEqual([...m.inFlight()], [], "in-flight is per session");
    /* believed survives: the robot still thinks A is down */
    assert.deepEqual([...m.held()], ["A"]);
});

test("MODEL: applyAll is order-preserving", () => {
    const m = createRobotModel();
    m.applyAll([D(1), U(2), D(3)]);
    assert.deepEqual([...m.held()], ["B"]);
    assert.equal(m.log().length, 3);
});

setTimeout(() => process.exit(0), 5000);
