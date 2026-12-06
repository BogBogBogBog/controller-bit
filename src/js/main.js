import { uBitBLE, MESEvents } from "./uBit.js";
import { notif_alert, notif_warn, notif_info, notif_success } from './notification.js';
import { Gamepad } from './gamepad.js';
import { CONTROL_CODES, CONTROL_IDS, getButtonMap, setButtonBinding, getButtonForControl,
         getDirectionControls, setDirectionControls, resetBindings, onChange as onChangeBindings,
         physicalLabel, sectorLabel } from './bindings.js';
import * as controller from './controller.js';
import { createExternalInput } from './external-input.js';

/* aliases used by the settings UI below */
const DIRECTION_ROWS_SAFE = ["up", "down", "left", "right", "upleft", "upright", "downleft", "downright"];

/* Attempt to install service worker */
let sw = "service-worker.js";
if (navigator.serviceWorker) {
    navigator.serviceWorker.register(
        sw, {scope: '/controller-bit/'}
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

/* Allow the ignore-landscape-warning button to work */
document.getElementById("btn_ignore_landscape_warning").addEventListener("click", () => {
    document.body.classList.add("ignore-landscape-warning");
});

/* Show a warning if bluetooth is unavailable in the browser. */
if (!navigator.bluetooth) {
    //alert("Bluetooth not enabled in your browser, this won't work...");
    console.error("You do not have a bluetooth enabled browser, you need to have a bluetooth enabled browser...");
    notif_alert("Your browser does not seem to support bluetooth, try using Google Chrome or Microsoft Edge.");
}

/* Define and initialize things */
let gamepad = new Gamepad();
window.gamepad = gamepad;
let ubit = new uBitBLE();
window.ubit = ubit;

/* Setup storage and picker for the gamepad layout */
document.querySelector(".settings-dialog #layout").addEventListener("change", (v) => {
    gamepad.setGamepadLayout(v.target.value);
    localStorage.setItem("gamepadLayout", v.target.value);
    document.querySelector(".button-states pre").innerHTML = "No buttons pressed yet";
});
if (localStorage.getItem("gamepadLayout") === null) { localStorage.setItem("gamepadLayout", "1"); }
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
 * (PLAN 4.6/4.7). Replaces the two upstream if/else chains. */
function sendControlEvent(controlId, action) {
    const code = CONTROL_CODES[controlId];
    if (!code) { return; }
    if (ubit.isConnected()) {
        ubit.sendEvent(MESEvents.MES_DPAD_CONTROLLER_ID,
            action === "touchstart" ? code.down : code.up);
    }
}

/* Touch events arrive via the gamepad's touch callbacks. */
gamepad.onTouchEvent(e => {
    if (e.action === "touchstart" || e.action === "touchend") {
        sendControlEvent(e.id, e.action);
    }
});

/* External controller wiring (PLAN 4.5-4.7). */
const externalInput = createExternalInput({
    /* controller event -> BLE */
    emit: (controlId, action) => sendControlEvent(controlId, action),
    /* controller event -> light up the on-screen control (PLAN 2.11) */
    setVisual: (controlId, isDown) => gamepad.setElementActive(controlId, isDown),
    /* stick -> move the on-screen knob for joystick layouts */
    setStick: () => { /* knob motion handled in sample() below */ },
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

/* Setup handlers for ubit (bluetooth) events */
ubit.onConnect(() => {
    document.body.classList.add("connected");
});

ubit.onDisconnect(() => {
    document.body.classList.remove("connected");
});


/* UART joystick stream (layout 9 only). Touch joystick elements have ids
 * "left"/"right"; layout 4's external-joystick element is "stick" and must
 * never reach this (PLAN 4.3, edge 6.19). Touch events carry x/y; external
 * controller stick sends discrete events only (PLAN 2.19). */
let gamepadJoysickState = {};
gamepad.onTouchEvent(e => {
    if (e.id === "right") {
        gamepadJoysickState.x = e.x;
    }
    if (e.id === "left") {
        gamepadJoysickState.y = e.y;
    }
});

let i = 0;
setInterval(() => {
    if ((i==0) && gamepadJoysickState.hasOwnProperty("x")) {
        ubit.sendUart(`x:${gamepadJoysickState.x}\n`);
    }
    if ((i==1) && gamepadJoysickState.hasOwnProperty("y")) {
        ubit.sendUart(`y:${gamepadJoysickState.y}\n`);
    }
    i++;
    if (i>1) { i = 0; }
}, 20);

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
            for (const controlId of CONTROL_IDS) {
                const tr = document.createElement("tr");

                const tdControl = document.createElement("td");
                tdControl.textContent = `micro:bit ${controlId}`;
                tr.appendChild(tdControl);

                const tdPhysical = document.createElement("td");
                const physical = getButtonForControl(controlId);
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
                        setButtonBinding(controlId, idx);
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
                    chip.textContent = controlId;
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
