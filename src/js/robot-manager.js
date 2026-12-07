/*
 * Robot slot manager (PLAN 2.2.0 §4.2).
 *
 * A Slot is one robot: its BLE connection (uBitBLE), its binding profile,
 * its layout, its per-player settings, and (in the UI) its display canvas.
 * This module owns the registry and the connect/disconnect orchestration.
 * It performs no rendering - the UI subscribes via onSlotsChanged().
 *
 * In single-robot mode (multiRobotMode OFF) this module is not used; the app
 * runs exactly the v2.1.5 path.
 */
import { uBitBLE } from "./uBit.js";
import { getProfileForSlot } from "./profiles.js";

const slots = new Map();          // slotId -> slot object
let nextSlotNumber = 1;
const listeners = [];

function emitChange() {
    for (const cb of listeners) { cb(); }
}

export function onSlotsChanged(cb) {
    listeners.push(cb);
}

/** Create a slot. `name` defaults to "Robot N"; N is monotonic and never
 * reused, even after removal (PLAN §4.2). */
export function createSlot(name) {
    const id = `slot-${nextSlotNumber}`;
    nextSlotNumber += 1;
    const slot = {
        id,
        name: name || `Robot ${nextSlotNumber - 1}`,
        ubit: null,
        device: null,           // BluetoothDevice once paired (dedup: E5)
        connected: false,
        profileName: getProfileForSlot(id),
        layoutId: "1",
        settings: {},           // { rumble?, nintendo?, deadzone? } per-player
        display: null,          // DisplayGamepad (set by the UI layer)
        controllerIndex: null,  // gamepad index bound to this slot
        externalInput: null,    // per-slot input mapper (set by the UI layer)
    };
    slots.set(id, slot);
    emitChange();
    return slot;
}

export function removeSlot(slotId) {
    const slot = slots.get(slotId);
    if (!slot) { return false; }
    /* unassign its controller first so no pad drives a ghost robot */
    if (slot.onUnassign) { slot.onUnassign(); }
    if (slot.connected) { disconnectSlot(slotId); }
    if (slot.ubit) { slot.ubit.stopPump?.(); }
    slots.delete(slotId);
    emitChange();
    return true;
}

export function getSlot(slotId) {
    return slots.get(slotId) || null;
}

export function allSlots() {
    return [...slots.values()];
}

export function slotCount() {
    return slots.size;
}

/** Rename a slot (card label). */
export function renameSlot(slotId, name) {
    const slot = slots.get(slotId);
    if (!slot || !name) { return false; }
    slot.name = String(name);
    emitChange();
    return true;
}

/**
 * Connect a slot. MUST be called from a user gesture handler:
 * requestDevice() cannot be called outside one (PLAN E3).
 * Rejects with reason when the same device is already bound to another
 * connected slot (E5).
 */
export async function connectSlot(slotId) {
    const slot = slots.get(slotId);
    if (!slot) { throw new Error(`unknown slot ${slotId}`); }
    if (slot.connected) { return slot; }
    slot.ubit = new uBitBLE(slotId);
    slot.ubit.onConnect(() => {
        slot.connected = true;
        emitChange();
    });
    slot.ubit.onDisconnect(() => {
        slot.connected = false;
        /* release every control this slot held, so the robot never gets a
         * stuck button when it reconnects (PLAN E4) */
        if (slot.externalInput) { slot.externalInput.releaseAll(); }
        emitChange();
    });
    await slot.ubit.searchDevice();
    /* duplicate-robot guard (E5): a device id may belong to only one slot */
    const deviceId = slot.ubit.device && slot.ubit.device.id;
    if (deviceId) {
        for (const other of slots.values()) {
            if (other !== slot && other.device && other.device.id === deviceId) {
                slot.ubit.disconnect();
                slot.ubit = null;
                throw new Error(`${slot.name}: this micro:bit is already connected as ${other.name}`);
            }
        }
        slot.device = slot.ubit.device;
    }
    return slot;
}

export function disconnectSlot(slotId) {
    const slot = slots.get(slotId);
    if (!slot || !slot.connected) { return false; }
    if (slot.externalInput) { slot.externalInput.releaseAll(); }
    slot.ubit.disconnect();
    return true;
}

/** Does the browser support remembering devices for auto-reconnect (E3)? */
export function canAutoReconnect() {
    return typeof navigator !== "undefined"
        && navigator.bluetooth
        && typeof navigator.bluetooth.getDevices === "function";
}

/**
 * Best-effort auto-reconnect on page load (PLAN 2.8): re-attach remembered
 * devices that were previously paired as slots. NEVER calls requestDevice -
 * without a user gesture that is a hard browser error (E3). Slots that
 * cannot be re-attached simply stay disconnected (their CONNECT works).
 */
export async function autoReconnect(savedSlots) {
    if (!canAutoReconnect() || !Array.isArray(savedSlots) || savedSlots.length === 0) { return []; }
    let devices;
    try {
        devices = await navigator.bluetooth.getDevices();
    } catch (e) {
        return []; // permission unavailable: manual fallback
    }
    const reconnected = [];
    for (const saved of savedSlots) {
        const match = devices.find((d) => d.id === saved.deviceId);
        if (!match) { continue; }
        const slot = createSlot(saved.name);
        slot.ubit = new uBitBLE(slot.id);
        slot.ubit.onConnect(() => { slot.connected = true; emitChange(); });
        slot.ubit.onDisconnect(() => {
            slot.connected = false;
            if (slot.externalInput) { slot.externalInput.releaseAll(); }
            emitChange();
        });
        slot.device = match;
        try {
            await slot.ubit.reattach(match); // gatt.connect() on a remembered device
            reconnected.push(slot);
        } catch (e) {
            /* stay disconnected; the card shows CONNECT */
        }
    }
    return reconnected;
}

/* ------------------------------------------------- single-mode adoption */

/**
 * Multi mode toggled ON with a robot already connected in single mode (E10):
 * adopt that existing connection into a new slot instead of dropping it.
 * Returns the adopted slot, or null when nothing was connected.
 */
export function adoptExistingConnection(ubit) {
    if (!ubit || !ubit.isConnected()) { return null; }
    const slot = createSlot();
    slot.ubit = ubit;
    slot.device = ubit.device;
    slot.connected = true;
    /* re-route the connection callbacks to this slot */
    ubit.onConnectCallback.length = 0;
    ubit.onDisconnectCallback.length = 0;
    ubit.onConnect(() => { slot.connected = true; emitChange(); });
    ubit.onDisconnect(() => {
        slot.connected = false;
        if (slot.externalInput) { slot.externalInput.releaseAll(); }
        emitChange();
    });
    emitChange();
    return slot;
}
