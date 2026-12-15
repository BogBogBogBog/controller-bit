import { uBitBLE, MESEvents } from "./uBit.js";
import { notif_alert, notif_warn, notif_info, notif_success } from './notification.js';
import { createLineDecoder } from './inbound.js';
import { Gamepad, invalidatePalette } from './gamepad.js';
import { CONTROL_CODES, CONTROL_IDS, getEditableButtonMap, setEditableButtonBinding, getEditableButtonForControl, getProfileTargetLabel,
         getDirectionControls, setDirectionControls, resetBindings, onChange as onChangeBindings,
         physicalLabel, controlLabel, sectorLabel, ALIAS_BY_CONTROL } from './bindings.js';
import * as controller from './controller.js';
import { createExternalInput } from './external-input.js';
import { initShell } from './shell.js';
import { initSettingsNav } from './settings-nav.js';
import * as layouteditor from './layouteditor.js';
import { LAYOUT_OPTIONS } from './layouts.js';
import { isMultiRobotMode, setMultiRobotMode, initMultiRobot, teardownMultiRobot } from './multi-robot.js';

/* aliases used by the settings UI below */
const DIRECTION_ROWS_SAFE = ["up", "down", "left", "right", "upleft", "upright", "downleft", "downright"];

/* Build marker: the first debugging question is "which build am I running?"
 * Log it loudly and stamp it on <html> so it survives caching confusion. */
const BUILD_VERSION = document.querySelector(".app-info .version")?.textContent.trim() || "unknown";
console.log(`%c controller-bit ${BUILD_VERSION} `, "background:#60a5fa;color:#0b1220;font-weight:bold;border-radius:4px");
document.documentElement.dataset.build = BUILD_VERSION;

/* Attempt to install service worker */
let sw = "service-worker.js";
if (navigator.serviceWorker) {
    navigator.serviceWorker.register(
        sw, {scope: '/controller-bit/', updateViaCache: 'none'}
    ).then(registration => {
        registration.onupdatefound = () => {
            const installingWorker = registration.installing;
            if (installingWorker == null) { return; }
            installingWorker.onstatechange = () => {
                if (installingWorker.state === "installed") {
                    if (navigator.serviceWorker.controller) {
                        notif_info("New content is available, relaunch the app to install it.");
                    } else {
                        notif_success("Content is cached for offline use.");
                    }
                }
            };
        };
        registration.update();
    }).catch(error => {
        notif_warn("Could not install service worker...");
        console.error("Error during service worker registration:", error);
    });
}

/* Theme changed -> drop the cached canvas palette and repaint immediately. */
document.addEventListener("controller-bit:theme", () => {
    invalidatePalette();
    gamepad.stage.scheduleFrame();
});

/* Show a warning if bluetooth is unavailable in the browser. */
if (!navigator.bluetooth) {
    console.error("You do not have a bluetooth enabled browser, you need to have a bluetooth enabled browser...");
    notif_alert("Your browser does not seem to support bluetooth. On iPhone, open this page in the Bluefy browser. Otherwise try Chrome or Edge.");
    const helperText = document.getElementById("helper-text");
    if (helperText) { helperText.textContent = "This browser has no Web Bluetooth. Open this page in Chrome or Edge — or in the free Bluefy browser on iPhone."; }
}

/* Define and initialize things */
let gamepad = new Gamepad();
window.gamepad = gamepad;
let ubit = new uBitBLE();

/* Inbound: the micro:bit's MakeCode program can print with serial.writeLine(),
 * and until v2.7.0 nothing listened - the app was write-only, so a crashed
 * robot looked identical to a healthy one. Surface what it says, and use any
 * message as proof of life. */
let robotAliveAt = 0;
const robotLines = createLineDecoder({
    onLine: (line) => {
        robotAliveAt = Date.now();
        notif_info(line);
    },
});
ubit.onUartTx((bytes) => robotLines.push(Uint8Array.from(bytes)));
window.ubit = ubit;

/* Status dot (PLAN §5.3): one colour-coded circle replaces the status-line
 * 5x5 dot-matrix face, driven from the same three call sites. */
const STATUS_LABELS = {
    connected: "Connected",
    disconnected: "Not connected",
    unavailable: "No Bluetooth",
    unknown: "Not connected",
};
function setStatus(state) {
    const dot = document.getElementById("status-dot");
    if (dot) { dot.setAttribute("data-state", state); }
    const label = document.getElementById("status-label");
    if (label) { label.textContent = STATUS_LABELS[state] || STATUS_LABELS.unknown; }
}
setStatus(navigator.bluetooth ? "unknown" : "unavailable");

/* Onboarding + theme + helper card (W1/W7) */
initShell({ document });
initSettingsNav(document);

/* Multi-Robot Mode (PLAN 2.2.0): an explicit toggle in Settings.
 * OFF (default) = today's v2.1.5 app, this whole code path untouched.
 * ON  = the multi-robot UI takes over the main screen; touch is disabled;
 *       each player gets a display canvas, a binding profile and per-player
 *       settings. The single-mode wiring below stays alive but unused while
 *       the toggle is ON (E11: switching OFF restores everything). */
if (isMultiRobotMode()) {
    initMultiRobot(ubit);
    document.getElementById("btn_connect")?.addEventListener("click", () => {
        /* single-mode CONNECT is inert in multi mode - the robot cards own
         * connecting. Point the user at the bar. */
        notif_info("Multi-Robot mode is ON - connect robots from the cards at the top.");
    });
}

/* Orientation flip (W6): re-apply the layout when the phone rotates,
 * but never mid-edit (the editor would wipe in-progress drags). */
gamepad.stage.onOrientationChange = () => {
    if (!gamepad.editMode) { gamepad.refreshLayout(); }
};

/* Soft portrait hint for layout 9 only (E4). */
const portraitHint = document.getElementById("portrait-hint");
function updatePortraitHint() {
    if (!portraitHint) { return; }
    portraitHint.classList.toggle("shown",
        gamepad.currentLayoutId === "9" && gamepad.stage.isPortrait());
}

/* Setup storage and picker for the gamepad layout */
document.querySelector(".settings-dialog #layout").addEventListener("change", (v) => {
    gamepad.setGamepadLayout(v.target.value);
    localStorage.setItem("gamepadLayout", v.target.value);
    document.querySelector(".button-states pre").innerHTML = "No buttons pressed yet";
});
/* A stored layout id that no longer exists must not be trusted: setGamepadLayout
 * would render an empty stage and the user would have no controls at all and no
 * way back except editing storage by hand. This is reachable in the field -
 * storage outlives releases, so dropping or renaming a layout strands every
 * user who had it selected. */
const DEFAULT_LAYOUT_ID = "1";
if (!LAYOUT_OPTIONS.some((o) => o.value === localStorage.getItem("gamepadLayout"))) {
    localStorage.setItem("gamepadLayout", DEFAULT_LAYOUT_ID);
}
gamepad.setGamepadLayout(localStorage.getItem("gamepadLayout"));
document.querySelector(".button-states pre").innerHTML = "No buttons pressed yet";
document.querySelector(".settings-dialog #layout").value = localStorage.getItem("gamepadLayout");

/* Setup storage for toggling touches */
document.querySelector(".settings-dialog #show-touches").addEventListener("change", (v) => {
    gamepad.stage.showTouches = v.target.checked;
    localStorage.setItem("showTouches", v.target.checked);
});
if (localStorage.getItem("showTouches") === null) { localStorage.setItem("showTouches", false); }
gamepad.stage.showTouches = localStorage.getItem("showTouches") == "true";
document.querySelector(".settings-dialog #show-touches").checked = localStorage.getItem("showTouches") == "true";

/* Setup storage for toggling alt text */
document.querySelector(".settings-dialog #show-gamepad-alt-text").addEventListener("change", (v) => {
    gamepad.showAltText = v.target.checked;
    localStorage.setItem("showAltText", v.target.checked);
});
if (localStorage.getItem("showAltText") === null) { localStorage.setItem("showAltText", false); }
gamepad.showAltText = localStorage.getItem("showAltText") == "true";
document.querySelector(".settings-dialog #show-gamepad-alt-text").checked = localStorage.getItem("showAltText") == "true";

/* Button-label mode: Alias (arrows / C-D-E-F) or Raw (protocol A-B-C-D / 1-2-3-4).
 * Raw hides the small protocol letter, because in that mode it would be the
 * same string twice. Persisted exactly like the toggles below. */
{
    const sel = document.querySelector(".settings-dialog #control-labels");
    const apply = (mode) => {
        const raw = mode === "raw";
        gamepad.showProtocolLetter = !raw;
        gamepad.showAliases = !raw;
        invalidatePalette();
        gamepad.stage.scheduleFrame();
    };
    if (sel) {
        sel.addEventListener("change", (v) => {
            apply(v.target.value);
            localStorage.setItem("controlLabels", v.target.value);
        });
        if (localStorage.getItem("controlLabels") === null) { localStorage.setItem("controlLabels", "alias"); }
        const stored = localStorage.getItem("controlLabels") === "raw" ? "raw" : "alias";
        sel.value = stored;
        apply(stored);
    }
}

/* Setup storage for toggling vibration/haptic feedback */
document.querySelector(".settings-dialog #enable-haptic").addEventListener("change", (v) => {
    gamepad.enableVibration = v.target.checked;
    localStorage.setItem("enableHaptic", v.target.checked);
});
if (localStorage.getItem("enableHaptic") === null) { localStorage.setItem("enableHaptic", true); }
gamepad.enableVibration = localStorage.getItem("enableHaptic") == "true";
document.querySelector(".settings-dialog #enable-haptic").checked = localStorage.getItem("enableHaptic") == "true";

/* Setup storage for toggling debug mode */
document.querySelector(".settings-dialog #enable-debug").addEventListener("change", (v) => {
    gamepad.showDebug = v.target.checked;
    if (v.target.checked) {
        document.body.classList.add("debug");
    } else {
        document.body.classList.remove("debug");
    }
    localStorage.setItem("enableDebug", v.target.checked);
});
if (localStorage.getItem("enableDebug") === null) { localStorage.setItem("enableDebug", false); }
gamepad.showDebug = localStorage.getItem("enableDebug") == "true";
if (localStorage.getItem("enableDebug") === "true") {
    document.body.classList.add("debug");
} else {
    document.body.classList.remove("debug");
}
document.querySelector(".settings-dialog #enable-debug").checked = localStorage.getItem("enableDebug") == "true";

/* Setup buttons for opening/closing settings panel */
document.querySelector("#btn_show_settings").addEventListener("click", () => {
    document.querySelector(".settings-dialog").classList.add("shown");
});
document.querySelector("#btn_hide_settings").addEventListener("click", () => {
    document.querySelector(".settings-dialog").classList.remove("shown");
    /* repaint paused while the modal covered the canvas - kick it back */
    gamepad.stage.scheduleFrame();
});

/* Setup actions for bluetooth connect/disconnect buttons */
document.querySelector("#btn_disconnect").addEventListener("click", () => {
    ubit.disconnect();
});
document.getElementById("btn_connect").addEventListener("click", async () => {
    if (!navigator.bluetooth) {
        notif_alert("You need a bluetooth enabled browser for this app to work, try chrome.");
    }
    try {
        await ubit.searchDevice();
    } catch (e) {
        notif_alert(`Could not connect to device: ${e}.`);
    }
});

/* Handle gamepad events */
let gamepadState = {};
gamepad.onTouchEvent(e => {
    /* This is just for the debug data */
    if (["touchstart", "touchmove"].includes(e.action)) {
        gamepadState[e.id] = {state: true, ...e};
    }
    if (["touchend"].includes(e.action)) {
        gamepadState[e.id] = {state: false, ...e};
    }
    let debugString = "";
    for (const [key, value] of Object.entries(gamepadState)) {
        debugString += `${key}: ${value.state ? 'Pressed' : 'Not pressed'}`;
        if (value.hasOwnProperty("x")) {
            debugString += ` (x: ${value.x}, y: ${value.y})`;
        }
        debugString += `\n`;
    }
    document.querySelector(".button-states pre").innerHTML = debugString;
});

/* Single BLE send path for BOTH touch and external controller events
 * (PLAN 4.6/4.7). Replaces the two upstream if/else chains.
 *
 * NOTE: this is the ONLY place that writes a button event to the robot.
 * Callers must already have resolved ownership - it is driven by
 * externalInput's aggregate transitions, never called directly by an input
 * source (that is what produced duplicate DOWNs and premature UPs). */
/* What we last told the robot on the CURRENT connection. Cleared on connect.
 *
 * WHY: a DOWN can be accepted by the robot and then the link dies before the
 * matching UP. The GATT queue is flushed on disconnect, so that UP is gone
 * forever and the robot keeps the button pressed - the user has to press it
 * again to shake it loose. On the next connect we replay exactly those missing
 * UPs. Keeping the set small matters: a blanket release of all 8 controls on
 * every connect sends releases the robot never saw a press for. */
const wireHeld = new Set();
function sendControlEvent(controlId, action) {
    const code = CONTROL_CODES[controlId];
    if (!code) { return; }
    if (ubit.isConnected()) {
        ubit.sendEvent(MESEvents.MES_DPAD_CONTROLLER_ID,
            action === "touchstart" ? code.down : code.up);
        /* record what the robot now believes, so a link drop mid-hold can be
         * repaired on the next connect (see wireHeld / onConnect) */
        if (action === "touchstart") { wireHeld.add(controlId); }
        else { wireHeld.delete(controlId); }
    }
}

/* External controller wiring (PLAN 4.5-4.7). */
const externalInput = createExternalInput({
    /* controller event -> BLE */
    emit: (controlId, action) => sendControlEvent(controlId, action),
    /* controller event -> light up the on-screen control (PLAN 2.11) */
    setVisual: (controlId, isDown) => gamepad.setElementActive(controlId, isDown),
    /* stick -> move the on-screen knob for joystick layouts */
    setStick: () => { /* knob motion handled in sample() below */ },
});

/* Touch events arrive via the gamepad's touch callbacks. They go through the
 * SAME ownership state as the pad, so touching the on-screen A while the pad
 * already holds A neither double-fires nor releases it when the finger lifts
 * (the pad is still holding it). */
gamepad.onTouchEvent(e => {
    if (e.type === "GamepadJoystick") { return; }   // sticks have their own path
    if (e.action === "touchstart") { externalInput.touchDown(e.id); return; }
    if (e.action !== "touchend") { return; }
    externalInput.touchUp(e.id);
    /* the button cleared its own pressed look on touchend; keep it lit when
     * another source (e.g. the pad) still holds this control */
    if (externalInput.isDown(e.id)) { gamepad.setElementActive(e.id, true); }
});

controller.start(sample => {
    externalInput.sample(sample);
    /* mirror stick movement onto on-screen joysticks (any layout with one) */
    for (const el of gamepad.registeredElements) {
        if (el.type === "GamepadJoystick") {
            gamepad.setJoystickAxes(el.id, sample.axes.x, sample.axes.y);
        }
    }
    /* settings "test" line */
    const testEl = document.getElementById("controller-test-input");
    if (testEl) {
        testEl.textContent = controller.lastInputSummary(sample);
    }
    /* haptic mirror: rumble on any fresh logical press (PLAN 2.17) */
    if (sample.pressedLogical && sample.pressedLogical.length > lastPressedCount) {
        controller.rumble(5, 0.5);
    }
    lastPressedCount = sample.pressedLogical ? sample.pressedLogical.length : 0;
});
let lastPressedCount = 0;

controller.onGamepadsChanged(list => {
    const listEl = document.getElementById("controller-list");
    if (!listEl) { return; }
    listEl.innerHTML = "";
    if (!list.length) {
        const li = document.createElement("li");
        li.textContent = "No controller detected. Press a button on your controller.";
        listEl.appendChild(li);
        return;
    }
    for (const gp of list) {
        const li = document.createElement("li");
        li.textContent = `${gp.active ? "▶ " : "   "}${gp.id}`;
        if (gp.active) { li.classList.add("active"); }
        listEl.appendChild(li);
    }
});

/* Release everything the controller holds if the browser tab is hidden or
 * the pad vanishes mid-press (edge 6.3). */
document.addEventListener("visibilitychange", () => {
    if (document.hidden) { externalInput.releaseAll(); }
});
addEventListener("gamepaddisconnected", () => {
    externalInput.releaseAll();
    gamepad.clearExternalState();
});

/* Setup handlers for ubit (bluetooth) events + status dot (W5/W7) */
ubit.onConnect(() => {
    document.body.classList.add("connected");
    setStatus("connected");
    /* replay the UPs the dead connection never delivered */
    for (const controlId of wireHeld) {
        const code = CONTROL_CODES[controlId];
        if (code) { ubit.sendEvent(MESEvents.MES_DPAD_CONTROLLER_ID, code.up); }
    }
    wireHeld.clear();
    /* drop our own held state too, so the next poll frame re-presses whatever
     * the user is still physically holding */
    externalInput.releaseAll();
    /* The touch sticks have no poll frame to do that re-press for them: they
     * only act on a SECTOR CHANGE, and a sector equal to the remembered one is
     * skipped (see the touchmove handler below). releaseAll() dropped what
     * they held, so forget the sectors too - otherwise a stick the user is
     * still holding stays dead until they return it to centre and push again,
     * and each further move emits releases for a hold already dropped. The
     * element stays active on purpose: it is still being touched, and the
     * joystick zeroes its axes when inactive, which would lose the position
     * the next move has to re-press from. */
    stickStates.clear();
});

ubit.onDisconnect(() => {
    document.body.classList.remove("connected");
    setStatus("disconnected");
});


/* Touch stick -> MES_DPAD (2.4.9, user: "convert to mes dpad first before
 * sending not send the uart").
 *
 * The original repo streamed raw UART frames (x:/y:) for layout 9, which
 * needs special firmware. Our sticks now speak the SAME protocol as the
 * external controller: position -> direction sector -> MES_DPAD button
 * down/up via the standard direction bindings. Works for every layout
 * with a joystick (4's "stick", 9's "left"/"right", editor-added sticks)
 * and honours the user's direction bindings.
 *
 * PER-STICK STATE (2.5.2): layout 9 has TWO joysticks ("left" and "right"),
 * and the editor can add more. These used to share ONE module-level
 * `stickSector`, so pushing the second stick was seen as a sector change of
 * the first and released it - forward died the moment you touched the other
 * stick. State is now keyed by the joystick's element id. */
const stickStates = new Map(); // element id -> { sector, pending, pendingCount }

function stickStateFor(id) {
    let s = stickStates.get(id);
    if (!s) {
        s = { sector: null, pending: null, pendingCount: 0 };
        stickStates.set(id, s);
    }
    return s;
}

/* Every press/release goes through the SAME ownership state as pad buttons,
 * so two sticks (or a stick and a pad) holding one control emit exactly one
 * DOWN and one UP. */
function touchStickPress(controlId) {
    if (externalInput && typeof externalInput.touchDown === "function") {
        externalInput.touchDown(controlId);
    } else {
        const code = CONTROL_CODES[controlId];
        if (code && ubit.isConnected()) { ubit.sendEvent(MESEvents.MES_DPAD_CONTROLLER_ID, code.down); }
    }
}

function touchStickRelease(controlId) {
    if (externalInput && typeof externalInput.touchUp === "function") {
        externalInput.touchUp(controlId);
    } else {
        const code = CONTROL_CODES[controlId];
        if (code && ubit.isConnected()) { ubit.sendEvent(MESEvents.MES_DPAD_CONTROLLER_ID, code.up); }
    }
}

function touchStickSendSector(newSector, oldSector) {
    if (!ubit.isConnected()) { return; }
    /* release the old sector's controls first (matches external-input) */
    const oldControls = oldSector ? getDirectionControls(oldSector) : [];
    const newControls = newSector ? getDirectionControls(newSector) : [];
    for (const controlId of oldControls) {
        if (!newControls.includes(controlId)) { touchStickRelease(controlId); }
    }
    for (const controlId of newControls) { touchStickPress(controlId); }
}

gamepad.onTouchEvent(e => {
    if (e.type !== "GamepadJoystick") { return; }         // buttons have their own path
    if (e.action !== "touchmove" && e.action !== "touchend") { return; }

    const stick = stickStateFor(e.id);

    if (e.action === "touchend") {
        /* released: release everything THIS stick's sector held */
        touchStickSendSector(null, stick.sector);
        stick.sector = null; stick.pending = null; stick.pendingCount = 0;
        return;
    }

    /* e.x / e.y are normalised -100..100 from the joystick element.
     *
     * AXIS CONVENTION (user bug 2.4.10: "backward is forward and forward is
     * backward"): the joystick payload uses SCREEN orientation, i.e. y > 0
     * when the finger is ABOVE the centre (the knob is drawn at cY - mouseY).
     * directionOf() uses GAMEPAD/axis orientation where y = -1 is UP. The y
     * sign therefore has to be flipped here, or pushing forward reports
     * "down" - exactly the reported inversion.
     */
    const nx = (typeof e.x === "number" ? e.x : 0) / 100;
    const ny = -(typeof e.y === "number" ? e.y : 0) / 100;
    const dir = controller.directionOf(nx, ny, 0.30);
    if (dir === stick.sector) { stick.pending = null; stick.pendingCount = 0; return; }

    /* hysteresis: accept after 2 consecutive moves in the new sector */
    if (dir === stick.pending) {
        stick.pendingCount++;
    } else {
        stick.pending = dir;
        stick.pendingCount = 1;
    }
    if (stick.pendingCount >= 2 || dir === null) {
        const old = stick.sector;
        stick.sector = dir;
        stick.pending = null; stick.pendingCount = 0;
        touchStickSendSector(dir, old);
    }
});

/* ------------------------------------------------------------ settings UI */

/* Controller settings (PLAN 2.10, 2.16-2.18). Mimics the existing
 * settings storage pattern (see show-touches above). */
function bindToggle(id, storageKey, apply, defaultValue) {
    const el = document.querySelector(`.settings-dialog #${id}`);
    if (!el) { return; }
    if (localStorage.getItem(storageKey) === null) {
        localStorage.setItem(storageKey, defaultValue);
    }
    el.checked = localStorage.getItem(storageKey) == "true";
    apply(el.checked);
    el.addEventListener("change", (v) => {
        localStorage.setItem(storageKey, v.target.checked);
        apply(v.target.checked);
    });
}

bindToggle("enable-controller-rumble", "controllerRumble",
    v => controller.setRumbleEnabled(v), "false");
bindToggle("enable-controller-nintendo", "controllerNintendoSwap",
    v => controller.setNintendoSwap(v), "false");

/* Deadzone slider: 5%..50%, live % label */
{
    const slider = document.querySelector(".settings-dialog #controller-deadzone");
    const label = document.querySelector(".settings-dialog #controller-deadzone-value");
    if (slider && label) {
        const dz = controller.getDeadzone();
        slider.value = Math.round(dz * 100);
        label.textContent = `${Math.round(dz * 100)}%`;
        slider.addEventListener("input", (v) => {
            const pct = Number(v.target.value);
            controller.setDeadzone(pct / 100);
            label.textContent = `${pct}%`;
        });
    }
}

/* Remap UI (PLAN 2.12-2.15): press-to-bind, auto-save, reset button. */

/* The settings <form> is a layout container only - nothing in it should ever
 * submit. Block submission outright (Enter key in a control, or any button
 * that slips through without type="button"): a submit reloads the page and
 * closes the dialog. */
document.querySelector(".settings-dialog form").addEventListener("submit", (e) => {
    e.preventDefault();
});

/* Remap UI v2 (user-reported redesign): rows are the micro:bit BLE buttons.
 * Each row: "micro:bit A  <-  Button 0 (pad A / bottom)   [Rebind]".
 * Rebind = "press the pad button that should send this micro:bit button".
 * Stick sectors are a second table with per-sector control pickers. */
{
    const table = document.querySelector(".settings-dialog #remap-table");
    if (table) {
        let capturingRow = null; // controlId currently waiting for a press

        const makeButton = (text) => {
            /* MUST be type="button": these live inside the settings <form>;
             * default type is submit = page reload = dialog vanishes. */
            const b = document.createElement("button");
            b.type = "button";
            b.textContent = text;
            b.classList.add("rebind-button");
            return b;
        };

        const render = () => {
            table.innerHTML = "";
            /* Whose bindings am I editing? In multi-robot mode each robot has
             * its own profile, so say which one instead of leaving the user to
             * guess (they reported the pane vanishing with no explanation). */
            const targetEl = document.getElementById("bindings-target");
            if (targetEl) {
                const label = getProfileTargetLabel();
                targetEl.textContent = label ? `Editing: ${label}` : "";
                targetEl.hidden = !label;
            }            for (const controlId of CONTROL_IDS) {
                const tr = document.createElement("tr");

                const tdControl = document.createElement("td");
                tdControl.textContent = controlLabel(controlId);
                tr.appendChild(tdControl);

                const tdPhysical = document.createElement("td");
                const physical = getEditableButtonForControl(controlId);
                tdPhysical.textContent = physical === null
                    ? "(unbound)"
                    : physicalLabel(physical);
                if (capturingRow === controlId) {
                    tdPhysical.textContent = "press a pad button…";
                    tdPhysical.classList.add("capturing");
                } else {
                    tdPhysical.classList.remove("capturing");
                }
                tr.appendChild(tdPhysical);

                const tdAction = document.createElement("td");
                const btn = makeButton("Rebind");
                btn.addEventListener("click", () => {
                    capturingRow = controlId;
                    externalInput.beginCapture(idx => {
                        setEditableButtonBinding(controlId, idx);
                        capturingRow = null;
                        render();
                    });
                    render();
                });
                tdAction.appendChild(btn);
                tr.appendChild(tdAction);

                table.appendChild(tr);
            }
        };
        render();
        onChangeBindings(() => render());

        /* Switching to Bindings must refresh the "Editing: <profile>" line:
         * that line depends on which robot is configured, which can change
         * while the pane is closed. */
        document.addEventListener("controller-bit:topic", (e) => {
            if (e.detail === "bindings") { render(); }
        });

        const resetBtn = document.querySelector(".settings-dialog #remap-reset");
        if (resetBtn) {
            resetBtn.addEventListener("click", () => {
                resetBindings();
                externalInput.releaseAll();
                capturingRow = null;
                render();
            });
        }
    }
}

/* Stick direction remapping: each sector lists the micro:bit buttons it
 * fires; toggling a chip on/off edits the sector's set (diagonals default
 * to two buttons - PLAN 2.20). */
{
    const dirTable = document.querySelector(".settings-dialog #direction-table");
    if (dirTable) {
        const render = () => {
            dirTable.innerHTML = "";
            for (const sector of DIRECTION_ROWS_SAFE) {
                const tr = document.createElement("tr");

                const tdLabel = document.createElement("td");
                tdLabel.textContent = sectorLabel(sector);
                tr.appendChild(tdLabel);

                const tdChips = document.createElement("td");
                const active = getDirectionControls(sector);
                for (const controlId of CONTROL_IDS) {
                    const chip = document.createElement("button");
                    chip.type = "button";
                    /* alias, not the bare protocol letter: this row is read to
                     * decide what a stick direction fires, and "▲" answers that
                     * faster than "A". The letter stays in the title so the
                     * firmware mapping is still one hover away. */
                    chip.textContent = ALIAS_BY_CONTROL[controlId] || controlId;
                    chip.title = `micro:bit ${controlId}`;
                    chip.classList.add("dir-chip");
                    if (active.includes(controlId)) { chip.classList.add("on"); }
                    chip.addEventListener("click", () => {
                        const cur = getDirectionControls(sector);
                        if (cur.includes(controlId)) {
                            // keep at least one control per sector
                            if (cur.length > 1) {
                                setDirectionControls(sector, cur.filter(c => c !== controlId));
                            }
                        } else {
                            setDirectionControls(sector, [...cur, controlId]);
                        }
                    });
                    tdChips.appendChild(chip);
                }
                tr.appendChild(tdChips);

                dirTable.appendChild(tr);
            }
        };
        render();
        onChangeBindings(render);
    }
}

/* ------------------------------------------------- layout editor (W9) */
{
    const editBtn = document.getElementById("btn_edit_layout");
    const bar = document.getElementById("layout-editor-bar");
    const addSelect = document.getElementById("editor-add-control");
    const removeBtn = document.getElementById("editor-remove");
    const resetBtn = document.getElementById("editor-reset");
    const doneBtn = document.getElementById("editor-done");
    let selectedId = null;

    function setEditing(on) {
        document.body.classList.toggle("editing", on);
        gamepad.editMode = on;
        gamepad.stage.canvas.style.touchAction = on ? "none" : "";
        if (!on) { selectedId = null; }
        bar.classList.toggle("shown", on);
    }

    editBtn.addEventListener("click", () => {
        /* the editor draws on the gamepad canvas, which sits UNDER this
         * dialog (z-index 50) - close the dialog so the canvas is usable */
        document.querySelector(".settings-dialog").classList.remove("shown");
        setEditing(true);
    });
    doneBtn.addEventListener("click", () => setEditing(false));

    removeBtn.addEventListener("click", () => {
        if (!selectedId) { return; }
        /* Never leave an empty layout. Count the controls actually ON the
         * canvas - registeredElements already includes editor-added rows and
         * excludes removed ones.
         *
         * This used to add Object.keys(over).length, the stored override map,
         * which also holds the {removed:true} entries this guard has just
         * written and every "add:" row already counted above. The total grew
         * with each removal, so the guard never fired: removing all five
         * controls of layout 4 left a blank canvas with nothing to press. */
        if (gamepad.registeredElements.length <= 1) { return; }
        layouteditor.setElementOverride(gamepad.currentOrientationKey, selectedId, { removed: true });
        gamepad.refreshLayout();
        selectedId = null;
    });

    /* Reset clears BOTH orientation keys for this layout (FIX.md #5). */
    resetBtn.addEventListener("click", () => {
        layouteditor.clearLayout(gamepad.currentLayoutId);
        layouteditor.clearLayout(gamepad.currentLayoutId + ":p");
        gamepad.refreshLayout();
        selectedId = null;
    });

    addSelect.addEventListener("change", () => {
        const kind = addSelect.value;
        if (!kind) { return; }
        const isStick = kind === "joystick";
        const id = isStick ? "stick" : kind;
        /* refuse duplicates: two rows with one id would double-fire BLE
         * events and confuse Remove (FIX.md #3) */
        const exists = gamepad.registeredElements.some(el => el.id === id);
        if (exists) {
            notif_warn(`A control "${id}" is already on this layout.`);
            addSelect.value = "";
            return;
        }
        // add = pre-seed a custom override so refreshLayout includes it;
        // gamepad.setGamepadLayout unions preset rows with custom-only rows
        layouteditor.setElementOverride(gamepad.currentOrientationKey, `add:${id}:${Date.now()}`, { x: 0, y: 0, scale: 1, add: isStick ? "joystick" : "button", control: id });
        gamepad.refreshLayout();
        addSelect.value = "";
    });

    /* editor gestures on the canvas: tap = select, drag = move */
    const canvas = gamepad.stage.canvas;
    let dragging = null;
    const toVirtual = (clientX, clientY) => {
        const rect = canvas.getBoundingClientRect();
        const sy = canvas.height / rect.height; // device px per css px
        const cx = (clientX - rect.left) * sy;
        const cy = (clientY - rect.top) * sy;
        // virtual units: scale = canvasHeight/100, origin per alignment is
        // handled by converting to fraction-of-height offset from centre
        return { fx: (cx / canvas.height) - 0.5, fy: (cy / canvas.height) - 0.5 };
    };

    canvas.addEventListener("pointerdown", (e) => {
        if (!gamepad.editMode) { return; }
        e.preventDefault();
        /* capture the pointer so drags survive leaving the canvas/window
         * (FIX.md #7) */
        try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* old browsers */ }
        const target = gamepad.stage.getTarget(e.clientX, e.clientY);
        selectedId = target ? target.id : null;
        if (target) {
            dragging = { id: target.id, startFx: toVirtual(e.clientX, e.clientY).fx, startFy: toVirtual(e.clientX, e.clientY).fy,
                         origX: target.x, origY: target.y };
        }
    });
    canvas.addEventListener("pointermove", (e) => {
        if (!gamepad.editMode || !dragging) { return; }
        e.preventDefault();
        const p = toVirtual(e.clientX, e.clientY);
        /* delta from drag start, in virtual units (fx/fy are fractions of
         * canvas height; virtual units are percent-of-height). Bounds come
         * from the live canvas aspect so controls stay reachable
         * (FIX.md #6). */
        const bounds = layouteditor.virtualBounds(canvas.width, canvas.height);
        const nx = layouteditor.clampVirtual(dragging.origX + (p.fx - dragging.startFx) * 100, bounds);
        const ny = layouteditor.clampVirtual(dragging.origY + (p.fy - dragging.startFy) * 100, bounds);
        dragging.curX = nx; dragging.curY = ny;
    });
    const endDrag = () => {
        if (!dragging) { return; }
        if (typeof dragging.curX === "number") {
            layouteditor.setElementOverride(gamepad.currentOrientationKey, dragging.id,
                { x: dragging.curX, y: dragging.curY });
            gamepad.refreshLayout();
        }
        dragging = null;
    };
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);
}

/* ------------------------------------------------- helper card (W7) */
{
    const helperBtn = document.getElementById("btn_connect_helper");
    const dismissBtn = document.getElementById("helper-dismiss");
    const dismissKey = "helperDismissed";
    if (dismissBtn) {
        dismissBtn.addEventListener("click", () => {
            document.body.classList.remove("disconnected-help");
            try { sessionStorage.setItem(dismissKey, "true"); } catch (e) { /* ignore */ }
        });
        try {
            if (sessionStorage.getItem(dismissKey) === "true") {
                document.body.classList.remove("disconnected-help");
            }
        } catch (e) { /* ignore */ }
    }
    if (helperBtn) {
        helperBtn.addEventListener("click", () => document.getElementById("btn_connect").click());
    }
}

/* ------------------------------------------- multi-robot toggle (PLAN 2.10) */
{
    const toggle = document.querySelector(".settings-dialog #enable-multi-robot");
    const playersEl = document.getElementById("multi-robot-players");
    if (toggle) {
        toggle.checked = isMultiRobotMode();
        toggle.addEventListener("change", (v) => {
            const on = v.target.checked;
            setMultiRobotMode(on);
            if (on) {
                document.getElementById("robot-bar").hidden = false;
                document.getElementById("robot-grid").hidden = false;
                initMultiRobot(ubit);
                notif_info("Multi-Robot mode ON - connect robots from the cards at the top.");
            } else {
                document.getElementById("robot-bar").hidden = true;
                document.getElementById("robot-grid").hidden = true;
                if (playersEl) { playersEl.innerHTML = ""; }
                teardownMultiRobot();
                notif_info("Multi-Robot mode OFF.");
            }
        });
        /* reflect initial state: show/hide containers at boot */
        const onAtBoot = isMultiRobotMode();
        document.getElementById("robot-bar").hidden = !onAtBoot;
        document.getElementById("robot-grid").hidden = !onAtBoot;
    }
}
