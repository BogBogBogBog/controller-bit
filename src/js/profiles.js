/*
 * Binding profiles (PLAN 2.2.0 §4.3).
 *
 * A profile is a named { buttons, directions } binding set - the same shape
 * bindings.js stores today under controllerBindingsV2. 2.2.0 adds:
 *   - named profiles (save/load/rename/delete)
 *   - per-slot profile assignment (multi-robot mode)
 *   - one-time migration of the legacy single-binding storage
 *
 * STORAGE (all localStorage):
 *   controllerProfiles        { [name]: { buttons, directions } }
 *   controllerActiveProfile   name                    (single mode)
 *   controllerSlotProfiles    { [slotId]: name }      (multi mode)
 *   controllerBindingsV2      legacy, read once for migration, never deleted
 *
 * bindings.js keeps its single-mode API and delegates to the ACTIVE profile,
 * so v2.1.5 behaviour is byte-identical when multi-robot mode is OFF.
 */
import { DEFAULT_BUTTON_MAP, DEFAULT_DIRECTION_MAP } from "./bindings.js";

const PROFILES_KEY = "controllerProfiles";
const ACTIVE_KEY = "controllerActiveProfile";
const SLOT_KEY = "controllerSlotProfiles";
const LEGACY_KEY = "controllerBindingsV2";
export const DEFAULT_PROFILE_NAME = "Default";

function readJSON(key) {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : null;
    } catch (e) {
        return null; // corrupt -> treated as absent (E9)
    }
}

function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode: session-only */ }
}

function blankProfile() {
    return {
        buttons: Object.assign({}, DEFAULT_BUTTON_MAP),
        directions: Object.assign({}, DEFAULT_DIRECTION_MAP),
    };
}

function sanitise(data) {
    if (!data || typeof data !== "object" || !data.buttons || !data.directions) { return null; }
    return {
        buttons: Object.assign({}, DEFAULT_BUTTON_MAP, data.buttons),
        directions: Object.assign({}, DEFAULT_DIRECTION_MAP, data.directions),
    };
}

/* ---------------------------------------------------- migration (one-time) */

let migrated = false;

export function migrateLegacy() {
    if (migrated) { return; }
    migrated = true;
    const profiles = readJSON(PROFILES_KEY);
    if (profiles && typeof profiles === "object" && Object.keys(profiles).length > 0) { return; }
    const legacy = sanitise(readJSON(LEGACY_KEY));
    /* ALWAYS leave at least one profile: legacy bindings if they exist,
     * blank defaults otherwise. (Guards against external writes that empty
     * the store - e.g. the multi-robot card UI reading/writing profiles.) */
    const all = readJSON(PROFILES_KEY) || {};
    all[DEFAULT_PROFILE_NAME] = legacy || blankProfile();
    writeJSON(PROFILES_KEY, all);
    if (!readJSON(ACTIVE_KEY)) { writeJSON(ACTIVE_KEY, DEFAULT_PROFILE_NAME); }
}

/* ------------------------------------------------------------------ CRUD */

export function listProfiles() {
    migrateLegacy();
    const all = readJSON(PROFILES_KEY) || { [DEFAULT_PROFILE_NAME]: blankProfile() };
    return Object.keys(all).sort();
}

export function getProfile(name) {
    migrateLegacy();
    const all = readJSON(PROFILES_KEY) || {};
    return sanitise(all[name]) || sanitise(readJSON(LEGACY_KEY)) || blankProfile();
}

export function saveProfile(name, data) {
    if (!name || typeof name !== "string") { return false; }
    const clean = sanitise(data);
    if (!clean) { return false; }
    const all = readJSON(PROFILES_KEY) || {};
    all[name] = clean;
    writeJSON(PROFILES_KEY, all);
    return true;
}

/**
 * Create a NEW profile with default bindings.
 *
 * Separate from saveProfile so the UI cannot silently overwrite an existing
 * profile by reusing a name. Returns the trimmed name on success, or null when
 * the name is empty, a duplicate, or absurdly long.
 */
export function createProfile(name) {
    const clean = typeof name === "string" ? name.trim() : "";
    if (!clean || clean.length > 40) { return null; }
    const all = readJSON(PROFILES_KEY) || {};
    if (Object.prototype.hasOwnProperty.call(all, clean)) { return null; }
    all[clean] = blankProfile();
    writeJSON(PROFILES_KEY, all);
    return clean;
}

/** True when `name` is a usable, unused profile name. Drives UI enablement. */
export function canCreateProfile(name) {
    const clean = typeof name === "string" ? name.trim() : "";
    if (!clean || clean.length > 40) { return false; }
    const all = readJSON(PROFILES_KEY) || {};
    return !Object.prototype.hasOwnProperty.call(all, clean);
}

export function deleteProfile(name) {
    migrateLegacy();
    const all = readJSON(PROFILES_KEY) || {};
    /* never delete the last profile (E8) */
    if (!all[name] || Object.keys(all).length <= 1) { return false; }
    delete all[name];
    writeJSON(PROFILES_KEY, all);
    /* any slot assigned the deleted profile falls back to Default (E8) */
    const slots = readJSON(SLOT_KEY) || {};
    let changed = false;
    for (const [slotId, prof] of Object.entries(slots)) {
        if (prof === name) { slots[slotId] = DEFAULT_PROFILE_NAME; changed = true; }
    }
    if (changed) { writeJSON(SLOT_KEY, slots); }
    if (readJSON(ACTIVE_KEY) === name) { writeJSON(ACTIVE_KEY, DEFAULT_PROFILE_NAME); }
    return true;
}

export function renameProfile(oldName, newName) {
    if (!oldName || !newName || oldName === newName) { return false; }
    const all = readJSON(PROFILES_KEY) || {};
    if (!all[oldName] || all[newName]) { return false; }
    all[newName] = all[oldName];
    delete all[oldName];
    writeJSON(PROFILES_KEY, all);
    if (readJSON(ACTIVE_KEY) === oldName) { writeJSON(ACTIVE_KEY, newName); }
    const slots = readJSON(SLOT_KEY) || {};
    for (const [slotId, prof] of Object.entries(slots)) {
        if (prof === oldName) { slots[slotId] = newName; }
    }
    writeJSON(SLOT_KEY, slots);
    return true;
}

/* ------------------------------------------------ single mode (v2.1.5 API) */

export function getActiveProfile() {
    migrateLegacy();
    const name = readJSON(ACTIVE_KEY) || DEFAULT_PROFILE_NAME;
    const all = readJSON(PROFILES_KEY) || {};
    return all[name] ? name : DEFAULT_PROFILE_NAME;
}

export function setActiveProfile(name) {
    migrateLegacy();
    const all = readJSON(PROFILES_KEY) || {};
    if (!all[name]) { return false; }
    writeJSON(ACTIVE_KEY, name);
    return true;
}

/* -------------------------------------------------- multi mode (per slot) */

export function getProfileForSlot(slotId) {
    const slots = readJSON(SLOT_KEY) || {};
    const name = slots[slotId];
    if (name && (readJSON(PROFILES_KEY) || {})[name]) { return name; }
    return getActiveProfile(); // fall back to the global default (E7)
}

export function setProfileForSlot(slotId, name) {
    const all = readJSON(PROFILES_KEY) || {};
    if (!all[name]) { return false; }
    const slots = readJSON(SLOT_KEY) || {};
    slots[slotId] = name;
    writeJSON(SLOT_KEY, slots);
    return true;
}

/** Resolve which control a physical button sends under a given profile. */
export function controlForButton(profileName, physicalIdx) {
    const prof = getProfile(profileName);
    return prof.buttons[String(physicalIdx)] || null;
}

/** Resolve which controls a stick sector fires under a given profile. */
export function controlsForDirection(profileName, sector) {
    const prof = getProfile(profileName);
    return (prof.directions[sector] || []).slice();
}
