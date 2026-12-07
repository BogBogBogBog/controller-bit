/*
 * Multi-Robot Mode UI (PLAN 2.2.0 §4.7/4.8).
 *
 * Runs only when multiRobotMode is ON. Builds:
 *   - #robot-bar: one card per slot (connect/disconnect, name, face, layout
 *     select, controller assignment, live pressed buttons) + an Add button
 *   - #robot-grid: one display-only gamepad canvas per connected slot
 *   - a per-player settings section inside the existing settings dialog
 *
 * Touch is DISABLED in this mode (decision 2.5): the player canvases are
 * display-only Gamepad instances (interactive:false) driven purely by their
 * assigned physical controller via controller.setSampleHandler.
 */
import {
    createSlot, removeSlot, connectSlot, disconnectSlot, getSlot, allSlots,
    onSlotsChanged, adoptExistingConnection, autoReconnect, canAutoReconnect,
} from "./robot-manager.js";
import { Gamepad } from "./gamepad.js";
import { createUbitFace } from "./ubitface.js";
import { createExternalInput } from "./external-input.js";
import * as controller from "./controller.js";
import {
    listProfiles, getProfileForSlot, setProfileForSlot, deleteProfile,
    controlForButton, controlsForDirection,
} from "./profiles.js";import {
    getDeadzoneForSlot, setDeadzoneForSlot,
    getRumbleForSlot, setRumbleForSlot,
    getNintendoForSlot, setNintendoForSlot,
    listPads,
} from "./controller.js";
import { LAYOUT_OPTIONS } from "./layouts.js";
import { notif_info, notif_warn } from "./notification.js";

/* ------------------------------------------------------ profile helpers */

const MODE_KEY = "multiRobotMode";
const SLOTS_BACKUP_KEY = "multiRobotSavedSlots"; // for auto-reconnect (E3)

export function isMultiRobotMode() {
    try { return localStorage.getItem(MODE_KEY) === "true"; } catch (e) { return false; }
}

export function setMultiRobotMode(on) {
    try { localStorage.setItem(MODE_KEY, on ? "true" : "false"); } catch (e) { /* ignore */ }
}

/* ------------------------------------------------------------- persistence */

function saveSlotsForReconnect() {
    /* remember device ids + names so the next load can try getDevices() (E3) */
    const connected = allSlots()
        .filter((s) => s.device)
        .map((s) => ({ deviceId: s.device.id, name: s.name }));
    try { localStorage.setItem(SLOTS_BACKUP_KEY, JSON.stringify(connected)); } catch (e) { /* ignore */ }
}

/* -------------------------------------------------------------- UI helpers */

function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) { e.className = cls; }
    if (text !== undefined) { e.textContent = text; }
    return e;
}

/* ------------------------------------------------------------------- cards */

function renderCard(slot) {
    const card = el("div", `robot-card ${slot.connected ? "connected" : "inert"}`);
    card.dataset.slotId = slot.id;

    /* title row: status dot + editable name + connect/disconnect */
    const titleRow = el("div", "robot-card-title");
    titleRow.appendChild(el("span", `robot-dot ${slot.connected ? "on" : "off"}`));
    const nameBtn = el("span", "robot-name", slot.name);
    nameBtn.title = "Tap to rename";
    nameBtn.addEventListener("click", () => {
        const name = prompt("Robot name:", slot.name);
        if (name) { import("./robot-manager.js").then((m) => m.renameSlot(slot.id, name)); }
    });
    titleRow.appendChild(nameBtn);
    const connBtn = el("button", "robot-connect-btn");
    connBtn.type = "button";
    connBtn.textContent = slot.connected ? "Disconnect" : "Connect";
    connBtn.addEventListener("click", async () => {
        if (slot.connected) {
            disconnectSlot(slot.id);
        } else {
            connBtn.disabled = true;
            card.classList.add("connecting");
            try { await connectSlot(slot.id); } catch (e) { notif_warn(String(e.message || e)); }
            connBtn.disabled = false;
            card.classList.remove("connecting");
        }
    });
    titleRow.appendChild(connBtn);
    card.appendChild(titleRow);

    /* COMPACT two-column body (user screenshot: the card ate the screen) */
    const body = el("div", "robot-card-body");

    /* column 1: face over the controller line */
    const faceCol = el("div", "robot-card-mid");
    const face = createUbitFace(document);
    face.el.classList.add("robot-face");
    slot.faceInstance = face;
    faceCol.appendChild(face.el);
    faceCol.appendChild(el("span", "robot-controller-line",
        slot.connected ? (slot.controllerIndex !== null ? `Controller ${slot.controllerIndex + 1}` : "No pad") : "—"));
    body.appendChild(faceCol);

    /* column 2: layout, profile+delete, remove - stacked */
    const ctrlCol = el("div", "robot-card-col");

    const layoutRow = el("div", "robot-card-layout");
    layoutRow.appendChild(el("span", "robot-card-label", "Layout"));
    const layoutSel = el("select", "robot-layout-select");
    for (const opt of LAYOUT_OPTIONS) {
        const o = document.createElement("option");
        o.value = opt.value; o.textContent = opt.label;
        layoutSel.appendChild(o);
    }
    layoutSel.value = slot.layoutId;
    layoutSel.addEventListener("change", () => {
        slot.layoutId = layoutSel.value;
        if (slot.display) { slot.display.setGamepadLayout(slot.layoutId); }
    });
    layoutRow.appendChild(layoutSel);
    ctrlCol.appendChild(layoutRow);

    const profileRow = el("div", "robot-card-profile");
    profileRow.appendChild(el("span", "robot-card-label", "Profile"));
    const profSel = el("select", "robot-profile-select");
    for (const name of listProfiles()) {
        const o = document.createElement("option");
        o.value = name; o.textContent = name;
        profSel.appendChild(o);
    }
    profSel.value = getProfileForSlot(slot.id);
    profSel.addEventListener("change", () => {
        setProfileForSlot(slot.id, profSel.value);
        notif_info(`${slot.name} now uses profile "${profSel.value}".`);
    });
    profileRow.appendChild(profSel);
    const delBtn = el("button", "robot-profile-delete", "Delete");
    delBtn.type = "button";
    delBtn.title = "Delete this profile";
    delBtn.addEventListener("click", () => {
        if (deleteProfile(profSel.value)) {
            notif_info(`Profile "${profSel.value}" deleted.`);
            renderAll();
        } else {
            notif_warn("Cannot delete the last remaining profile.");
        }
    });
    profileRow.appendChild(delBtn);
    ctrlCol.appendChild(profileRow);

    body.appendChild(ctrlCol);
    card.appendChild(body);

    /* pressed line + remove, full width below the body */
    const pressedLine = el("div", "robot-pressed", "pressed: —");
    card.appendChild(pressedLine);
    slot.pressedLine = pressedLine;

    const removeRow = el("div", "robot-card-remove");
    const rmBtn = el("button", "robot-remove-btn", "Remove robot");
    rmBtn.type = "button";
    rmBtn.addEventListener("click", () => {
        removeSlot(slot.id);
    });
    removeRow.appendChild(rmBtn);
    card.appendChild(removeRow);

    return card;
}

/* ------------------------------------------------------------- grid cells */

/* MULTI-MODE DISPLAY (user: "the CARD is the UI - make it fit the screen").
 * Each slot's card IS the fullscreen element. The card contains everything:
 * controls strip, the 8-button pad panel (lights up on controller presses),
 * and the stick readout. One slot fills the whole viewport; several slots
 * scroll sideways. */
function renderGridCell(slot) {
    const cell = el("div", "robot-grid-cell");
    cell.dataset.slotId = slot.id;

    /* controls strip inside the fullscreen cell (was the top cards bar) */
    const card = renderCard(slot);
    card.classList.add("robot-card-in-cell");
    slot.cardEl = card;
    cell.appendChild(card);

    /* pad panel: 8 micro:bit buttons, lit by the player's controller */
    const pad = el("div", "player-pad");
    slot.padButtons = {};
    for (const id of ["A", "B", "C", "D", "1", "2", "3", "4"]) {
        const b = el("div", "player-pad-btn", id);
        b.dataset.control = id;
        pad.appendChild(b);
        slot.padButtons[id] = b;
    }
    cell.appendChild(pad);

    const stick = el("div", "player-stick");
    slot.stickLabel = el("div", "player-stick-label", "stick: —");
    stick.appendChild(slot.stickLabel);
    cell.appendChild(stick);

    slot.display = {
        setElementActive(controlId, isDown) {
            const b = slot.padButtons && slot.padButtons[controlId];
            if (b) { b.classList.toggle("down", !!isDown); }
        },
        setJoystickAxes() { /* discrete direction shown via stickLabel */ },
        setGamepadLayout() { /* no canvas in multi mode */ },
        stage: { canvas: null, resize() {} },
    };
    return cell;
}

/* ------------------------------------------------------- per-slot wiring */

function wireSlotInput(slot) {
    /* one external-input mapper per slot, resolving bindings from THAT slot's
     * profile (PLAN §4.6) */
    slot.externalInput = createExternalInput({
        emit: (controlId, action) => {
            if (!slot.connected) { return; }
            const code = { A: [1, 2], B: [3, 4], C: [5, 6], D: [7, 8], "1": [9, 10], "2": [11, 12], "3": [13, 14], "4": [15, 16] }[controlId];
            if (!code) { return; }
            if (slot.ubit && slot.ubit.isConnected()) {
                slot.ubit.sendEvent(1104 /* MES_DPAD_CONTROLLER_ID */, action === "touchstart" ? code[0] : code[1]);
            }
        },
        setVisual: (controlId, isDown) => {
            if (slot.display) { slot.display.setElementActive(controlId, isDown); }
        },
        getBinding: (kind, key) => {
            const prof = getProfileForSlot(slot.id);
            return kind === "button" ? controlForButton(prof, key) : controlsForDirection(prof, key);
        },
    });
    /* assign the first free pad to this slot automatically (first-come wins) */
    const pads = listPads();
    const free = pads.find((p) => !p.assignedSlot);
    if (free) { controller.assignPad(free.index, slot.id); slot.controllerIndex = free.index; }
}

/* ------------------------------------------------------- layout sync */

/* the add-robot strip is one slim row now; keep the CSS var in sync anyway */
function syncBarHeight() {
    const bar = document.getElementById("robot-bar");
    if (!bar) { return; }
    document.documentElement.style.setProperty("--robot-bar-h", bar.offsetHeight + "px");
}

/* ------------------------------------------------------- per-player settings */

let rendered = false;

function renderAll() {
    const bar = document.getElementById("robot-bar");
    const grid = document.getElementById("robot-grid");
    if (!bar || !grid) { return; }
    syncBarHeight();
    /* per-player settings section inside the settings dialog (PLAN §4.8) */
    const playersEl = document.getElementById("multi-robot-players");
    if (playersEl) {
        playersEl.innerHTML = "";
        for (const slot of allSlots()) {
            const row = el("div", "player-settings-row");
            row.appendChild(el("span", "player-name", slot.name));

            /* rumble per player */
            const rumbleLabel = el("label", "form-control form-cb player-cb");
            const rumbleCb = document.createElement("input");
            rumbleCb.type = "checkbox";
            rumbleCb.checked = getRumbleForSlot(slot.id);
            rumbleCb.addEventListener("change", () => setRumbleForSlot(slot.id, rumbleCb.checked));
            rumbleLabel.appendChild(rumbleCb);
            rumbleLabel.appendChild(el("span", null, "Rumble"));
            row.appendChild(rumbleLabel);

            /* Nintendo swap per player */
            const ninLabel = el("label", "form-control form-cb player-cb");
            const ninCb = document.createElement("input");
            ninCb.type = "checkbox";
            ninCb.checked = getNintendoForSlot(slot.id);
            ninCb.addEventListener("change", () => setNintendoForSlot(slot.id, ninCb.checked));
            ninLabel.appendChild(ninCb);
            ninLabel.appendChild(el("span", null, "Nintendo"));
            row.appendChild(ninLabel);

            /* deadzone per player */
            const dzWrap = el("div", "player-dz");
            dzWrap.appendChild(el("span", "player-dz-label",
                `Deadzone: ${Math.round(getDeadzoneForSlot(slot.id) * 100)}%`));
            const dzSlider = document.createElement("input");
            dzSlider.type = "range"; dzSlider.min = "5"; dzSlider.max = "50"; dzSlider.step = "1";
            dzSlider.value = String(Math.round(getDeadzoneForSlot(slot.id) * 100));
            const dzLabel = dzWrap.querySelector(".player-dz-label");
            dzSlider.addEventListener("input", () => {
                const pct = Number(dzSlider.value);
                setDeadzoneForSlot(slot.id, pct / 100);
                dzLabel.textContent = `Deadzone: ${pct}%`;
            });
            dzWrap.appendChild(dzSlider);
            row.appendChild(dzWrap);

            playersEl.appendChild(row);
        }
    }

    /* rebuild everything; the pad panels hold no canvas so a fresh render is
     * cheap. Every slot gets a fullscreen cell; the card lives INSIDE the
     * cell now (the card IS the UI), so the old top bar is gone. */
    grid.innerHTML = "";

    for (const slot of allSlots()) {
        const cell = renderGridCell(slot);
        if (!slot.connected) { cell.classList.add("inert"); }
        grid.appendChild(cell);
        if (slot.connected) { wireSlotInput(slot); }
    }

    /* Add-robot: a slim button overlaying the grid's top-right, next to the
     * gear (unlimited slots, PLAN 2.2). bar is declared above. */
    if (bar) {
        bar.innerHTML = "";
        bar.hidden = false;
        const addBtn = el("button", "robot-add-btn", "+ Add robot");
        addBtn.type = "button";
        addBtn.addEventListener("click", async () => {
            try {
                await connectSlot(createSlot().id);
            } catch (e) {
                notif_warn(String(e.message || e));
            }
        });
        bar.appendChild(addBtn);
    }

    rendered = true;
}

/* ------------------------------------------------------- lifecycle (main) */

export function initMultiRobot(singleUbit) {
    document.body.classList.add("multi-robot");
    /* hide the single-mode controller settings: they edit the global profile,
     * which multi mode doesn't use (each player has their own) - keeping them
     * visible confused the settings panel (user feedback) */
    const ctrlSection = document.getElementById("section-controller");
    if (ctrlSection) { ctrlSection.style.display = "none"; }
    const playerSection = document.getElementById("multi-robot-players");
    if (playerSection) { playerSection.style.display = "block"; }
    syncBarHeight();
    addEventListener("resize", syncBarHeight);

    /* E10: adopt an existing single-mode connection instead of dropping it */
    if (singleUbit && singleUbit.isConnected && singleUbit.isConnected()) {
        adoptExistingConnection(singleUbit);
    } else {
        createSlot(); // always at least one card, ready to connect
    }

    /* per-slot sample routing (PLAN §4.5): every assigned pad feeds its slot */
    controller.setSampleHandler((slotId, sample) => {
        const slot = getSlot(slotId);
        if (!slot) { return; }
        if (slot.externalInput) { slot.externalInput.sample(sample); }
        /* live stick readout on the pad panel */
        if (slot.stickLabel) {
            slot.stickLabel.textContent = "stick: " + (sample.direction || "—");
        }
        if (slot.pressedLine) {
            const downs = Object.entries(sample.physicalDown || {})
                .filter(([, d]) => d).map(([i]) => {
                    const names = { 0: "A", 1: "B", 2: "X", 3: "Y", 4: "LB", 5: "RB", 6: "LT", 7: "RT" };
                    return names[i] || `B${i}`;
                });
            slot.pressedLine.textContent = "pressed: " + (downs.length ? downs.join(" + ") : "—");
        }
        /* per-player rumble (PLAN 2.13) */
        if (sample.pressedLogical && sample.pressedLogical.length > (slot._lastPressed || 0)) {
            if (getRumbleForSlot(slotId)) {
                const act = sample.pad && sample.pad.vibrationActuator;
                if (act && typeof act.playEffect === "function") {
                    try { act.playEffect("dual-rumble", { duration: 5, strongMagnitude: 0.5, weakMagnitude: 0.5 }); } catch (e) { /* unsupported */ }
                }
            }
        }
        slot._lastPressed = sample.pressedLogical ? sample.pressedLogical.length : 0;
    });

    controller.onGamepadsChanged(() => {
        /* auto-assign newly appeared pads to slots without one */
        const pads = listPads();
        for (const p of pads) {
            if (!p.assignedSlot) {
                const freeSlot = allSlots().find((s) => s.controllerIndex === null && s.connected);
                if (freeSlot) {
                    controller.assignPad(p.index, freeSlot.id);
                    freeSlot.controllerIndex = p.index;
                }
            }
        }
        renderAll();
    });

    onSlotsChanged(renderAll);
    renderAll();
    saveSlotsForReconnect();

    /* auto-reconnect best effort (E3) - never requestDevice */
    const saved = (() => {
        try { return JSON.parse(localStorage.getItem(SLOTS_BACKUP_KEY) || "[]"); } catch (e) { return []; }
    })();
    if (canAutoReconnect() && saved.length > 0) {
        autoReconnect(saved).then((re) => {
            if (re.length) { notif_info(`Reconnected ${re.length} robot${re.length > 1 ? "s" : ""}.`); }
        });
    }

    /* remember slots for the next page load */
    onSlotsChanged(saveSlotsForReconnect);
    window.addEventListener("beforeunload", saveSlotsForReconnect);
}

/** Toggle OFF: hide the multi UI, stop per-slot routing, keep connections (E11). */
export function teardownMultiRobot() {
    document.body.classList.remove("multi-robot");
    /* restore the single-mode controller settings section */
    const ctrlSection = document.getElementById("section-controller");
    if (ctrlSection) { ctrlSection.style.display = ""; }
    const playerSection = document.getElementById("multi-robot-players");
    if (playerSection) { playerSection.style.display = "none"; }
    document.documentElement.style.setProperty("--robot-bar-h", "0px");
    saveSlotsForReconnect();
    rendered = false;
}
