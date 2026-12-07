/*
 * Binding profile tests (PLAN 2.2.0 §8.2): CRUD, legacy migration,
 * per-slot resolution, corrupt-storage recovery.
 */
import { register } from "node:module";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import assert from "node:assert/strict";

/* PLAN DEFECT PATCH (authorised, see §12): uBit.js imports './notification'
 * without an extension; raw Node needs this shim. */
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));

import "./helpers/dom-stub.mjs";

const profiles = await import("../src/js/profiles.js");

test("P6: legacy controllerBindingsV2 migrates to profile 'Default', preserving entries", () => {
    localStorage.clear();
    // a legacy v2.1.5 binding set
    localStorage.setItem("controllerBindingsV2", JSON.stringify({
        buttons: { "0": "D", "1": "C" },
        directions: { up: ["D"] },
    }));
    profiles.migrateLegacy();
    const names = profiles.listProfiles();
    assert.ok(names.includes("Default"), "Default profile not created from legacy");
    const prof = profiles.getProfile("Default");
    assert.equal(prof.buttons["0"], "D", "legacy button mapping lost");
    assert.equal(prof.buttons["1"], "C", "legacy button mapping lost");
    assert.deepEqual(prof.directions.up, ["D"], "legacy direction mapping lost");
    // legacy key is retained (downgrade possible)
    assert.ok(localStorage.getItem("controllerBindingsV2"), "legacy key was deleted");
    localStorage.clear();
});

test("P7: save/get round-trip; delete reassigns slots and protects the last profile", () => {
    localStorage.clear();
    profiles.migrateLegacy();
    profiles.saveProfile("Default", { buttons: { "0": "A" }, directions: { up: ["A"] } });
    profiles.saveProfile("Race", { buttons: { "0": "A" }, directions: { up: ["A", "B"] } });
    const prof = profiles.getProfile("Race");
    assert.equal(prof.buttons["0"], "A");
    assert.deepEqual(prof.directions.up, ["A", "B"]);
    // delete with a slot assigned -> slot falls back to Default (E8)
    profiles.setProfileForSlot("slot-1", "Race");
    assert.ok(profiles.deleteProfile("Race"), "delete failed");
    assert.equal(profiles.getProfileForSlot("slot-1"), "Default", "slot not reassigned after delete");
    // never delete the last profile
    const remaining = profiles.listProfiles();
    for (const name of remaining.slice(1)) { profiles.deleteProfile(name); }
    const last = profiles.listProfiles()[0];
    assert.equal(profiles.deleteProfile(last), false, "last profile was deletable");
    localStorage.clear();
});

test("P8: corrupt profile storage falls back to a default profile (E9)", () => {
    localStorage.clear();
    localStorage.setItem("controllerProfiles", "{broken json");
    const names = profiles.listProfiles();
    assert.ok(names.length >= 1, "no fallback profile after corrupt storage");
    const prof = profiles.getProfile(names[0]);
    assert.ok(prof.buttons && prof.directions, "fallback profile malformed");
    localStorage.clear();
});

test("P9: two slots on different profiles resolve different controls", () => {
    localStorage.clear();
    profiles.migrateLegacy();
    profiles.saveProfile("ProfileA", { buttons: { "0": "A" }, directions: {} });
    profiles.saveProfile("ProfileB", { buttons: { "0": "D" }, directions: {} });
    profiles.setProfileForSlot("slot-1", "ProfileA");
    profiles.setProfileForSlot("slot-2", "ProfileB");
    assert.equal(profiles.controlForButton(profiles.getProfileForSlot("slot-1"), 0), "A");
    assert.equal(profiles.controlForButton(profiles.getProfileForSlot("slot-2"), 0), "D");
    // renaming propagates to slots
    profiles.renameProfile("ProfileA", "ProfileRenamed");
    assert.equal(profiles.getProfileForSlot("slot-1"), "ProfileRenamed");
    localStorage.clear();
});

test("P10: getProfileForSlot falls back to the active profile when unset (E7)", () => {
    localStorage.clear();
    profiles.migrateLegacy();
    assert.equal(profiles.getProfileForSlot("slot-unknown"), "Default");
    localStorage.clear();
});

setTimeout(() => process.exit(0), 5000);
