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
import { createExternalInput } from "./external-input.js";
import * as controller from "./controller.js";
import {
    listProfiles, getProfileForSlot, setProfileForSlot, deleteProfile,
    getProfile, saveProfile, createProfile, renameProfile,
    controlForButton, controlsForDirection,
} from "./profiles.js";
import * as bindings from "./bindings.js";import {
    getDeadzoneForSlot, setDeadzoneForSlot,
    getRumbleForSlot, setRumbleForSlot,
    getNintendoForSlot, setNintendoForSlot,
    listPads,
} from "./controller.js";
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

    /* column 1: the controller line only.
     * The card already states its connection with the .robot-dot lamp in the
     * title row, so the old 5x5 face here was pure decoration - and the status
     * line answers the same question with one dot (v2.6.0), so the card does
     * not need a second indicator either. */
    const faceCol = el("div", "robot-card-mid");
    faceCol.appendChild(el("span", "robot-controller-line",
        slot.connected ? (slot.controllerIndex !== null ? `Controller ${slot.controllerIndex + 1}` : "No pad") : "—"));
    body.appendChild(faceCol);

    /* column 2: controller, profile+delete - stacked.
     * NO layout dropdown (user: pointless in multi mode - the pad panel is
     * not a touch layout, so per-player layouts mean nothing here). */
    const ctrlCol = el("div", "robot-card-col");

    /* per-card CONTROLLER selector (user request): pick which physical pad
     * drives this robot. Exclusive both ways - choosing a pad here releases
     * it from any other robot, and a robot holds only one pad. */
    const padRow = el("div", "robot-card-pad");
    padRow.appendChild(el("span", "robot-card-label", "Controller"));
    const padSel = el("select", "robot-pad-select");
    const padsNow = listPads();
    const noneOpt = document.createElement("option");
    noneOpt.value = ""; noneOpt.textContent = padsNow.length ? "— none —" : "No controller detected";
    padSel.appendChild(noneOpt);
    for (const p of padsNow) {
        const o = document.createElement("option");
        o.value = String(p.index);
        /* label: "Controller 2 — Xbox Wireless Controller" */
        o.textContent = `Controller ${p.index + 1} — ${String(p.id).slice(0, 28)}`;
        if (p.assignedSlot && p.assignedSlot !== slot.id) {
            o.textContent += `  (on ${p.assignedSlot})`;
        }
        padSel.appendChild(o);
    }
    padSel.value = slot.controllerIndex === null ? "" : String(slot.controllerIndex);
    padSel.addEventListener("change", () => {
        const val = padSel.value;
        if (val === "") {
            controller.unassignSlot(slot.id);
            slot.controllerIndex = null;
        } else {
            const idx = Number(val);
            controller.assignPad(idx, slot.id);
            slot.controllerIndex = idx;
        }
        notif_info(val === ""
            ? `${slot.name}: controller released.`
            : `${slot.name}: controller ${Number(val) + 1} assigned.`);
        renderAll();
    });
    padRow.appendChild(padSel);
    ctrlCol.appendChild(padRow);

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
    /* New + Rename. The card could previously only pick or delete, so the
     * profile list was whatever migration produced and could never grow. */
    const newBtn = el("button", "robot-profile-new", "New");
    newBtn.type = "button";
    newBtn.title = "Create a profile with default bindings";
    newBtn.addEventListener("click", () => {
        const name = window.prompt("Name for the new profile:", "Profile 2");
        if (name === null) { return; }
        const created = createProfile(name);
        if (!created) {
            notif_warn("That profile name is empty, too long, or already in use.");
            return;
        }
        setProfileForSlot(slot.id, created);
        notif_info(`${slot.name} now uses the new profile "${created}".`);
        renderAll();
    });
    profileRow.appendChild(newBtn);

    const renameBtn = el("button", "robot-profile-rename", "Rename");
    renameBtn.type = "button";
    renameBtn.title = "Rename this profile";
    renameBtn.addEventListener("click", () => {
        const current = profSel.value;
        const name = window.prompt("New name for this profile:", current);
        if (name === null || name.trim() === current) { return; }
        if (renameProfile(current, name.trim())) {
            notif_info(`Profile "${current}" renamed to "${name.trim()}".`);
            renderAll();
        } else {
            notif_warn("That name is empty, already used, or invalid.");
        }
    });
    profileRow.appendChild(renameBtn);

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

/* MULTI-MODE DISPLAY (user, final): the CARD is the whole screen.
 * No touch canvas, no big button panel. Each robot is one full-height card
 * that fills the viewport, scrolls sideways to the next robot, and carries a
 * compact chips row showing which micro:bit buttons the player's controller
 * is pressing right now. */
function renderGridCell(slot) {
    const cell = el("div", "robot-grid-cell");
    cell.dataset.slotId = slot.id;

    /* the card IS the cell content, full height */
    const card = renderCard(slot);
    card.classList.add("robot-card-full");
    slot.cardEl = card;
    cell.appendChild(card);

    /* compact pressed-chips row (replaces the big button panel).
     * Labelled with the same alias the stage draws, so a user watching a card
     * light up sees the name they pressed rather than a second vocabulary. The
     * protocol letter stays in the title. */
    const chips = el("div", "robot-chips");
    slot.padButtons = {};
    for (const id of ["A", "B", "C", "D", "1", "2", "3", "4"]) {
        const b = el("div", "robot-chip", bindings.ALIAS_BY_CONTROL[id] || id);
        b.dataset.control = id;
        b.title = `micro:bit ${id}`;
        chips.appendChild(b);
        slot.padButtons[id] = b;
    }
    card.appendChild(chips);

    /* live stick direction, one compact line */
    slot.stickLabel = el("div", "robot-stick-line", "stick: —");
    card.appendChild(slot.stickLabel);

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
    /* CREATE ONCE PER SLOT. renderAll() runs on every controller change and on
     * every slot change, so rebuilding the mapper here replaced it mid-press:
     * the new mapper starts with an empty lastPhysicalDown, sees the button the
     * user is already holding as a fresh press, and sends a SECOND DOWN for a
     * press the robot already knows about (observed: A↓ A↓ A↑). The mapper
     * keeps its own held-control state, so it must outlive a re-render. */
    if (slot.externalInput) { return; }
    /* removeSlot() releases this slot's controller through this hook - it was
     * never assigned, so the guard there did nothing and the pad stayed bound
     * to the deleted slot. autoAssignPads() skips pads that already have an
     * assignedSlot, so every robot added after a removal came up with "No pad"
     * and ignored a connected controller until it was re-picked by hand. */
    slot.onUnassign = () => { controller.unassignSlot(slot.id); };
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
    /* assign the first free pad to this slot automatically (first-come
     * wins) - through the same guarded path as onGamepadsChanged */
    autoAssignPads();
}

/* ------------------------------------------------------- layout sync */

/* the cards bar height varies with content; expose it as a CSS var so the
 * canvas grid starts exactly below it (no overlap, no wasted space) */
function syncBarHeight() {
    const bar = document.getElementById("robot-bar");
    if (!bar) { return; }
    document.documentElement.style.setProperty("--robot-bar-h", bar.offsetHeight + "px");
}

/* ------------------------------------------------------- per-player settings */

let rendered = false;
let lastAddClick = 0;   // one slot per click gesture (see the Add handler)
let rendering = false;  // re-entrancy guard: a nested render double-appends cards

function renderAll() {
    if (rendering) { return; }
    rendering = true;
    try {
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

    /* rebuild: one card per robot, side by side in the sideways strip.
     * Cards keep no canvas, so a fresh render is cheap. wireSlotInput runs
     * for EVERY slot - pad assignment must not depend on being connected
     * (user bug: pad connected but no action until reconnect). */
    grid.innerHTML = "";
    for (const slot of allSlots()) {
        const cell = renderGridCell(slot);
        if (!slot.connected) { cell.classList.add("inert"); }
        grid.appendChild(cell);
        wireSlotInput(slot);
    }

    /* the top strip holds only the Add-robot button */
    if (bar) {
        bar.innerHTML = "";
        bar.hidden = false;
        const addBtn = el("button", "robot-add-btn", "+ Add robot");
        addBtn.type = "button";
        addBtn.addEventListener("click", () => {
            /* ONLY create the slot and show its card - like an empty save
             * slot. Connecting is a separate, deliberate tap on that card's
             * Connect button (requestDevice needs its own user gesture and
             * blocks the chooser if fired from here). */
            /* one slot per gesture: createSlot -> onSlotsChanged -> renderAll
             * rebuilds this bar mid-click, and a re-dispatched click would
             * create two slots from one tap (found by the two-robot E2E) */
            const now = Date.now();
            if (now - lastAddClick < 300) { return; }
            lastAddClick = now;
            const slot = createSlot();
            /* scroll the new card into view, so it never looks like nothing
             * happened (was: card added off-screen) */
            requestAnimationFrame(() => {
                const cell = grid.querySelector(`[data-slot-id="${slot.id}"]`);
                if (cell && typeof cell.scrollIntoView === "function") {
                    cell.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
                }
            });
        });
        bar.appendChild(addBtn);
    }

    rendered = true;
    } finally {
    rendering = false;
    }
}

/* ------------------------------------------------------- lifecycle (main) */

/* Pad auto-assignment, guarded against re-entrancy: assignPad fires
 * onGamepadsChanged synchronously and this handler listens to that event -
 * without the guard, assignment re-triggers itself until the stack blows
 * (2.4.6 regression found by the two-robot E2E test). */
let assigning = false;
function autoAssignPads() {
    if (assigning) { return; }
    assigning = true;
    try {
        const pads = listPads();
        for (const p of pads) {
            if (p.assignedSlot) { continue; }
            const freeSlot = allSlots().find((s) => s.controllerIndex === null);
            if (!freeSlot) { break; }
            freeSlot.controllerIndex = p.index;   // claim FIRST, then bind
            controller.assignPad(p.index, freeSlot.id);
        }
    } finally {
        assigning = false;
    }
}

/*
 * Point the Bindings pane at the profile of the robot being configured.
 *
 * Called at init AND again once the first slot exists: the target resolves the
 * slot lazily, so an early call renders "no robot" until a card is created.
 */
function bindBindingsToActiveSlot() {
    const target = () => {
        const slots = allSlots();
        return slots.length ? slots[0] : null;
    };
    const profileNameFor = (slot) => (slot ? getProfileForSlot(slot.id) : null);
    bindings.setProfileTarget({
        getButtons: () => (getProfile(profileNameFor(target())) || {}).buttons || {},
        getDirections: () => (getProfile(profileNameFor(target())) || {}).directions || {},
        setButton: (controlId, physicalIdx) => {
            const slot = target();
            const name = profileNameFor(slot);
            const prof = getProfile(name);
            if (!prof) { return; }
            const buttons = Object.assign({}, prof.buttons);
            /* 1:1 - one physical button per control, like setButtonBinding */
            for (const [idxStr, ctrl] of Object.entries(buttons)) {
                if (ctrl === controlId && Number(idxStr) !== physicalIdx) { delete buttons[idxStr]; }
            }
            buttons[String(physicalIdx)] = controlId;
            saveProfile(name, Object.assign({}, prof, { buttons }));
        },
        label: () => {
            const slot = target();
            const name = profileNameFor(slot);
            /* Say what is actually true: with no robot there is nothing to
             * edit yet, and a silent/blank line is what made the pane feel
             * broken. */
            return slot && name ? (slot.name + ' - profile "' + name + '"') : "no robot yet - add one above";
        },
    });
}

export function initMultiRobot(singleUbit) {    document.body.classList.add("multi-robot");
    /* Hide the GLOBAL pad settings (deadzone, rumble, Nintendo swap): multi mode
     * does not use them - each robot card carries its own controller picker and
     * profile.
     *
     * IMPORTANT: this must NOT target #section-controller. The settings were
     * split into topics in v2.6.0, and #section-controller is now the BINDINGS
     * pane (the remap + direction tables). Bindings are still what the user
     * edits in multi mode - one profile per robot - so hiding it made the whole
     * pane vanish and left no way to rebind. */
    const globalControls = document.getElementById("section-controls");
    if (globalControls) { globalControls.style.display = "none"; }
    const playerSection = document.getElementById("multi-robot-players");
    if (playerSection) { playerSection.style.display = "block"; }
    /* Bindings pane edits the SELECTED robot's profile, not a global set
     * nothing reads in this mode (user: "bindings disappear in multi robot"). */
    bindBindingsToActiveSlot();
    syncBarHeight();
    addEventListener("resize", syncBarHeight);

    /* E10: adopt an existing single-mode connection instead of dropping it */
    if (singleUbit && singleUbit.isConnected && singleUbit.isConnected()) {
        adoptExistingConnection(singleUbit);
    } else {
        createSlot(); // always at least one card, ready to connect
    }

    /* Slots exist only now, and the profile target resolves lazily from them -
     * so tell the Bindings pane to re-read it. Without this the target line
     * keeps the "no robot" text it rendered before the first card existed. */
    bindBindingsToActiveSlot();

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
        /* auto-assign newly appeared pads to slots without one.
         * NOTE: independent of connection state - a pad present at boot
         * (browsers remember pads) must drive the robot the moment the
         * robot connects, so the assignment is made as soon as the pad
         * exists. (User bug: pad connected but no action.) */
        autoAssignPads();
        renderAll();
    });

    /* same pass once at boot: a pad may already be present before any
     * gamepadconnected event fires (lazy reporting, FIX.md #10) */
    autoAssignPads();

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

    /* strip navigation: scroll wheel + phone swipe (user request) */
    enableStripNavigation();
}

/** Toggle OFF: hide the multi UI, stop per-slot routing, keep connections (E11). */
export function teardownMultiRobot() {
    document.body.classList.remove("multi-robot");
    /* hand the Bindings pane back to the global set */
    bindings.setProfileTarget(null);
    /* restore the global pad settings hidden by initMultiRobot - symmetric with
     * what the init hid (#section-controls, NOT #section-controller/bindings) */
    const globalControls = document.getElementById("section-controls");
    if (globalControls) { globalControls.style.display = ""; }
    const playerSection = document.getElementById("multi-robot-players");
    if (playerSection) { playerSection.style.display = "none"; }
    document.documentElement.style.setProperty("--robot-bar-h", "0px");
    saveSlotsForReconnect();
    rendered = false;
}

/* ------------------------------------------------------- strip navigation */

let stripNavInstalled = false;

/**
 * Make the card strip navigable:
 *  - mouse WHEEL scrolls it sideways (vertical wheel input maps to cards)
 *  - phone SWIPE drags the strip directly (pointer events, works with touch)
 * The strip is overflow-x:auto already; this adds the input paths the
 * browser does not provide by default (vertical wheel -> horizontal scroll,
 * and touch-drag on non-scrollable children).
 */
function enableStripNavigation() {
    if (stripNavInstalled) { return; }
    stripNavInstalled = true;
    const grid = document.getElementById("robot-grid");
    if (!grid) { return; }

    /* vertical wheel -> horizontal card scrolling (like a normal web app's
     * horizontal carousels). Horizontal wheel/trackpad input passes through. */
    grid.addEventListener("wheel", (e) => {
        if (grid.scrollWidth <= grid.clientWidth) { return; } // nothing to scroll
        if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { return; } // already horizontal
        grid.scrollLeft += e.deltaY;
        e.preventDefault();
    }, { passive: false });

    /* touch swipe: the cards contain selects/text; a raw drag on them does
     * not scroll. Track touchmove and drive scrollLeft manually once the
     * gesture is clearly horizontal (so vertical page scroll still works). */
    let touchX = null;
    let touchStartScroll = 0;
    grid.addEventListener("touchstart", (e) => {
        if (grid.scrollWidth <= grid.clientWidth) { return; }
        touchX = e.touches[0].clientX;
        touchStartScroll = grid.scrollLeft;
    }, { passive: true });
    grid.addEventListener("touchmove", (e) => {
        if (touchX === null) { return; }
        const x = e.touches[0].clientX;
        const dx = x - touchX;
        /* only take over when the gesture is predominantly horizontal */
        if (Math.abs(dx) < 12) { return; }
        grid.scrollLeft = touchStartScroll - dx;
        e.preventDefault();
    }, { passive: false });
    const endTouch = () => { touchX = null; };
    grid.addEventListener("touchend", endTouch, { passive: true });
    grid.addEventListener("touchcancel", endTouch, { passive: true });
}
