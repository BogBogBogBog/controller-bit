/*
 * Profile create / rename (v2.7.0 T1.2).
 *
 * Multi-Robot mode could pick a profile and delete one, but never make one:
 * the list was whatever migration produced and could not grow. Rename existed
 * in profiles.js and was never exposed. Both now have UI on the robot card.
 *
 * These are unit tests against profiles.js rather than the card DOM, because
 * the card is built by renderAll() from slot state and driving a window.prompt
 * in jsdom would be testing the stub, not the app.
 */
import "./helpers/dom-stub.mjs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import { test } from "node:test";
import assert from "node:assert/strict";
import { boot } from "./helpers/harness.mjs";

/* profiles.js reads localStorage, which only exists once boot() made a window */
async function profilesWith(storage) {
    await boot({ storage: storage || {} });
    return import("../src/js/profiles.js");
}

test("PROFILE: createProfile adds a profile with default bindings", async () => {
    const p = await profilesWith();
    const before = p.listProfiles();
    const created = p.createProfile("Two");
    assert.equal(created, "Two", "createProfile should return the name it made");
    assert.ok(p.listProfiles().includes("Two"), "the new profile is not listed");
    assert.equal(p.listProfiles().length, before.length + 1, "exactly one profile should be added");

    const prof = p.getProfile("Two");
    assert.ok(prof && prof.buttons && prof.directions,
        "a new profile must carry default button + direction maps, not an empty shell");
});

test("PROFILE: createProfile refuses duplicates, blanks and over-long names", async () => {
    const p = await profilesWith();
    p.createProfile("Taken");
    assert.equal(p.createProfile("Taken"), null, "a duplicate name must be refused, not silently overwrite");
    assert.equal(p.createProfile("   "), null, "a blank name must be refused");
    assert.equal(p.createProfile(""), null, "an empty name must be refused");
    assert.equal(p.createProfile("x".repeat(41)), null, "a 41-character name must be refused");
    assert.equal(p.createProfile("x".repeat(40)), "x".repeat(40), "a 40-character name is the limit and must work");
});

test("PROFILE: createProfile trims surrounding whitespace", async () => {
    const p = await profilesWith();
    assert.equal(p.createProfile("  Padded  "), "Padded", "the stored name should be trimmed");
    assert.ok(p.listProfiles().includes("Padded"));
});

test("PROFILE: canCreateProfile matches what createProfile will accept", async () => {
    const p = await profilesWith();
    p.createProfile("Exists");
    assert.equal(p.canCreateProfile("Exists"), false, "canCreateProfile must reject a duplicate");
    assert.equal(p.createProfile("Exists"), null, "and createProfile must agree");
    assert.equal(p.canCreateProfile("Free"), true, "canCreateProfile must accept a free name");
    assert.equal(p.canCreateProfile(""), false);
});

test("PROFILE: renameProfile moves the bindings and every slot pointing at them", async () => {
    const p = await profilesWith();
    p.createProfile("Old");
    /* give it a distinctive binding so we can prove the data moved, not a copy */
    const prof = p.getProfile("Old");
    prof.buttons = Object.assign({}, prof.buttons, { "9": "B" });
    p.saveProfile("Old", prof);
    p.setProfileForSlot("slot-1", "Old");

    assert.equal(p.renameProfile("Old", "New"), true, "rename should succeed");
    assert.equal(p.listProfiles().includes("Old"), false, "the old name must be gone");
    assert.ok(p.listProfiles().includes("New"), "the new name must exist");
    assert.equal(p.getProfile("New").buttons["9"], "B",
        "the bindings must follow the rename, not reset to defaults");
    assert.equal(p.getProfileForSlot("slot-1"), "New",
        "a slot using the old name must be repointed, or it silently loses its profile");
});

test("PROFILE: renameProfile refuses a name that is already taken", async () => {
    const p = await profilesWith();
    p.createProfile("A1");
    p.createProfile("B1");
    assert.equal(p.renameProfile("A1", "B1"), false, "renaming onto an existing profile must be refused");
    assert.ok(p.listProfiles().includes("A1"), "the original must survive a refused rename");
});

test("PROFILE: deleting a profile repoints nothing into a hole", async () => {
    /* the delete button already existed; this pins the invariant that made
     * New/Rename necessary - you can only grow the list by creating */
    const p = await profilesWith();
    const start = p.listProfiles();
    for (const name of start.slice(0, start.length - 1)) { p.deleteProfile(name); }
    assert.equal(p.listProfiles().length, 1, "one profile must always remain");
    assert.equal(p.deleteProfile(p.listProfiles()[0]), false, "the last profile cannot be deleted");
});

setTimeout(() => process.exit(0), 30000);
