var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// src/js/notification.js
function notif(notif_c) {
  let notification_area = document.querySelector(".statusline .notification-area");
  if (notification_area.querySelector(".notification") === null && waiting_timer === void 0) {
    if (screen.availHeight > screen.availWidth && !document.body.classList.contains("ignore-landscape-warning")) {
      waiting_timer = setInterval(() => {
        if (screen.availHeight < screen.availWidth || document.body.classList.contains("ignore-landscape-warning")) {
          clearInterval(waiting_timer);
          waiting_timer = void 0;
          notif(notif_queue.pop());
        }
      }, 1e3);
      notif_queue.push(notif_c);
      return;
    }
    let notif_elem = document.createElement("div");
    notif_elem.className = "notification";
    notif_elem.appendChild(notif_c[0]);
    notif_elem.appendChild(notif_c[1]);
    notification_area.appendChild(notif_elem);
    notification_area.classList.add("show");
    setTimeout(() => {
      notification_area.classList.remove("show");
      notif_elem.querySelector("p").style.opacity = "0";
      setTimeout(() => {
        notification_area.removeChild(notif_elem);
        if (notif_queue.length > 0) {
          notif(notif_queue.pop());
        }
      }, 1e3);
    }, 1e4);
  } else {
    notif_queue.push(notif_c);
  }
}
function notif_alert(alert_str) {
  let div = document.createElement("div");
  div.className = "notification-content";
  let text = document.createElement("p");
  text.innerHTML = alert_str;
  div.appendChild(text);
  let icon = document.createElement("i");
  icon.className = "alert fas fa-exclamation-triangle";
  div.appendChild(icon);
  notif([icon, div]);
}
function notif_warn(alert_str) {
  let div = document.createElement("div");
  div.className = "notification-content";
  let text = document.createElement("p");
  text.innerHTML = alert_str;
  div.appendChild(text);
  let icon = document.createElement("i");
  icon.className = "warning fas fa-exclamation-triangle";
  div.appendChild(icon);
  notif([icon, div]);
}
function notif_info(info_str) {
  let div = document.createElement("div");
  div.className = "notification-content";
  let text = document.createElement("p");
  text.innerHTML = info_str;
  div.appendChild(text);
  let icon = document.createElement("i");
  icon.className = "info fas fa-info-circle";
  div.appendChild(icon);
  notif([icon, div]);
}
function notif_success(success_str) {
  let div = document.createElement("div");
  div.className = "notification-content";
  let text = document.createElement("p");
  text.innerHTML = success_str;
  div.appendChild(text);
  let icon = document.createElement("i");
  icon.className = "success fas fa-check-circle";
  div.appendChild(icon);
  notif([icon, div]);
}
var waiting_timer, notif_queue;
var init_notification = __esm({
  "src/js/notification.js"() {
    waiting_timer = void 0;
    notif_queue = [];
  }
});

// src/js/uBit.js
function uartBytesFromEvent(event) {
  const value = event && event.target && event.target.value;
  if (!value) {
    return [];
  }
  const out = [];
  const len = typeof value.byteLength === "number" ? value.byteLength : 0;
  for (let i = 0; i < len; i++) {
    out.push(value.getUint8(i));
  }
  return out;
}
var UART_SERVICE_UUID, UART_TX_CHARACTERISTIC_UUID, UART_RX_CHARACTERISTIC_UUID, EVENT_SERVICE_UUID, CLIENTEVENT_CHARACTERISTIC_UUID, MESEvents, MAX_WRITE_ATTEMPTS, RETRY_BACKOFF_MS, BluetoothService, EventService, UartService, uBitBLE;
var init_uBit = __esm({
  "src/js/uBit.js"() {
    init_notification();
    UART_SERVICE_UUID = "6e400001-b5a3-f393-e0a9-e50e24dcca9e";
    UART_TX_CHARACTERISTIC_UUID = "6e400002-b5a3-f393-e0a9-e50e24dcca9e";
    UART_RX_CHARACTERISTIC_UUID = "6e400003-b5a3-f393-e0a9-e50e24dcca9e";
    EVENT_SERVICE_UUID = "e95d93af-251d-470a-a062-fa1922dfa9a8";
    CLIENTEVENT_CHARACTERISTIC_UUID = "e95d5404-251d-470a-a062-fa1922dfa9a8";
    MESEvents = {
      MES_DPAD_CONTROLLER_ID: 1104,
      MES_DPAD_BUTTON_A_DOWN: 1,
      MES_DPAD_BUTTON_A_UP: 2,
      MES_DPAD_BUTTON_B_DOWN: 3,
      MES_DPAD_BUTTON_B_UP: 4,
      MES_DPAD_BUTTON_C_DOWN: 5,
      MES_DPAD_BUTTON_C_UP: 6,
      MES_DPAD_BUTTON_D_DOWN: 7,
      MES_DPAD_BUTTON_D_UP: 8,
      MES_DPAD_BUTTON_1_DOWN: 9,
      MES_DPAD_BUTTON_1_UP: 10,
      MES_DPAD_BUTTON_2_DOWN: 11,
      MES_DPAD_BUTTON_2_UP: 12,
      MES_DPAD_BUTTON_3_DOWN: 13,
      MES_DPAD_BUTTON_3_UP: 14,
      MES_DPAD_BUTTON_4_DOWN: 15,
      MES_DPAD_BUTTON_4_UP: 16
    };
    MAX_WRITE_ATTEMPTS = 3;
    RETRY_BACKOFF_MS = 30;
    BluetoothService = class {
      gattEventQueue = [];
      SERVICE_UUID = null;
      pumpInterval = null;
      /* true while a writeValue promise is pending - BLE serializes GATT
       * operations, so a second overlapping write would be rejected and its
       * event lost (see doGattEvent) */
      writeInFlight = false;
      doGattEvent() {
        if (this.writeInFlight) {
          return;
        }
        if (this.gattEventQueue.length === 0) {
          return;
        }
        const job = this.gattEventQueue.shift();
        this.writeInFlight = true;
        Promise.resolve().then(job).catch((e) => {
          const attempts = (job.__attempts || 0) + 1;
          if (attempts <= MAX_WRITE_ATTEMPTS) {
            job.__attempts = attempts;
            this.gattEventQueue.unshift(job);
            return new Promise((r) => setTimeout(r, RETRY_BACKOFF_MS));
          }
          console.debug("GATT write dropped after retries:", e && e.message);
        }).then(() => {
          this.writeInFlight = false;
          if (this.gattEventQueue.length > 0) {
            this.doGattEvent();
          }
        });
      }
      /* Drop everything queued - called when the device disconnects, so a
       * dead characteristic never replays stale button states on reconnect. */
      flushGattEventQueue() {
        this.gattEventQueue.length = 0;
      }
      /* takes the owning connection's liveness check - service instances
       * have no isConnected of their own (2.4.6: an interval that throws
       * 'isConnected is not a function' would silently kill the pump). */
      startPump(isConnectedFn) {
        if (this.pumpInterval) {
          return;
        }
        this.pumpInterval = setInterval(() => {
          const alive = typeof isConnectedFn === "function" ? isConnectedFn() : true;
          if (!alive) {
            clearInterval(this.pumpInterval);
            this.pumpInterval = null;
            return;
          }
          this.doGattEvent();
        }, 40);
      }
      stopPump() {
        if (this.pumpInterval) {
          clearInterval(this.pumpInterval);
          this.pumpInterval = null;
        }
        this.flushGattEventQueue();
      }
    };
    EventService = class _EventService extends BluetoothService {
      /* Implements methods for interacting with microbit EventService */
      static SERVICE_UUID = EVENT_SERVICE_UUID;
      service;
      constructor(service, ubitEvent) {
        super();
        this.service = service;
        this.ubitEvent = ubitEvent;
        console.debug("EventService initialized.");
      }
      sendEvent(event_type, event_value) {
        this.gattEventQueue.push(() => {
          return this.ubitEvent.writeValue(
            new Uint16Array([event_type, event_value])
          );
        });
      }
      static async getService(gattServer) {
        console.debug("Getting EventService");
        let service = await gattServer.getPrimaryService(_EventService.SERVICE_UUID);
        console.debug("Getting ClientEvent characteristic");
        let ubitEventCharacteristic = await service.getCharacteristic(CLIENTEVENT_CHARACTERISTIC_UUID);
        return new _EventService(service, ubitEventCharacteristic);
      }
    };
    UartService = class _UartService extends BluetoothService {
      /* Implements methods for interacting with microbit UartService */
      static SERVICE_UUID = UART_SERVICE_UUID;
      handlers = [];
      constructor(service, uartTx, uartRx) {
        super();
        this.service = service;
        this.uartTx = uartTx;
        this.uartRx = uartRx;
        console.debug("UartService initialized.");
      }
      async sendUart(str, isVolatile = true) {
        let encoder = new TextEncoder();
        try {
          await this.uartRx.writeValue(
            encoder.encode(str)
          );
        } catch (e) {
          if (!isVolatile) {
            console.error(e);
          }
        }
      }
      #onUartTx(e) {
        const bytes = uartBytesFromEvent(e);
        for (let i = 0; i < this.handlers.length; i++) {
          this.handlers[i](bytes);
        }
      }
      onUartTx(callback) {
        this.handlers.push(callback);
      }
      static async getService(gattServer) {
        console.debug("Getting UartService");
        let service = await gattServer.getPrimaryService(_UartService.SERVICE_UUID);
        console.debug("Getting Uart characteristics");
        let uartTxCharacteristic = await service.getCharacteristic(UART_TX_CHARACTERISTIC_UUID);
        let uartRxCharacteristic = await service.getCharacteristic(UART_RX_CHARACTERISTIC_UUID);
        const instance = new _UartService(service, uartTxCharacteristic, uartRxCharacteristic);
        await uartTxCharacteristic.startNotifications();
        uartTxCharacteristic.addEventListener("characteristicvaluechanged", (e) => {
          instance.#onUartTx(e);
        });
        return instance;
      }
    };
    uBitBLE = class {
      eventService;
      eventServiceAvailable = false;
      uartService;
      uartServiceAvailable = false;
      uartTxHandlers = [];
      device;
      /* Multi-robot (PLAN 2.2.0 §4.1): each connection carries its identity so
       * callbacks can be routed back to the owning slot. Single mode ignores
       * the extra argument (existing callers take no parameters). */
      slotId = null;
      constructor(slotId = null) {
        this.slotId = slotId;
        this.onConnectCallback = [];
        this.onDisconnectCallback = [];
      }
      /**
       * Bind the disconnect handler for ONE connection. The device is captured
       * here rather than read from the event, so the check is reliable even
       * where a browser delivers the event without a usable `target`.
       */
      #listenForDisconnect(device) {
        device.addEventListener("gattserverdisconnected", (e) => {
          this.#onDisconnect(e, device);
        });
      }
      #onDisconnect(e, source) {
        console.debug("Device disconnected", e);
        const from = source || e && e.target;
        if (from && this.device && from !== this.device) {
          console.debug("Ignoring disconnect from a superseded device");
          return;
        }
        if (this.eventService) {
          this.eventService.stopPump();
        }
        if (this.uartService) {
          this.uartService.stopPump();
        }
        for (let i = 0; i < this.onDisconnectCallback.length; i++) {
          this.onDisconnectCallback[i](this.slotId);
        }
      }
      #onConnect() {
        console.debug("Device connected");
        if (this.eventService) {
          this.eventService.startPump(() => this.isConnected());
        }
        for (let i = 0; i < this.onConnectCallback.length; i++) {
          this.onConnectCallback[i](this.slotId);
        }
      }
      onConnect(callbackFunction) {
        this.onConnectCallback.push(callbackFunction);
      }
      onDisconnect(callbackFunction) {
        this.onDisconnectCallback.push(callbackFunction);
      }
      isConnected() {
        if (this.device) {
          return this.device.gatt.connected;
        } else {
          return false;
        }
      }
      disconnect() {
        if (this.isConnected()) {
          this.device.gatt.disconnect();
        }
      }
      /**
       * Re-attach a remembered device (auto-reconnect, PLAN 2.8/E3). Same
       * service setup as searchDevice but without requestDevice - the device
       * object comes from navigator.bluetooth.getDevices().
       */
      async reattach(device) {
        this.device = device;
        this.#listenForDisconnect(device);
        console.log("Reconnecting to device", this.device.name, this.device.id);
        console.debug("Connection to GATT server...");
        const server = await this.device.gatt.connect();
        console.debug("Getting services...");
        try {
          const eventService = await EventService.getService(server);
          this.eventService = eventService;
          this.eventServiceAvailable = true;
        } catch (e) {
          this.eventServiceAvailable = false;
          console.debug("Could not get EventService");
        }
        try {
          const uartService = await UartService.getService(server);
          this.uartService = uartService;
          for (let i = 0; i < this.uartTxHandlers.length; i++) {
            this.uartService.onUartTx(this.uartTxHandlers[i]);
          }
          this.uartServiceAvailable = true;
        } catch (e) {
          this.uartServiceAvailable = false;
          console.debug("Could not get UartService");
        }
        this.#onConnect();
      }
      async searchDevice() {
        this.device = await navigator.bluetooth.requestDevice({
          filters: [{ namePrefix: "BBC micro:bit" }],
          optionalServices: [EVENT_SERVICE_UUID, UART_SERVICE_UUID]
        });
        this.#listenForDisconnect(this.device);
        console.log("Connected to new device", this.device.name, this.device.id);
        console.debug("Connection to GATT server...");
        const server = await this.device.gatt.connect();
        console.debug("Getting services...");
        try {
          const eventService = await EventService.getService(server);
          this.eventService = eventService;
          this.eventServiceAvailable = true;
        } catch (e) {
          this.eventServiceAvailable = false;
          console.debug("Could not get EventService");
          notif_warn("Connected device's firmware does not support bluetooth EventService, gamepad will not work.");
        }
        try {
          const uartService = await UartService.getService(server);
          this.uartService = uartService;
          for (let i = 0; i < this.uartTxHandlers.length; i++) {
            this.uartService.onUartTx(this.uartTxHandlers[i]);
          }
          this.uartServiceAvailable = true;
        } catch (e) {
          this.uartServiceAvailable = false;
          console.debug("Could not get UartService", e);
          notif_info("Connected device's firmware does not support bluetooth UartService, joysticks won't work.");
        }
        this.#onConnect();
      }
      sendEvent(event_type, event_value) {
        if (this.isConnected() && this.eventServiceAvailable) {
          this.eventService.sendEvent(event_type, event_value);
        } else {
          console.debug(`Could not send event {${event_type}, ${event_value}}, because: ${this.isConnected() ? "Device does not have EventService characteristic" : "No device connected"}.`);
        }
      }
      sendUart(str) {
        if (this.isConnected() && this.uartServiceAvailable) {
          this.uartService.sendUart(str);
        } else {
          console.debug(`Could not send uart data, because: ${this.isConnected() ? "Device does not have UartService characteristic" : "No device connected"}.`);
        }
      }
      onUartTx(callback) {
        this.uartTxHandlers.push(callback);
        if (this.uartServiceAvailable) {
          this.uartService.onUartTx(callback);
        }
      }
    };
  }
});

// src/js/bindings.js
function sanitiseDirections(raw) {
  const out = Object.assign({}, DEFAULT_DIRECTION_MAP);
  if (!raw || typeof raw !== "object") {
    return out;
  }
  for (const [sector, value] of Object.entries(raw)) {
    if (!Array.isArray(value)) {
      continue;
    }
    out[sector] = value.filter((id) => CONTROL_CODES.hasOwnProperty(id));
  }
  return out;
}
function sanitiseButtons(raw) {
  const out = Object.assign({}, DEFAULT_BUTTON_MAP);
  if (!raw || typeof raw !== "object") {
    return out;
  }
  for (const [idx, control] of Object.entries(raw)) {
    if (typeof control !== "string") {
      continue;
    }
    if (!CONTROL_CODES.hasOwnProperty(control)) {
      continue;
    }
    out[idx] = control;
  }
  return out;
}
function load() {
  if (state) {
    return state;
  }
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && parsed.buttons && typeof parsed.buttons === "object" && parsed.directions && typeof parsed.directions === "object") {
        state = {
          buttons: sanitiseButtons(parsed.buttons),
          directions: sanitiseDirections(parsed.directions)
        };
        if (JSON.stringify(state) !== JSON.stringify({
          buttons: parsed.buttons,
          directions: parsed.directions
        })) {
          save2();
        }
        return state;
      }
    }
  } catch (e) {
  }
  state = {
    buttons: Object.assign({}, DEFAULT_BUTTON_MAP),
    directions: Object.assign({}, DEFAULT_DIRECTION_MAP)
  };
  return state;
}
function save2() {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  } catch (e) {
  }
}
function changed() {
  for (const cb of listeners) {
    cb();
  }
}
function setProfileTarget(hooks) {
  profileTarget = hooks;
  changed();
}
function getProfileTargetLabel() {
  return profileTarget && typeof profileTarget.label === "function" ? profileTarget.label() : null;
}
function getEditableButtonForControl(controlId) {
  const buttons = profileTarget ? profileTarget.getButtons() : load().buttons;
  for (const [idxStr, ctrl] of Object.entries(buttons)) {
    if (ctrl === controlId) {
      return Number(idxStr);
    }
  }
  return null;
}
function setEditableButtonBinding(controlId, physicalIdx) {
  if (!CONTROL_CODES.hasOwnProperty(controlId)) {
    return;
  }
  if (profileTarget) {
    profileTarget.setButton(controlId, physicalIdx);
    changed();
    return;
  }
  setButtonBinding(controlId, physicalIdx);
}
function getControlForButton(physicalIdx) {
  return load().buttons[String(physicalIdx)] || null;
}
function setButtonBinding(controlId, physicalIdx) {
  if (!CONTROL_CODES.hasOwnProperty(controlId)) {
    return;
  }
  const { buttons } = load();
  for (const [idxStr, ctrl] of Object.entries(buttons)) {
    if (ctrl === controlId && Number(idxStr) !== physicalIdx) {
      delete buttons[idxStr];
    }
  }
  buttons[String(physicalIdx)] = controlId;
  save2();
  changed();
}
function getDirectionControls(sector) {
  return (load().directions[sector] || []).slice();
}
function setDirectionControls(sector, controlIds) {
  const valid = controlIds.filter((id) => CONTROL_CODES.hasOwnProperty(id));
  load().directions[sector] = valid;
  save2();
  changed();
}
function resetBindings() {
  state = {
    buttons: Object.assign({}, DEFAULT_BUTTON_MAP),
    directions: Object.assign({}, DEFAULT_DIRECTION_MAP)
  };
  save2();
  changed();
}
function onChange(cb) {
  listeners.push(cb);
}
function physicalLabel(physicalIdx) {
  const names = {
    0: "Button 0 (pad A / bottom)",
    1: "Button 1 (pad B / right)",
    2: "Button 2 (pad X / left)",
    3: "Button 3 (pad Y / top)",
    4: "Button 4 (LB)",
    5: "Button 5 (RB)",
    6: "Button 6 (LT)",
    7: "Button 7 (RT)"
  };
  return names[physicalIdx] || `Button ${physicalIdx}`;
}
function controlLabel(controlId) {
  const alias = ALIAS_BY_CONTROL[controlId];
  return alias ? `${alias} (${controlId})` : `micro:bit ${controlId}`;
}
function sectorLabel(sector) {
  const names = {
    up: "Stick up",
    down: "Stick down",
    left: "Stick left",
    right: "Stick right",
    upleft: "Stick up-left",
    upright: "Stick up-right",
    downleft: "Stick down-left",
    downright: "Stick down-right"
  };
  return names[sector] || sector;
}
var ALIAS_BY_CONTROL, CONTROL_CODES, CONTROL_IDS, DEFAULT_BUTTON_MAP, DEFAULT_DIRECTION_MAP, DIRECTION_ROWS, STORAGE_KEY, state, listeners, profileTarget;
var init_bindings = __esm({
  "src/js/bindings.js"() {
    ALIAS_BY_CONTROL = {
      "A": "\u25B2",
      "B": "\u25BC",
      "C": "\u25C0",
      "D": "\u25B6",
      "1": "D",
      "2": "E",
      "3": "F",
      "4": "C"
    };
    CONTROL_CODES = {
      "A": { down: 1, up: 2 },
      "B": { down: 3, up: 4 },
      "C": { down: 5, up: 6 },
      "D": { down: 7, up: 8 },
      "1": { down: 9, up: 10 },
      "2": { down: 11, up: 12 },
      "3": { down: 13, up: 14 },
      "4": { down: 15, up: 16 }
    };
    CONTROL_IDS = ["A", "B", "C", "D", "1", "2", "3", "4"];
    DEFAULT_BUTTON_MAP = {
      "0": "A",
      // pad A (bottom)      -> micro:bit A
      "1": "B",
      // pad B (right)       -> micro:bit B
      "2": "C",
      // pad X (left)        -> micro:bit C
      "3": "D",
      // pad Y (top)         -> micro:bit D
      "4": "1",
      // pad LB              -> micro:bit 1
      "5": "2",
      // pad RB              -> micro:bit 2
      "6": "3",
      // pad LT              -> micro:bit 3
      "7": "4",
      // pad RT              -> micro:bit 4
      "12": "A",
      // pad D-pad up        -> micro:bit A (same as stick up)
      "13": "B",
      // pad D-pad down      -> micro:bit B (same as stick down)
      "14": "C",
      // pad D-pad left      -> micro:bit C (same as stick left)
      "15": "D"
      // pad D-pad right     -> micro:bit D (same as stick right)
    };
    DEFAULT_DIRECTION_MAP = {
      "up": ["A"],
      "down": ["B"],
      "left": ["C"],
      "right": ["D"],
      "upleft": ["A", "C"],
      "upright": ["A", "D"],
      "downleft": ["B", "C"],
      "downright": ["B", "D"]
    };
    DIRECTION_ROWS = Object.keys(DEFAULT_DIRECTION_MAP);
    STORAGE_KEY = "controllerBindingsV2";
    state = null;
    listeners = [];
    profileTarget = null;
  }
});

// src/js/profiles.js
function readJSON(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}
function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
  }
}
function blankProfile() {
  return {
    buttons: Object.assign({}, DEFAULT_BUTTON_MAP),
    directions: Object.assign({}, DEFAULT_DIRECTION_MAP)
  };
}
function sanitise(data) {
  if (!data || typeof data !== "object" || !data.buttons || !data.directions) {
    return null;
  }
  return {
    buttons: Object.assign({}, DEFAULT_BUTTON_MAP, data.buttons),
    directions: Object.assign({}, DEFAULT_DIRECTION_MAP, data.directions)
  };
}
function migrateLegacy() {
  if (migrated) {
    return;
  }
  migrated = true;
  const profiles = readJSON(PROFILES_KEY);
  if (profiles && typeof profiles === "object" && Object.keys(profiles).length > 0) {
    return;
  }
  const legacy = sanitise(readJSON(LEGACY_KEY));
  const all = readJSON(PROFILES_KEY) || {};
  all[DEFAULT_PROFILE_NAME] = legacy || blankProfile();
  writeJSON(PROFILES_KEY, all);
  if (!readJSON(ACTIVE_KEY)) {
    writeJSON(ACTIVE_KEY, DEFAULT_PROFILE_NAME);
  }
}
function listProfiles() {
  migrateLegacy();
  const all = readJSON(PROFILES_KEY) || { [DEFAULT_PROFILE_NAME]: blankProfile() };
  return Object.keys(all).sort();
}
function getProfile(name) {
  migrateLegacy();
  const all = readJSON(PROFILES_KEY) || {};
  return sanitise(all[name]) || sanitise(readJSON(LEGACY_KEY)) || blankProfile();
}
function saveProfile(name, data) {
  if (!name || typeof name !== "string") {
    return false;
  }
  const clean = sanitise(data);
  if (!clean) {
    return false;
  }
  const all = readJSON(PROFILES_KEY) || {};
  all[name] = clean;
  writeJSON(PROFILES_KEY, all);
  return true;
}
function createProfile(name) {
  const clean = typeof name === "string" ? name.trim() : "";
  if (!clean || clean.length > 40) {
    return null;
  }
  const all = readJSON(PROFILES_KEY) || {};
  if (Object.prototype.hasOwnProperty.call(all, clean)) {
    return null;
  }
  all[clean] = blankProfile();
  writeJSON(PROFILES_KEY, all);
  return clean;
}
function deleteProfile(name) {
  migrateLegacy();
  const all = readJSON(PROFILES_KEY) || {};
  if (!all[name] || Object.keys(all).length <= 1) {
    return false;
  }
  delete all[name];
  writeJSON(PROFILES_KEY, all);
  const slots2 = readJSON(SLOT_KEY) || {};
  let changed2 = false;
  for (const [slotId, prof] of Object.entries(slots2)) {
    if (prof === name) {
      slots2[slotId] = DEFAULT_PROFILE_NAME;
      changed2 = true;
    }
  }
  if (changed2) {
    writeJSON(SLOT_KEY, slots2);
  }
  if (readJSON(ACTIVE_KEY) === name) {
    writeJSON(ACTIVE_KEY, DEFAULT_PROFILE_NAME);
  }
  return true;
}
function renameProfile(oldName, newName) {
  if (!oldName || !newName || oldName === newName) {
    return false;
  }
  const all = readJSON(PROFILES_KEY) || {};
  if (!all[oldName] || all[newName]) {
    return false;
  }
  all[newName] = all[oldName];
  delete all[oldName];
  writeJSON(PROFILES_KEY, all);
  if (readJSON(ACTIVE_KEY) === oldName) {
    writeJSON(ACTIVE_KEY, newName);
  }
  const slots2 = readJSON(SLOT_KEY) || {};
  for (const [slotId, prof] of Object.entries(slots2)) {
    if (prof === oldName) {
      slots2[slotId] = newName;
    }
  }
  writeJSON(SLOT_KEY, slots2);
  return true;
}
function getActiveProfile() {
  migrateLegacy();
  const name = readJSON(ACTIVE_KEY) || DEFAULT_PROFILE_NAME;
  const all = readJSON(PROFILES_KEY) || {};
  return all[name] ? name : DEFAULT_PROFILE_NAME;
}
function getProfileForSlot(slotId) {
  const slots2 = readJSON(SLOT_KEY) || {};
  const name = slots2[slotId];
  if (name && (readJSON(PROFILES_KEY) || {})[name]) {
    return name;
  }
  return getActiveProfile();
}
function setProfileForSlot(slotId, name) {
  const all = readJSON(PROFILES_KEY) || {};
  if (!all[name]) {
    return false;
  }
  const slots2 = readJSON(SLOT_KEY) || {};
  slots2[slotId] = name;
  writeJSON(SLOT_KEY, slots2);
  return true;
}
function controlForButton(profileName, physicalIdx) {
  const prof = getProfile(profileName);
  return prof.buttons[String(physicalIdx)] || null;
}
function controlsForDirection(profileName, sector) {
  const prof = getProfile(profileName);
  return (prof.directions[sector] || []).slice();
}
var PROFILES_KEY, ACTIVE_KEY, SLOT_KEY, LEGACY_KEY, DEFAULT_PROFILE_NAME, migrated;
var init_profiles = __esm({
  "src/js/profiles.js"() {
    init_bindings();
    PROFILES_KEY = "controllerProfiles";
    ACTIVE_KEY = "controllerActiveProfile";
    SLOT_KEY = "controllerSlotProfiles";
    LEGACY_KEY = "controllerBindingsV2";
    DEFAULT_PROFILE_NAME = "Default";
    migrated = false;
  }
});

// src/js/robot-manager.js
var robot_manager_exports = {};
__export(robot_manager_exports, {
  adoptExistingConnection: () => adoptExistingConnection,
  allSlots: () => allSlots,
  autoReconnect: () => autoReconnect,
  canAutoReconnect: () => canAutoReconnect,
  connectSlot: () => connectSlot,
  createSlot: () => createSlot,
  disconnectSlot: () => disconnectSlot,
  getSlot: () => getSlot,
  onSlotsChanged: () => onSlotsChanged,
  removeSlot: () => removeSlot,
  renameSlot: () => renameSlot,
  slotCount: () => slotCount
});
function emitChange() {
  for (const cb of listeners2) {
    cb();
  }
}
function onSlotsChanged(cb) {
  listeners2.push(cb);
}
function createSlot(name) {
  const id = `slot-${nextSlotNumber}`;
  nextSlotNumber += 1;
  const slot = {
    id,
    name: name || `Robot ${nextSlotNumber - 1}`,
    ubit: null,
    device: null,
    // BluetoothDevice once paired (dedup: E5)
    connected: false,
    profileName: getProfileForSlot(id),
    layoutId: "1",
    settings: {},
    // { rumble?, nintendo?, deadzone? } per-player
    display: null,
    // DisplayGamepad (set by the UI layer)
    controllerIndex: null,
    // gamepad index bound to this slot
    externalInput: null
    // per-slot input mapper (set by the UI layer)
  };
  slots.set(id, slot);
  emitChange();
  return slot;
}
function removeSlot(slotId) {
  var _a3, _b;
  const slot = slots.get(slotId);
  if (!slot) {
    return false;
  }
  if (slot.onUnassign) {
    slot.onUnassign();
  }
  if (slot.connected) {
    disconnectSlot(slotId);
  }
  if (slot.ubit) {
    (_b = (_a3 = slot.ubit).stopPump) == null ? void 0 : _b.call(_a3);
  }
  slots.delete(slotId);
  emitChange();
  return true;
}
function getSlot(slotId) {
  return slots.get(slotId) || null;
}
function allSlots() {
  return [...slots.values()];
}
function slotCount() {
  return slots.size;
}
function renameSlot(slotId, name) {
  const slot = slots.get(slotId);
  if (!slot || !name) {
    return false;
  }
  slot.name = String(name);
  emitChange();
  return true;
}
async function connectSlot(slotId) {
  const slot = slots.get(slotId);
  if (!slot) {
    throw new Error(`unknown slot ${slotId}`);
  }
  if (slot.connected) {
    return slot;
  }
  slot.ubit = new uBitBLE(slotId);
  slot.ubit.onConnect(() => {
    slot.connected = true;
    emitChange();
  });
  slot.ubit.onDisconnect(() => {
    slot.connected = false;
    if (slot.externalInput) {
      slot.externalInput.releaseAll();
    }
    emitChange();
  });
  await slot.ubit.searchDevice();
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
function disconnectSlot(slotId) {
  const slot = slots.get(slotId);
  if (!slot || !slot.connected) {
    return false;
  }
  if (slot.externalInput) {
    slot.externalInput.releaseAll();
  }
  slot.ubit.disconnect();
  return true;
}
function canAutoReconnect() {
  return typeof navigator !== "undefined" && navigator.bluetooth && typeof navigator.bluetooth.getDevices === "function";
}
async function autoReconnect(savedSlots) {
  if (!canAutoReconnect() || !Array.isArray(savedSlots) || savedSlots.length === 0) {
    return [];
  }
  let devices;
  try {
    devices = await navigator.bluetooth.getDevices();
  } catch (e) {
    return [];
  }
  const reconnected = [];
  for (const saved of savedSlots) {
    const match = devices.find((d) => d.id === saved.deviceId);
    if (!match) {
      continue;
    }
    const slot = createSlot(saved.name);
    slot.ubit = new uBitBLE(slot.id);
    slot.ubit.onConnect(() => {
      slot.connected = true;
      emitChange();
    });
    slot.ubit.onDisconnect(() => {
      slot.connected = false;
      if (slot.externalInput) {
        slot.externalInput.releaseAll();
      }
      emitChange();
    });
    slot.device = match;
    try {
      await slot.ubit.reattach(match);
      reconnected.push(slot);
    } catch (e) {
    }
  }
  return reconnected;
}
function adoptExistingConnection(ubit2) {
  if (!ubit2 || !ubit2.isConnected()) {
    return null;
  }
  const slot = createSlot();
  slot.ubit = ubit2;
  slot.device = ubit2.device;
  slot.connected = true;
  ubit2.onConnectCallback.length = 0;
  ubit2.onDisconnectCallback.length = 0;
  ubit2.onConnect(() => {
    slot.connected = true;
    emitChange();
  });
  ubit2.onDisconnect(() => {
    slot.connected = false;
    if (slot.externalInput) {
      slot.externalInput.releaseAll();
    }
    emitChange();
  });
  emitChange();
  return slot;
}
var slots, nextSlotNumber, listeners2;
var init_robot_manager = __esm({
  "src/js/robot-manager.js"() {
    init_uBit();
    init_profiles();
    slots = /* @__PURE__ */ new Map();
    nextSlotNumber = 1;
    listeners2 = [];
  }
});

// src/js/main.js
init_uBit();
init_notification();

// src/js/inbound.js
function cleanLine(raw) {
  if (typeof raw !== "string") {
    return "";
  }
  const oneLine = raw.replace(/[\r\n]+/g, " ").trim();
  return oneLine.length > 160 ? `${oneLine.slice(0, 157)}...` : oneLine;
}
function createLineDecoder({ onLine, maxBufferedBytes = 4096 } = {}) {
  let buf = new Uint8Array(0);
  const decoder = new TextDecoder("utf-8", { fatal: false });
  const flush = (bytes) => {
    const text = decoder.decode(bytes);
    for (const line of text.split("\n")) {
      const clean = cleanLine(line);
      if (clean && onLine) {
        onLine(clean);
      }
    }
  };
  return {
    push(bytes) {
      if (!bytes || !bytes.length) {
        return;
      }
      const next = new Uint8Array(buf.length + bytes.length);
      next.set(buf, 0);
      next.set(bytes, buf.length);
      let cut = -1;
      for (let i = next.length - 1; i >= 0; i--) {
        if (next[i] === 10) {
          cut = i;
          break;
        }
      }
      if (cut === -1) {
        if (next.length > maxBufferedBytes) {
          flush(next);
          buf = new Uint8Array(0);
          return;
        }
        buf = next;
        return;
      }
      flush(next.subarray(0, cut + 1));
      buf = next.subarray(cut + 1);
    },
    /** Deliver a trailing partial line (e.g. on disconnect). */
    flush() {
      if (buf.length) {
        flush(buf);
        buf = new Uint8Array(0);
      }
    },
    pending: () => buf.length
  };
}

// src/js/layouts.js
var LAYOUTS = {
  "1": [
    { kind: "square", id: "filler1", x: 40, y: 0, alignX: "left", alignY: "center" },
    { kind: "button", id: "C", alias: "\u25C0", x: 20, y: 0, alignX: "left", alignY: "center", shape: "square", keyboardButton: "ArrowLeft", altText: "\u25C0", altTextAlign: "right" },
    { kind: "button", id: "D", alias: "\u25B6", x: 60, y: 0, alignX: "left", alignY: "center", shape: "square", keyboardButton: "ArrowRight", altText: "\u25B6", altTextAlign: "left" },
    { kind: "button", id: "A", alias: "\u25B2", x: 40, y: -20, alignX: "left", alignY: "center", shape: "square", keyboardButton: "ArrowUp", altText: "\u25B2", altTextAlign: "bottom" },
    { kind: "button", id: "B", alias: "\u25BC", x: 40, y: 20, alignX: "left", alignY: "center", shape: "square", keyboardButton: "ArrowDown", altText: "\u25BC", altTextAlign: "top" },
    { kind: "button", id: "3", alias: "F", x: 20, y: 0, alignX: "right", alignY: "center", shape: "round", keyboardButton: "3", altText: "3", altTextAlign: "left" },
    { kind: "button", id: "4", alias: "C", x: 60, y: 0, alignX: "right", alignY: "center", shape: "round", keyboardButton: "4", altText: "4", altTextAlign: "right" },
    { kind: "button", id: "1", alias: "D", x: 40, y: -20, alignX: "right", alignY: "center", shape: "round", keyboardButton: "1", altText: "1", altTextAlign: "bottom" },
    { kind: "button", id: "2", alias: "E", x: 40, y: 20, alignX: "right", alignY: "center", shape: "round", keyboardButton: "2", altText: "2", altTextAlign: "top" }
  ],
  "2": [
    { kind: "square", id: "filler2", x: 40, y: 0, alignX: "right", alignY: "center" },
    { kind: "square", id: "filler1", x: 40, y: 0, alignX: "left", alignY: "center" },
    { kind: "button", id: "C", alias: "\u25C0", x: 20, y: 0, alignX: "left", alignY: "center", shape: "square", keyboardButton: "ArrowLeft", altText: "\u25C0", altTextAlign: "right" },
    { kind: "button", id: "D", alias: "\u25B6", x: 60, y: 0, alignX: "left", alignY: "center", shape: "square", keyboardButton: "ArrowRight", altText: "\u25B6", altTextAlign: "left" },
    { kind: "button", id: "A", alias: "\u25B2", x: 40, y: -20, alignX: "left", alignY: "center", shape: "square", keyboardButton: "ArrowUp", altText: "\u25B2", altTextAlign: "bottom" },
    { kind: "button", id: "B", alias: "\u25BC", x: 40, y: 20, alignX: "left", alignY: "center", shape: "square", keyboardButton: "ArrowDown", altText: "\u25BC", altTextAlign: "top" },
    { kind: "button", id: "3", alias: "F", x: 20, y: 0, alignX: "right", alignY: "center", shape: "square", keyboardButton: "3" },
    { kind: "button", id: "4", alias: "C", x: 60, y: 0, alignX: "right", alignY: "center", shape: "square", keyboardButton: "4" },
    { kind: "button", id: "1", alias: "D", x: 40, y: -20, alignX: "right", alignY: "center", shape: "square", keyboardButton: "1" },
    { kind: "button", id: "2", alias: "E", x: 40, y: 20, alignX: "right", alignY: "center", shape: "square", keyboardButton: "2" }
  ],
  "4": [
    { kind: "joystick", id: "stick", x: 40, y: 0, alignX: "left", alignY: "center" },
    { kind: "button", id: "3", alias: "F", x: 20, y: 0, alignX: "right", alignY: "center", shape: "round", keyboardButton: "3", altText: "3", altTextAlign: "left" },
    { kind: "button", id: "4", alias: "C", x: 60, y: 0, alignX: "right", alignY: "center", shape: "round", keyboardButton: "4", altText: "4", altTextAlign: "right" },
    { kind: "button", id: "1", alias: "D", x: 40, y: -20, alignX: "right", alignY: "center", shape: "round", keyboardButton: "1", altText: "1", altTextAlign: "bottom" },
    { kind: "button", id: "2", alias: "E", x: 40, y: 20, alignX: "right", alignY: "center", shape: "round", keyboardButton: "2", altText: "2", altTextAlign: "top" }
  ],
  "9": [
    { kind: "joystick", id: "left", x: 40, y: 0, alignX: "left", alignY: "center", lockX: true, bindUp: "ArrowUp", bindDown: "ArrowDown" },
    { kind: "joystick", id: "right", x: 40, y: 0, alignX: "right", alignY: "center", lockY: true, bindLeft: "ArrowLeft", bindRight: "ArrowRight" }
  ]
};
var LAYOUT_OPTIONS = [
  { value: "1", label: "DPad + Buttons" },
  { value: "2", label: "DPad + DPad" },
  { value: "4", label: "Joystick + Buttons (1/2/3/4)" },
  { value: "9", label: "Joystick + Joystick (Needs more advanced micro:bit code)" }
];
var LAYOUTS_PORTRAIT = {
  "1": [
    { kind: "button", id: "3", alias: "F", x: 0, y: -42, alignX: "center", alignY: "center", shape: "round", keyboardButton: "3", altText: "3", altTextAlign: "bottom" },
    { kind: "button", id: "1", alias: "D", x: -18, y: -32, alignX: "center", alignY: "center", shape: "round", keyboardButton: "1", altText: "1", altTextAlign: "bottom" },
    { kind: "button", id: "4", alias: "C", x: 18, y: -32, alignX: "center", alignY: "center", shape: "round", keyboardButton: "4", altText: "4", altTextAlign: "bottom" },
    { kind: "button", id: "2", alias: "E", x: 0, y: -22, alignX: "center", alignY: "center", shape: "round", keyboardButton: "2", altText: "2", altTextAlign: "bottom" },
    { kind: "button", id: "A", alias: "\u25B2", x: 0, y: 8, alignX: "center", alignY: "center", shape: "square", keyboardButton: "ArrowUp", altText: "\u25B2", altTextAlign: "bottom" },
    { kind: "button", id: "B", alias: "\u25BC", x: 0, y: 34, alignX: "center", alignY: "center", shape: "square", keyboardButton: "ArrowDown", altText: "\u25BC", altTextAlign: "top" },
    { kind: "button", id: "C", alias: "\u25C0", x: -24, y: 21, alignX: "center", alignY: "center", shape: "square", keyboardButton: "ArrowLeft", altText: "\u25C0", altTextAlign: "right" },
    { kind: "button", id: "D", alias: "\u25B6", x: 24, y: 21, alignX: "center", alignY: "center", shape: "square", keyboardButton: "ArrowRight", altText: "\u25B6", altTextAlign: "left" }
  ],
  "2": [
    { kind: "button", id: "3", alias: "F", x: 0, y: -42, alignX: "center", alignY: "center", shape: "square", keyboardButton: "3" },
    { kind: "button", id: "1", alias: "D", x: -18, y: -32, alignX: "center", alignY: "center", shape: "square", keyboardButton: "1" },
    { kind: "button", id: "4", alias: "C", x: 18, y: -32, alignX: "center", alignY: "center", shape: "square", keyboardButton: "4" },
    { kind: "button", id: "2", alias: "E", x: 0, y: -22, alignX: "center", alignY: "center", shape: "square", keyboardButton: "2" },
    { kind: "button", id: "A", alias: "\u25B2", x: 0, y: 8, alignX: "center", alignY: "center", shape: "square", keyboardButton: "ArrowUp", altText: "\u25B2", altTextAlign: "bottom" },
    { kind: "button", id: "B", alias: "\u25BC", x: 0, y: 34, alignX: "center", alignY: "center", shape: "square", keyboardButton: "ArrowDown", altText: "\u25BC", altTextAlign: "top" },
    { kind: "button", id: "C", alias: "\u25C0", x: -24, y: 21, alignX: "center", alignY: "center", shape: "square", keyboardButton: "ArrowLeft", altText: "\u25C0", altTextAlign: "right" },
    { kind: "button", id: "D", alias: "\u25B6", x: 24, y: 21, alignX: "center", alignY: "center", shape: "square", keyboardButton: "ArrowRight", altText: "\u25B6", altTextAlign: "left" }
  ],
  "4": [
    { kind: "joystick", id: "stick", x: -28, y: 24, alignX: "center", alignY: "center" },
    { kind: "button", id: "1", alias: "D", x: 20, y: -32, alignX: "center", alignY: "center", shape: "round", keyboardButton: "1", altText: "1", altTextAlign: "bottom" },
    { kind: "button", id: "2", alias: "E", x: 20, y: 0, alignX: "center", alignY: "center", shape: "round", keyboardButton: "2", altText: "2", altTextAlign: "top" },
    { kind: "button", id: "3", alias: "F", x: 2, y: -16, alignX: "center", alignY: "center", shape: "round", keyboardButton: "3", altText: "3", altTextAlign: "left" },
    { kind: "button", id: "4", alias: "C", x: 20, y: -16, alignX: "center", alignY: "center", shape: "round", keyboardButton: "4", altText: "4", altTextAlign: "right" }
  ]
};

// src/js/layouteditor.js
var KEY = "layoutCustom";
function loadCustom() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        return parsed;
      }
    }
  } catch (e) {
  }
  return {};
}
function save(custom) {
  try {
    localStorage.setItem(KEY, JSON.stringify(custom));
  } catch (e) {
  }
}
function applyCustom(layoutId, rows, custom) {
  const over = custom[layoutId];
  if (!over) {
    return rows;
  }
  const out = [];
  for (const row of rows) {
    const o = over[row.id];
    if (o && (o.removed || typeof o.scale === "number" && o.scale < 0.05)) {
      continue;
    }
    if (!o) {
      out.push(row);
      continue;
    }
    out.push(Object.assign({}, row, {
      x: typeof o.x === "number" ? o.x : row.x,
      y: typeof o.y === "number" ? o.y : row.y,
      scale: typeof o.scale === "number" && o.scale >= 0.05 ? o.scale : row.scale
    }));
  }
  for (const [key, o] of Object.entries(over)) {
    if (!key.startsWith("add:") || !o || !o.add) {
      continue;
    }
    const parts = key.split(":");
    const control = o.control || parts[2];
    out.push({
      kind: o.add,
      id: control,
      x: typeof o.x === "number" ? o.x : 0,
      y: typeof o.y === "number" ? o.y : 0,
      alignX: "center",
      alignY: "center",
      scale: typeof o.scale === "number" && o.scale >= 0.05 ? o.scale : 1,
      shape: o.add === "joystick" ? void 0 : "round",
      keyboardButton: o.add === "joystick" ? void 0 : control
    });
  }
  return out;
}
function setElementOverride(layoutId, elementId, patch) {
  const custom = loadCustom();
  custom[layoutId] = custom[layoutId] || {};
  custom[layoutId][elementId] = Object.assign({}, custom[layoutId][elementId] || {}, patch);
  save(custom);
}
function clearLayout(layoutId) {
  const custom = loadCustom();
  delete custom[layoutId];
  save(custom);
}
function virtualBounds(width, height, margin = 12) {
  if (!width || !height || width <= 0 || height <= 0) {
    return { min: -60, max: 60 };
  }
  const half = width / height * 50 + margin;
  return { min: -half, max: half };
}
function clampVirtual(v, bounds = { min: -60, max: 60 }) {
  return Math.max(bounds.min, Math.min(bounds.max, v));
}

// src/js/gamepad.js
var CanvasStage = class {
  canvas;
  #dpi = window.devicePixelRatio;
  #width;
  #height;
  #ctx;
  #elements = [];
  touches = {};
  showTouches = false;
  constructor(id, node) {
    this.canvas = document.createElement("canvas");
    this.canvas.setAttribute("id", id);
    node.appendChild(this.canvas);
    this.onOrientationChange = null;
    this._lastPortrait = this.isPortrait();
    addEventListener("resize", () => {
      this.resize();
      const p = this.isPortrait();
      if (p !== this._lastPortrait) {
        this._lastPortrait = p;
        if (this.onOrientationChange) {
          this.onOrientationChange(p);
        }
      }
    });
    this.resize();
    console.debug("Created canvas", this.canvas);
    this._activeCount = 0;
    this.onKnobProbe = null;
    this._rafId = null;
    const frame = () => {
      this._rafId = requestAnimationFrame(frame);
      try {
        if (document.hidden) {
          return;
        }
        if (document.querySelector(".settings-dialog.shown")) {
          return;
        }
        this.drawElements();
      } catch (e) {
        console.error("repaint loop error:", e);
      }
    };
    this._frame = frame;
    this._rafId = requestAnimationFrame(frame);
  }
  /* Kept for callers (external input, modal close): with a continuous
   * loop there is nothing to schedule - drawing is already running. */
  scheduleFrame() {
  }
  scheduleIdle() {
  }
  /* State changed (press/release/knob): with the continuous loop there is
   * nothing to kick - the next frame is already scheduled and will paint
   * it. Kept as a no-op so external-input and the modal handlers don't
   * need to know the loop is unconditional. */
  notifyActivity(delta) {
    this._activeCount = Math.max(0, this._activeCount + delta);
  }
  /* Orientation probe (W6): shared by layout selection. */
  isPortrait() {
    try {
      return matchMedia("(orientation: portrait)").matches;
    } catch (e) {
      return innerHeight > innerWidth;
    }
  }
  /* Resizes the canvas to the correct size for the current screen */
  resize() {
    this.#ctx = this.canvas.getContext("2d");
    this.#height = +getComputedStyle(this.canvas).getPropertyValue("height").slice(0, -2);
    this.#width = +getComputedStyle(this.canvas).getPropertyValue("width").slice(0, -2);
    this.canvas.setAttribute("height", this.#height * this.#dpi);
    this.canvas.setAttribute("width", this.#width * this.#dpi);
  }
  /* Read a themed colour for canvas drawing (W1/W3): falls back sensibly
   * when the token is missing. */
  themeColor(name, fallback) {
    try {
      const v = getComputedStyle(this.canvas.parentElement || document.documentElement).getPropertyValue(name).trim();
      return v || fallback;
    } catch (e) {
      return fallback;
    }
  }
  /* Translate a screen x coordinate to a canvas x coordinate */
  screenToCanvasX(x) {
    return x * this.#dpi;
  }
  /* Translate a screen y coordinate to a canvas y coordinate */
  screenToCanvasY(y) {
    return y * this.#dpi;
  }
  /* Get target at position, i.e. the element that intersects said position */
  getTarget(x, y) {
    x *= this.#dpi;
    y *= this.#dpi;
    for (let i = 0; i < this.#elements.length; i++) {
      if (this.#elements[i] instanceof TouchElement && this.#elements[i].collides(this.#ctx, x, y)) {
        return this.#elements[i];
      }
    }
  }
  /* Redraws all elements of the stage on the screen.
   * Per-element try/catch: one broken element must never blank the whole
   * gamepad or kill the repaint chain (the v2.0.5 lesson). */
  drawElements() {
    this.#ctx.clearRect(0, 0, this.#width * this.#dpi, this.#height * this.#dpi);
    for (let i = 0; i < this.#elements.length; i++) {
      try {
        this.#elements[i].draw(this.#ctx);
      } catch (e) {
        console.error("control draw failed:", this.#elements[i].id, e);
      }
    }
    if (this.showTouches) {
      try {
        this.drawTouches();
      } catch (e) {
        console.error("touch debug draw failed:", e);
      }
    }
  }
  /* Draws all touches on the screen, used to debug.
   * Colour index by position, not touch id (FIX.md #15): ids can be any
   * number, colours[6] is undefined and paints black blobs. */
  drawTouches(e) {
    const colors = ["200, 0, 0", "0, 200, 0", "0, 0, 200", "200, 200, 0", "200, 200, 200"];
    const ids = Object.keys(this.touches);
    for (let i = 0; i < ids.length; i++) {
      const touch = this.touches[ids[i]];
      const color = colors[i % colors.length];
      this.#ctx.beginPath();
      this.#ctx.arc(touch.x * this.#dpi, touch.y * this.#dpi, 20 * this.#dpi, 0, 2 * Math.PI, true);
      this.#ctx.fillStyle = `rgba(${color}, 0.2)`;
      this.#ctx.fill();
      this.#ctx.lineWidth = 2;
      this.#ctx.strokeStyle = `rgba(${color}, 0.8)`;
      this.#ctx.stroke();
    }
  }
  /* Add a element to the stage */
  addElement(element) {
    this.#elements.push(element);
    element.init();
  }
  /* Remove a element from the stage by id */
  removeElementById(id) {
    for (let i = 0; i < this.#elements.length; i++) {
      if (id === this.#elements[i].id) {
        this.#elements.splice(i, 1);
        return;
      }
    }
  }
  /* Wipe all elements from the stage */
  removeAllElements() {
    this.#elements.splice(0, this.#elements.length);
  }
};
var _paletteCache = null;
function invalidatePalette() {
  _paletteCache = null;
}
function canvasPalette(ctx) {
  if (_paletteCache) {
    return _paletteCache;
  }
  const host = ctx.canvas && ctx.canvas.parentElement || document.documentElement;
  const cs = getComputedStyle(host);
  const v = (name, fb) => cs.getPropertyValue(name).trim() || fb;
  _paletteCache = {
    idle: v("--idle-fill", "rgba(255,255,255,0.07)"),
    active: v("--press-fill", "rgba(255,255,255,0.14)"),
    idleStroke: v("--hairline", "rgba(255,255,255,0.08)"),
    label: v("--fg-z2", "#e6e9ee"),
    alt: v("--fg-base", "#9aa1ad")
  };
  return _paletteCache;
}
var Element = class {
  gamepad;
  id;
  alias;
  x;
  y;
  alignX;
  alignY;
  path;
  isInside;
  isActive;
  type = "Element";
  /* Layout editor scale factor (W9): 1 = default size. */
  scale = 1;
  constructor(opts, gamepad2) {
    let _opts = Object.assign({
      id: null,
      alias: null,
      x: 0,
      y: 0,
      alignX: null,
      alignY: null
    }, opts);
    this.id = _opts.id;
    this.alias = _opts.alias;
    this.x = _opts.x;
    this.y = _opts.y;
    this.alignX = _opts.alignX;
    this.alignY = _opts.alignY;
    this.gamepad = gamepad2;
    if (typeof _opts.scale === "number") {
      this.scale = _opts.scale;
    }
  }
  /* Used for initializing the element onto the stage */
  init() {
  }
  /* Get the x-axis scaling factor */
  getScaleX(ctx) {
    return ctx.canvas.width / 100;
  }
  /* Get the y-axis scaling factor */
  getScaleY(ctx) {
    return ctx.canvas.height / 100;
  }
  /*
   * The control scale. Buttons are sized and horizontally placed from ONE
   * factor, so it has to be the smaller of the two axes: using height alone
   * (the original behaviour) made every control 20% of the canvas HEIGHT and
   * pushed the left/right clusters past the edges on a tall phone - 170px
   * circles on a 390px-wide screen, three of them across.
   *
   * min() keeps the layout intact on any aspect ratio: landscape is still
   * driven by height, portrait is now constrained by width.
   */
  getScale(ctx) {
    return Math.min(this.getScaleX(ctx), this.getScaleY(ctx));
  }
  /* Get the canvas x position of this element, adjusted from the virtual canvas coordinates */
  getX(ctx) {
    let x = this.x * this.getScale(ctx);
    if (this.alignX === "center") {
      x = ctx.canvas.width / 2 + x;
    }
    if (this.alignX === "right") {
      x = ctx.canvas.width - x;
    }
    return x;
  }
  /* Get the canvas y position of this element, adjusted from the virtual canvas coordinates */
  getY(ctx) {
    let y = this.y * this.getScale(ctx);
    if (this.alignY === "center") {
      y = ctx.canvas.height / 2 + y;
    }
    if (this.alignY === "bottom") {
      y = ctx.canvas.height - y;
    }
    return y;
  }
  /* Used to draw the element onto a canvas context */
  draw(ctx) {
  }
  /* Used to check wether the coordinates is inside this element */
  collides(ctx, x, y) {
    this.isInside = ctx.isPointInPath(this.path, x, y);
    return this.isInside;
  }
};
var Square = class extends Element {
  draw(ctx) {
    this.path = new Path2D();
    const p = canvasPalette(ctx);
    let w = this.getScale(ctx) * 20 * this.scale;
    this.path.rect(this.getX(ctx) - w / 2, this.getY(ctx) - w / 2, w, w);
    ctx.fillStyle = p.idle;
    ctx.fill(this.path);
  }
};
var TouchElement = class extends Element {
  type = "TouchElement";
  touchCount = 0;
  setActive(e, doCallbacks = true) {
    if (["end", "cancel"].includes(e.type)) {
      this.touchCount--;
    }
    let eState = e.type == "start";
    if (eState !== this.isActive && this.touchCount == 0) {
      this.isActive = eState;
      if (this.gamepad && this.gamepad.notifyActivity) {
        this.gamepad.notifyActivity(eState ? 1 : -1);
      }
      if (doCallbacks) {
        this.gamepad.handleTouchEventCallbacks(this.createTouchEventObject(
          this.isActive ? "touchstart" : "touchend"
        ));
      }
    }
    if (e.type == "start") {
      this.touchCount++;
    }
  }
  createTouchEventObject(action) {
    return {
      id: this.id,
      action,
      type: this.type
    };
  }
};
var GamepadButton = class extends TouchElement {
  shape;
  altText;
  altTextAlign;
  type = "GamepadButton";
  constructor(opts) {
    let _opts = Object.assign({
      keyboardButton: null,
      altText: null,
      altTextAlign: "left",
      shape: "round"
    }, opts);
    super(opts);
    this.keyboardButton = _opts.keyboardButton;
    this.shape = _opts.shape;
    this.altText = _opts.altText;
    this.altTextAlign = _opts.altTextAlign;
  }
  init() {
    if (this.keyboardButton !== null) {
      this.gamepad.registerKeybinding(this.keyboardButton, this);
    }
  }
  draw(ctx) {
    this.path = new Path2D();
    const p = canvasPalette(ctx);
    const press = this.isActive ? 1 : 0;
    const r = this.getScale(ctx) * 10 * this.scale * (1 - 0.07 * press);
    if (this.shape === "round") {
      this.path.arc(this.getX(ctx), this.getY(ctx), r, 0, 4 * Math.PI, true);
    } else if (this.shape === "square") {
      let w = r * 2;
      this.path.rect(this.getX(ctx) - w / 2, this.getY(ctx) - w / 2, w, w);
    }
    if (this.isActive) {
      ctx.fillStyle = p.active;
    } else {
      ctx.fillStyle = p.idle;
    }
    ctx.fill(this.path);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = press ? p.active : p.idleStroke;
    ctx.stroke(this.path);
    const alias = this.alias || this.id;
    const faceSize = Math.max(14, Math.floor(r * 0.9));
    const useAlias = this.alias && this.gamepad.showAliases !== false;
    const showLetter = useAlias && this.gamepad.showProtocolLetter;
    ctx.font = `500 ${faceSize}px 'Kufam', monospace`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.fillStyle = p.label;
    ctx.fillText(useAlias ? alias : this.id, this.getX(ctx), this.getY(ctx) - (showLetter ? r * 0.16 : 0));
    if (showLetter) {
      ctx.font = `400 ${Math.max(9, Math.floor(r * 0.42))}px 'Kufam', monospace`;
      ctx.fillStyle = p.alt;
      ctx.fillText(this.id, this.getX(ctx), this.getY(ctx) + r * 0.42);
    }
    if (this.altText !== null && this.gamepad.showAltText && !showLetter) {
      ctx.beginPath();
      ctx.font = `400 ${Math.max(12, Math.floor(r * 0.45))}px 'Kufam', monospace`;
      ctx.textBaseline = "middle";
      ctx.textAlign = "center";
      ctx.fillStyle = p.alt;
      let ax = this.getX(ctx);
      let ay = this.getY(ctx);
      switch (this.altTextAlign) {
        case "left":
          ax -= this.getScaleY(ctx) * 13;
          break;
        case "right":
          ax += this.getScaleY(ctx) * 13;
          break;
        case "top":
          ay -= this.getScaleY(ctx) * 13;
          break;
        case "bottom":
          ay += this.getScaleY(ctx) * 13;
          break;
      }
      ctx.fillText(this.altText, ax, ay);
    }
  }
};
var GamepadJoystick = class extends TouchElement {
  type = "GamepadJoystick";
  mouseX = 0;
  mouseY = 0;
  cR = 0;
  cX = 0;
  cY = 0;
  #lockX;
  #lockY;
  #pressedKeys = {};
  constructor(opts) {
    let _opts = Object.assign({
      lockX: false,
      lockY: false,
      autoCenter: true,
      bindUp: null,
      bindLeft: null,
      bindRight: null,
      bindDown: null
    }, opts);
    super(opts);
    this.#lockX = _opts.lockX;
    this.#lockY = _opts.lockY;
    this.bindUp = _opts.bindUp;
    this.bindLeft = _opts.bindLeft;
    this.bindRight = _opts.bindRight;
    this.bindDown = _opts.bindDown;
  }
  init() {
    if (this.bindUp !== null) {
      this.gamepad.registerKeybinding(this.bindUp, this);
    }
    if (this.bindLeft !== null) {
      this.gamepad.registerKeybinding(this.bindLeft, this);
    }
    if (this.bindRight !== null) {
      this.gamepad.registerKeybinding(this.bindRight, this);
    }
    if (this.bindDown !== null) {
      this.gamepad.registerKeybinding(this.bindDown, this);
    }
  }
  isKeyPressed(key) {
    return key !== null && this.#pressedKeys.hasOwnProperty(key) && this.#pressedKeys[key] > 0;
  }
  createTouchEventObject(action) {
    return {
      id: this.id,
      action,
      type: this.type,
      x: Math.round(this.mouseX / this.cR * 100),
      y: Math.round(this.mouseY / this.cR * 100)
    };
  }
  setActive(e) {
    super.setActive(e, false);
    if (e.hasOwnProperty("key")) {
      if (!this.#pressedKeys.hasOwnProperty(e.key)) {
        this.#pressedKeys[e.key] = 0;
      }
      if (["start"].includes(e.type)) {
        this.#pressedKeys[e.key]++;
      }
      if (["end", "cancel"].includes(e.type)) {
        this.#pressedKeys[e.key]--;
      }
    }
    let max = this.cR;
    if (!this.#lockX) {
      if (e.hasOwnProperty("x")) {
        this.mouseX = this.cX - this.gamepad.stage.screenToCanvasX(e.x);
        this.mouseX = Math.min(Math.abs(this.mouseX), max) * Math.sign(this.mouseX);
        this.mouseX *= -1;
      }
      if (this.isKeyPressed(this.bindLeft)) {
        this.mouseX = -max;
      }
      if (this.isKeyPressed(this.bindRight)) {
        this.mouseX = max;
      }
      if (this.isKeyPressed(this.bindLeft) && this.isKeyPressed(this.bindRight)) {
        this.mouseX = 0;
      }
      if (!this.isActive) {
        this.mouseX = 0;
      }
    }
    if (!this.#lockY) {
      if (e.hasOwnProperty("y")) {
        this.mouseY = this.cY - this.gamepad.stage.screenToCanvasY(e.y);
        this.mouseY = Math.min(Math.abs(this.mouseY), max) * Math.sign(this.mouseY);
      }
      if (this.isKeyPressed(this.bindUp)) {
        this.mouseY = max;
      }
      if (this.isKeyPressed(this.bindDown)) {
        this.mouseY = -max;
      }
      if (this.isKeyPressed(this.bindUp) && this.isKeyPressed(this.bindDown)) {
        this.mouseY = 0;
      }
      if (!this.isActive) {
        this.mouseY = 0;
      }
    }
    let action = "touchmove";
    if (this.isActive && this.touchCount == 1 && e.type === "start") {
      action = "touchstart";
    }
    if (!this.isActive) {
      action = "touchend";
    }
    this.gamepad.handleTouchEventCallbacks(this.createTouchEventObject(action));
  }
  draw(ctx) {
    this.cX = this.getX(ctx);
    this.cY = this.getY(ctx);
    this.cR = this.getScale(ctx) * 25 * this.scale * (this.isActive ? 0.95 : 1);
    const p = canvasPalette(ctx);
    this.path = new Path2D();
    this.path.arc(this.cX, this.cY, this.cR, 0, 4 * Math.PI, true);
    if (this.isActive) {
      ctx.fillStyle = p.active;
    } else {
      ctx.fillStyle = p.idle;
    }
    ctx.fill(this.path);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = p.idleStroke;
    ctx.stroke(this.path);
    ctx.beginPath();
    ctx.arc(this.cX + this.mouseX, this.cY - this.mouseY, this.getScale(ctx) * 15 * this.scale, 0, 4 * Math.PI, true);
    ctx.fillStyle = p.label;
    ctx.globalAlpha = 0.25;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
};
function joystickKnobOffset(nx, ny, radius) {
  return { x: nx * radius || 0, y: -(ny * radius) || 0 };
}
var Gamepad = class {
  stage;
  #width;
  #height;
  /* Layout editor flag (W9): while true, touch handlers stop driving
   * controls and the editor's own pointer handlers take over (edge E2). */
  editMode = false;
  #touches = {};
  #keybindings = {};
  #keystates = {};
  #touchEventCallbacks = [];
  /* Mirrors of stage elements for external-input visual feedback
   * (setElementActive/setJoystickAxes). CanvasStage's #elements is
   * private, so we keep our own registration here. Declared before the
   * ctor body runs: CanvasStage's repaint loop can tick immediately. */
  registeredElements = [];
  showDebug = false;
  showAltText = true;
  /* The micro:bit protocol letter stays visible under the alias by default
   * (PLAN Q6): the screen means something without breaking the MakeCode map. */
  showProtocolLetter = true;
  /* Alias mode is the default; Raw hides the whole alias layer. */
  showAliases = true;
  enableVibration = true;
  /* Multi-robot (PLAN §4.4): interactive=false makes this a display-only
   * gamepad - no touch/mouse/keyboard listeners, so a player canvas shows
   * that slot's controller input without reacting to THIS device's touch.
   * All other APIs (draw/setElementActive/setJoystickAxes/refreshLayout)
   * work unchanged. */
  interactive = true;
  constructor(node, { interactive = true, stageId = "GamePad" } = {}) {
    this.interactive = interactive;
    const target = node || document.querySelector(".gamepad-wrapper");
    this.stage = new CanvasStage(stageId, target);
    if (!interactive) {
      this.stage.canvas.classList.add("in-grid");
    }
    this.stage.onKnobProbe = () => this._knobsMoving();
    if (interactive) {
      this.addEventListeners();
    }
  }
  /* Any joystick whose knob is not centred? */
  /* Anything animating? Only joystick knobs mid-move (presses are now
   * instant - no ease to wait out). */
  _knobsMoving() {
    for (const el2 of this.registeredElements) {
      if (el2 instanceof GamepadJoystick && (el2.mouseX !== 0 || el2.mouseY !== 0)) {
        return true;
      }
    }
    return false;
  }
  addEventListeners() {
    let ev = ["keydown", "keyup"];
    for (var e in ev) {
      document.addEventListener(ev[e], (e2) => this.handleKeyEvent(e2), false);
    }
    ev = ["touchstart", "touchend", "touchcancel", "touchmove"];
    for (var e in ev) {
      this.stage.canvas.addEventListener(ev[e], (e2) => this.handleTouchEvent(e2), { passive: false });
    }
    ev = ["mousedown", "mouseup", "mousemove"];
    for (var e in ev) {
      this.stage.canvas.addEventListener(ev[e], (e2) => this.handleMouseEvent(e2), false);
    }
  }
  /* Used by stage elements to register themselves with some keybinding */
  registerKeybinding(binding, element) {
    this.#keybindings[binding] = element;
  }
  /* Event handler for keyboard events */
  handleKeyEvent(e) {
    const typedict = { "keydown": "start", "keyup": "end" };
    if (!this.#keystates.hasOwnProperty(e.keyCode)) {
      this.#keystates[e.keyCode] = { pressed: false };
    }
    if (this.#keybindings.hasOwnProperty(e.key)) {
      let id = `Key ${e.key}`;
      let target = this.#keybindings[e.key];
      let gtEvent = {
        touchId: id,
        key: e.key,
        type: typedict[e.type]
      };
      switch (e.type) {
        case "keydown":
          if (this.#keystates[e.keyCode].pressed) {
            return;
          }
          this.#keystates[e.keyCode].pressed = true;
          this.#touches[id] = {};
          this.#touches[id].target = target;
          if (this.#touches[id].hasOwnProperty("target") && this.#touches[id].target != null) {
            this.#touches[id].target.setActive(gtEvent);
          }
          break;
        case "keyup":
          if (!this.#keystates[e.keyCode].pressed) {
            return;
          }
          this.#keystates[e.keyCode].pressed = false;
          if (this.#touches[id].hasOwnProperty("target") && this.#touches[id].target != null) {
            this.#touches[id].target.setActive(gtEvent);
          }
          delete this.#touches[id];
          break;
      }
    }
    this.stage.touches = this.#touches;
    this.debugTouches();
  }
  /* Event handler for mouse events, will just translate the event to a more common form
   * before further processing. */
  handleMouseEvent(e) {
    if (this.editMode) {
      return;
    }
    const typedict = { "mousedown": "start", "mouseup": "end", "mousemove": "move" };
    this.processGamepadTouchEvent({
      x: e.clientX,
      y: e.clientY,
      touchId: "mouse",
      type: typedict[e.type]
    });
  }
  /* Event handler for touch events, will just translate the event to a more common form
   * before further processing. */
  handleTouchEvent(e) {
    if (this.editMode) {
      return;
    }
    e.preventDefault();
    const typedict = { "touchstart": "start", "touchend": "end", "touchcancel": "end", "touchmove": "move" };
    for (let i = 0; i < e.changedTouches.length; i++) {
      let touch = e.changedTouches[i];
      this.processGamepadTouchEvent({
        x: touch.clientX,
        y: touch.clientY,
        touchId: touch.identifier,
        type: typedict[e.type]
      });
    }
  }
  /* Event handler for processing standarized touch/mouse events. */
  processGamepadTouchEvent(gtEvent) {
    let target = this.stage.getTarget(gtEvent.x, gtEvent.y);
    switch (gtEvent.type) {
      case "start":
        this.#touches[gtEvent.touchId] = {};
        this.#touches[gtEvent.touchId].target = target;
      case "move":
        if (this.#touches.hasOwnProperty(gtEvent.touchId)) {
          this.#touches[gtEvent.touchId].x = gtEvent.x;
          this.#touches[gtEvent.touchId].y = gtEvent.y;
          if (this.#touches[gtEvent.touchId].hasOwnProperty("target") && this.#touches[gtEvent.touchId].target != null) {
            this.#touches[gtEvent.touchId].target.setActive(gtEvent);
          }
        }
        break;
      case "end":
      case "cancel": {
        const tracked = this.#touches[gtEvent.touchId];
        if (!tracked) {
          break;
        }
        if (tracked.target != null) {
          tracked.target.setActive(gtEvent);
        }
        delete this.#touches[gtEvent.touchId];
        break;
      }
      default:
        console.log("Unknown touch event", gtEvent.type);
    }
    this.stage.touches = this.#touches;
    this.debugTouches();
  }
  /* Update the debug text with all current touches */
  debugTouches() {
    let s = "";
    if (this.showDebug) {
      for (const [i, t] of Object.entries(this.#touches)) {
        s += `[${i}] `;
        if (t.hasOwnProperty("x")) {
          s += `x: ${Math.round(t.x, 2)}, y: ${Math.round(t.y)},`;
        }
        s += `target: ${t.target ? t.target.id : null}
`;
      }
    }
    document.querySelector(".gamepad-touches").innerHTML = s;
  }
  /* Used by elements to process callbacks on actions to outside the gamepad */
  handleTouchEventCallbacks(e) {
    if (this.enableVibration && ["touchstart", "touchend"].includes(e.action)) {
      try {
        window.navigator.vibrate(5);
      } catch (e2) {
        console.error(e2);
      }
    }
    for (let i = 0; i < this.#touchEventCallbacks.length; i++) {
      this.#touchEventCallbacks[i](e);
    }
  }
  /* Register a method as a callback for gamepad touch events */
  onTouchEvent(callback) {
    this.#touchEventCallbacks.push(callback);
  }
  /* Add a list of elements to the gamepad stage */
  addElements(elements) {
    for (let i = 0; i < elements.length; i++) {
      elements[i].gamepad = this;
      this.stage.addElement(elements[i]);
      this.registeredElements.push(elements[i]);
    }
  }
  /* Remove a list of elements from the gamepad stage by id */
  removeElementsById(elementIds) {
    for (let i = 0; i < elementIds.length; i++) {
      this.stage.removeElementById(elementIds[i]);
      const at = this.registeredElements.findIndex((e) => e.id === elementIds[i]);
      if (at >= 0) {
        this.registeredElements.splice(at, 1);
      }
    }
  }
  /* Remove all elements from the gamepad stage */
  removeAllElements() {
    this.stage.removeAllElements();
    this.registeredElements.splice(0, this.registeredElements.length);
  }
  /* Initialize gamepad with a predefined layout.
   * Orientation-aware (W6): portrait variants for layouts 1/2/4; layout 9
   * keeps its landscape arrangement. User overrides from the layout editor
   * (W9) are stored per orientation (FIX.md #5) so dragged landscape
   * positions never leak into portrait. */
  setGamepadLayout(variant) {
    console.debug(`Setting the gamepad layout to ${variant}, deleting all current elements.`);
    this.currentLayoutId = variant;
    this.removeAllElements();
    const portrait = this.stage.isPortrait();
    this.currentOrientationKey = variant + (portrait ? ":p" : "");
    const source = portrait && LAYOUTS_PORTRAIT[variant] ? LAYOUTS_PORTRAIT[variant] : LAYOUTS[variant] || [];
    const rows = applyCustom(this.currentOrientationKey, source, loadCustom());
    for (const row of rows) {
      let element;
      if (row.kind === "square") {
        element = new Square(row);
      } else if (row.kind === "joystick") {
        element = new GamepadJoystick(row);
      } else {
        element = new GamepadButton(row);
      }
      if (typeof row.scale === "number") {
        element.scale = row.scale;
      }
      this.addElements([element]);
    }
  }
  /* Re-apply the current layout (orientation flip, editor change). */
  refreshLayout() {
    if (this.currentLayoutId) {
      this.setGamepadLayout(this.currentLayoutId);
    }
  }
  /* --------------------------------------------------------------------
   * External input support (PLAN 4.6 / 2.11).
   * These let controller.js light up on-screen controls and move the
   * on-screen joystick knob without synthesising DOM touch events.
   * -------------------------------------------------------------------- */
  /* Find a registered stage element by id. */
  #findElement(id) {
    const stage = this.stage;
    for (const element of this.registeredElements) {
      if (element.id === id) {
        return element;
      }
    }
    return null;
  }
  /* Set the pressed/active visual state of an on-screen control by id.
   * NOTE: this is a Gamepad method; notifyActivity/scheduleFrame live on
   * CanvasStage (this.stage). Calling them unqualified threw a TypeError
   * on every controller press, and poll()'s rAF chain died with it -
   * that was the "controller pairs but no input" bug. */
  setElementActive(id, isActive) {
    const element = this.#findElement(id);
    if (!element) {
      return;
    }
    if (element.isActive !== isActive) {
      element.isActive = isActive;
      if (this.stage && this.stage.notifyActivity) {
        this.stage.notifyActivity(isActive ? 1 : -1);
      }
    }
  }
  /* Move an on-screen joystick knob by normalized axes (-1..1).
   * No-ops until the element has been drawn once (cR === 0, edge 6.20).
   * Gamepad axes use maths orientation (y = -1 is UP); the on-screen knob
   * uses screen orientation (positive = UP, drawn at cY - mouseY), hence
   * the y inversion. See joystickKnobOffset() and its unit test. */
  setJoystickAxes(id, nx, ny) {
    const element = this.#findElement(id);
    if (!element || !(element instanceof GamepadJoystick)) {
      return;
    }
    if (!element.cR) {
      return;
    }
    const offset = joystickKnobOffset(nx, ny, element.cR);
    element.mouseX = Math.max(-element.cR, Math.min(element.cR, offset.x));
    element.mouseY = Math.max(-element.cR, Math.min(element.cR, offset.y));
    if (this.stage && this.stage.scheduleFrame) {
      this.stage.scheduleFrame();
    }
  }
  /* Reset any externally-forced visual state (layout switches, etc.). */
  clearExternalState() {
    for (const element of this.registeredElements) {
      element.isActive = false;
      if (element instanceof GamepadJoystick) {
        element.mouseX = 0;
        element.mouseY = 0;
      }
    }
  }
};

// src/js/main.js
init_bindings();

// src/js/pad-normalise.js
function detectPadProfile(pad) {
  var _a3, _b, _c, _d;
  if (!pad) {
    return { profile: "none", mapping: "" };
  }
  const mapping = pad.mapping || "";
  if (mapping === "standard") {
    return { profile: "standard", mapping };
  }
  const axes = pad.axes || [];
  const buttons = pad.buttons || [];
  if (axes.length >= 10) {
    const hat = axes[9];
    if (Number.isFinite(hat) && Math.abs(hat - Math.round(hat)) < 0.01) {
      return { profile: "android-hat", mapping };
    }
  }
  const b67empty = !((_a3 = buttons[6]) == null ? void 0 : _a3.pressed) && !(((_b = buttons[6]) == null ? void 0 : _b.value) > 0) && !((_c = buttons[7]) == null ? void 0 : _c.pressed) && !(((_d = buttons[7]) == null ? void 0 : _d.value) > 0);
  if (axes.length >= 4 && b67empty && Number.isFinite(axes[2]) && Number.isFinite(axes[3])) {
    return { profile: "android-triggers", mapping };
  }
  const id = String(pad.id || "");
  if (/DualShock|DualSense|Sony Interactive Entertainment|PlayStation/i.test(id) || /Vendor:?\s*054c/i.test(id)) {
    return { profile: "ps-raw", mapping };
  }
  if (/Nintendo|Switch|Pro Controller|Joy-Con/i.test(id)) {
    return { profile: "nintendo-raw", mapping };
  }
  return { profile: "unknown-raw", mapping };
}
function hatToDirections(hat) {
  const h = Math.round(hat);
  return {
    up: h === 1 || h === 2 || h === 8,
    down: h === 3 ? false : h === 5 || h === 4 || h === 6,
    left: h === 6 || h === 7 || h === 8,
    right: h === 2 || h === 3 || h === 4
  };
}
var PS_RAW_TO_STANDARD = { 0: 2, 1: 0, 2: 1, 3: 3 };
var NINTENDO_RAW_TO_STANDARD = { 0: 0, 1: 1, 2: 2, 3: 3 };
function normalisePad(pad) {
  const { profile } = detectPadProfile(pad);
  const out = { profile, buttons: {}, axes: { x: 0, y: 0 } };
  if (!pad) {
    return out;
  }
  const readBtn = (i) => {
    const b = pad.buttons && pad.buttons[i];
    if (!b) {
      return { pressed: false, value: 0 };
    }
    return { pressed: !!b.pressed, value: typeof b.value === "number" ? b.value : b.pressed ? 1 : 0 };
  };
  if (profile === "standard") {
    for (let i = 0; i < (pad.buttons || []).length; i++) {
      out.buttons[i] = readBtn(i);
    }
    out.axes.x = pad.axes && pad.axes.length > 0 ? pad.axes[0] : 0;
    out.axes.y = pad.axes && pad.axes.length > 1 ? pad.axes[1] : 0;
    return out;
  }
  if (profile === "ps-raw") {
    for (const [raw, std] of Object.entries(PS_RAW_TO_STANDARD)) {
      out.buttons[std] = readBtn(Number(raw));
    }
    for (let i = 4; i < (pad.buttons || []).length; i++) {
      if (out.buttons[i] === void 0) {
        out.buttons[i] = readBtn(i);
      }
    }
    out.axes.x = pad.axes && pad.axes.length > 0 ? pad.axes[0] : 0;
    out.axes.y = pad.axes && pad.axes.length > 1 ? pad.axes[1] : 0;
    return out;
  }
  if (profile === "android-hat") {
    for (let i = 0; i < 12; i++) {
      out.buttons[i] = readBtn(i);
    }
    const hat = pad.axes[9];
    if (Number.isFinite(hat)) {
      const d = hatToDirections(hat);
      out.buttons[12] = { pressed: d.up, value: d.up ? 1 : 0 };
      out.buttons[13] = { pressed: d.down, value: d.down ? 1 : 0 };
      out.buttons[14] = { pressed: d.left, value: d.left ? 1 : 0 };
      out.buttons[15] = { pressed: d.right, value: d.right ? 1 : 0 };
    }
    out.axes.x = pad.axes[0] || 0;
    out.axes.y = pad.axes[1] || 0;
    return out;
  }
  if (profile === "android-triggers") {
    for (let i = 0; i < (pad.buttons || []).length; i++) {
      out.buttons[i] = readBtn(i);
    }
    if (Number.isFinite(pad.axes[2])) {
      const v = Math.max(0, pad.axes[2]);
      out.buttons[6] = { pressed: v > 0.5, value: v };
    }
    if (Number.isFinite(pad.axes[3])) {
      const v = Math.max(0, pad.axes[3]);
      out.buttons[7] = { pressed: v > 0.5, value: v };
    }
    out.axes.x = pad.axes[0] || 0;
    out.axes.y = pad.axes[1] || 0;
    return out;
  }
  const faceMap = profile === "nintendo-raw" ? NINTENDO_RAW_TO_STANDARD : null;
  for (let i = 0; i < (pad.buttons || []).length; i++) {
    if (faceMap && faceMap[i] !== void 0 && i <= 3) {
      out.buttons[faceMap[i]] = readBtn(i);
    } else {
      out.buttons[i] = readBtn(i);
    }
  }
  out.axes.x = pad.axes && pad.axes.length > 0 ? pad.axes[0] : 0;
  out.axes.y = pad.axes && pad.axes.length > 1 ? pad.axes[1] : 0;
  return out;
}

// src/js/controller.js
var STANDARD_BUTTON_NAMES = {
  0: "A / bottom",
  1: "B / right",
  2: "X / left",
  3: "Y / top",
  4: "LB",
  5: "RB",
  6: "LT",
  7: "RT",
  8: "Back",
  9: "Start",
  10: "L-stick",
  11: "R-stick",
  12: "D-pad up",
  13: "D-pad down",
  14: "D-pad left",
  15: "D-pad right"
};
function buttonLabel(index) {
  return STANDARD_BUTTON_NAMES.hasOwnProperty(index) ? `Button ${index} (${STANDARD_BUTTON_NAMES[index]})` : `Button ${index}`;
}
function swappedIndex(index, isNintendo) {
  if (!isNintendo) {
    return index;
  }
  if (index === 0) {
    return 1;
  }
  if (index === 1) {
    return 0;
  }
  if (index === 2) {
    return 3;
  }
  if (index === 3) {
    return 2;
  }
  return index;
}
function applyDeadzone(x, y, deadzone) {
  const mag = Math.hypot(x, y);
  if (mag < deadzone) {
    return { x: 0, y: 0 };
  }
  return { x, y };
}
var DIRECTION_SECTORS = [
  "right",
  "upright",
  "up",
  "upleft",
  "left",
  "downleft",
  "down",
  "downright"
];
function directionOf(x, y, deadzone) {
  const d = applyDeadzone(x, y, deadzone);
  if (d.x === 0 && d.y === 0) {
    return null;
  }
  const angle = Math.atan2(-d.y, d.x);
  let sector = Math.round(angle / (Math.PI / 4));
  if (sector < 0) {
    sector += 8;
  }
  return DIRECTION_SECTORS[sector % 8];
}
var DEBOUNCE_KEY = "controllerDeadzone";
var RUMBLE_KEY = "controllerRumble";
var NINTENDO_KEY = "controllerNintendoSwap";
function getDeadzone() {
  try {
    const v = parseFloat(localStorage.getItem(DEBOUNCE_KEY));
    if (!isNaN(v) && v >= 0.05 && v <= 0.5) {
      return v;
    }
  } catch (e) {
  }
  return 0.3;
}
function setDeadzone(v) {
  try {
    localStorage.setItem(DEBOUNCE_KEY, String(v));
  } catch (e) {
  }
}
function getRumbleEnabled() {
  try {
    return localStorage.getItem(RUMBLE_KEY) === "true";
  } catch (e) {
    return false;
  }
}
function setRumbleEnabled(v) {
  try {
    localStorage.setItem(RUMBLE_KEY, v ? "true" : "false");
  } catch (e) {
  }
}
function getNintendoSwap() {
  try {
    return localStorage.getItem(NINTENDO_KEY) === "true";
  } catch (e) {
    return false;
  }
}
function setNintendoSwap(v) {
  try {
    localStorage.setItem(NINTENDO_KEY, v ? "true" : "false");
  } catch (e) {
  }
}
function playerSetting(slotId, key, fallbackReader) {
  try {
    const raw = JSON.parse(localStorage.getItem(`playerSettings:${slotId}`) || "{}");
    if (raw && Object.prototype.hasOwnProperty.call(raw, key)) {
      return raw[key];
    }
  } catch (e) {
  }
  return fallbackReader();
}
function setPlayerSetting(slotId, key, value) {
  try {
    const raw = JSON.parse(localStorage.getItem(`playerSettings:${slotId}`) || "{}");
    raw[key] = value;
    localStorage.setItem(`playerSettings:${slotId}`, JSON.stringify(raw));
  } catch (e) {
  }
}
function getDeadzoneForSlot(slotId) {
  return playerSetting(slotId, "deadzone", getDeadzone);
}
function setDeadzoneForSlot(slotId, v) {
  setPlayerSetting(slotId, "deadzone", v);
}
function getRumbleForSlot(slotId) {
  return playerSetting(slotId, "rumble", getRumbleEnabled);
}
function setRumbleForSlot(slotId, v) {
  setPlayerSetting(slotId, "rumble", v);
}
function getNintendoForSlot(slotId) {
  return playerSetting(slotId, "nintendo", getNintendoSwap);
}
function setNintendoForSlot(slotId, v) {
  setPlayerSetting(slotId, "nintendo", v);
}
var state2 = {
  running: false,
  rafId: null,
  activeIndex: null,
  // gamepad index chosen as "the" controller
  gamepads: {},
  // index -> {id, connected}
  lastDirection: null,
  // current accepted sector
  pendingDirection: null,
  // candidate sector (hysteresis)
  pendingCount: 0,
  lastButtons: {},
  // raw index -> pressed bool (physical)
  onSample: null,
  // callback(sample) each poll
  onGamepadsChanged: null
  // callback(connectedList) on connect/disconnect
};
function gamepadList() {
  const raw = typeof navigator !== "undefined" && navigator.getGamepads ? navigator.getGamepads() : null;
  if (!raw) {
    return [];
  }
  const out = [];
  const len = typeof raw.length === "number" ? raw.length : 0;
  for (let i = 0; i < len; i++) {
    out.push(raw[i] || null);
  }
  return out;
}
function activeGamepad() {
  if (state2.activeIndex === null) {
    return null;
  }
  return gamepadList()[state2.activeIndex] || null;
}
function connectedList() {
  const pads = gamepadList();
  const out = [];
  for (const p of pads) {
    if (p) {
      out.push({ index: p.index, id: p.id, active: p.index === state2.activeIndex });
    }
  }
  return out;
}
function onGamepadsChanged(cb) {
  if (!state2.onGamepadsChanged) {
    state2.onGamepadsChanged = [];
  }
  if (typeof state2.onGamepadsChanged === "function") {
    state2.onGamepadsChanged = [state2.onGamepadsChanged];
  }
  if (!state2.onGamepadsChanged.includes(cb)) {
    state2.onGamepadsChanged.push(cb);
  }
}
function fireGamepadsChanged() {
  if (!state2.onGamepadsChanged) {
    return;
  }
  const subs = Array.isArray(state2.onGamepadsChanged) ? state2.onGamepadsChanged : [state2.onGamepadsChanged];
  for (const cb of subs) {
    try {
      cb(connectedList());
    } catch (e) {
      console.error("onGamepadsChanged handler failed:", e);
    }
  }
}
function chooseActive() {
  if (state2.activeIndex !== null) {
    return;
  }
  const pads = gamepadList();
  for (const p of pads) {
    if (p) {
      state2.activeIndex = p.index;
      break;
    }
  }
  if (state2.activeIndex !== null) {
    fireGamepadsChanged();
  }
}
function handleConnect(e) {
  const gp = e && e.gamepad;
  if (!gp || typeof gp.index !== "number") {
    fireGamepadsChanged();
    return;
  }
  state2.gamepads[gp.index] = { id: gp.id, connected: true };
  chooseActive();
  fireGamepadsChanged();
}
function handleDisconnect(e) {
  const gp = e && e.gamepad;
  if (!gp || typeof gp.index !== "number") {
    fireGamepadsChanged();
    return;
  }
  delete state2.gamepads[gp.index];
  if (gp.index === state2.activeIndex) {
    state2.activeIndex = null;
    state2.lastDirection = null;
    state2.pendingDirection = null;
    state2.pendingCount = 0;
    state2.lastButtons = {};
    chooseActive();
  }
  fireGamepadsChanged();
}
function rumble(durationMs = 5, strength = 0.5) {
  if (!getRumbleEnabled()) {
    return;
  }
  const pad = activeGamepad();
  const act = pad && pad.vibrationActuator;
  if (act && typeof act.playEffect === "function") {
    try {
      act.playEffect("dual-rumble", { duration: durationMs, strongMagnitude: strength, weakMagnitude: strength });
    } catch (e) {
      console.warn("rumble failed:", e);
    }
  }
}
var perPadState = {};
function padStateFor(index) {
  if (!perPadState[index]) {
    perPadState[index] = {
      lastDirection: null,
      pendingDirection: null,
      pendingCount: 0,
      lastButtons: {}
    };
  }
  return perPadState[index];
}
state2.assignments = /* @__PURE__ */ new Map();
function assignPad(gamepadIndex, slotId) {
  const idx = Number(gamepadIndex);
  for (const [existingIdx, existingSlot] of [...state2.assignments]) {
    if (existingIdx === idx && existingSlot !== slotId) {
      state2.assignments.delete(existingIdx);
    }
  }
  for (const [existingIdx, existingSlot] of [...state2.assignments]) {
    if (existingSlot === slotId && existingIdx !== idx) {
      state2.assignments.delete(existingIdx);
    }
  }
  state2.assignments.set(idx, slotId);
  padStateFor(idx);
  fireGamepadsChanged();
}
function unassignSlot(slotId) {
  let removed = false;
  for (const [existingIdx, existingSlot] of [...state2.assignments]) {
    if (existingSlot === slotId) {
      state2.assignments.delete(existingIdx);
      delete perPadState[existingIdx];
      removed = true;
    }
  }
  if (removed) {
    fireGamepadsChanged();
  }
  return removed;
}
function listPads() {
  const pads = gamepadList();
  const out = [];
  for (const p of pads) {
    if (p) {
      out.push({ index: p.index, id: p.id, assignedSlot: state2.assignments.get(p.index) || null });
    }
  }
  return out;
}
function setSampleHandler(fn) {
  state2.onSlotSample = fn;
}
function samplePad(pad, dz, nintendo) {
  const ps = padStateFor(pad.index);
  const norm = normalisePad(pad);
  const pressed = [];
  for (let i = 0; i < 17; i++) {
    const b = norm.buttons[i];
    const isDown = !!(b && (b.pressed || b.value > 0.5));
    const logical = swappedIndex(i, nintendo);
    ps.lastButtons[logical] = isDown || ps.lastButtons[logical] || false;
    if (isDown) {
      pressed.push(logical);
    }
  }
  const physicalDown = {};
  for (let i = 0; i < 17; i++) {
    const b = norm.buttons[i];
    const isDown = !!(b && (b.pressed || b.value > 0.5));
    physicalDown[swappedIndex(i, nintendo)] = isDown;
  }
  const ax = norm.axes.x;
  const ay = norm.axes.y;
  const dir = directionOf(ax, ay, dz);
  if (dir !== ps.lastDirection) {
    if (dir === ps.pendingDirection) {
      ps.pendingCount++;
    } else {
      ps.pendingDirection = dir;
      ps.pendingCount = 1;
    }
    if (ps.pendingCount >= 2 || dir === null) {
      ps.lastDirection = dir;
      ps.pendingDirection = null;
      ps.pendingCount = 0;
    }
  } else {
    ps.pendingDirection = null;
    ps.pendingCount = 0;
  }
  return {
    pad,
    deadzone: dz,
    physicalDown,
    pressedLogical: pressed,
    direction: ps.lastDirection,
    rawDirection: dir,
    axes: { x: ax, y: ay }
  };
}
function poll() {
  if (!state2.running) {
    return;
  }
  if (state2.activeIndex === null) {
    chooseActive();
  }
  if (state2.onSlotSample) {
    const pads = gamepadList();
    for (const [idx, slotId] of state2.assignments) {
      const pad = pads[idx];
      if (!pad) {
        continue;
      }
      const dz = getDeadzoneForSlot(slotId);
      const nintendo = getNintendoForSlot(slotId);
      const sample = samplePad(pad, dz, nintendo);
      try {
        state2.onSlotSample(slotId, sample);
      } catch (e) {
        console.error(`controller sample handler failed (slot ${slotId}):`, e);
      }
    }
  } else {
    const pad = activeGamepad();
    if (pad) {
      const dz = getDeadzone();
      const nintendo = getNintendoSwap();
      const sample = samplePad(pad, dz, nintendo);
      if (state2.onSample) {
        try {
          state2.onSample(sample);
        } catch (e) {
          console.error("controller sample handler failed:", e);
        }
      }
    }
  }
  state2.rafId = requestAnimationFrame(poll);
}
function start(onSample) {
  if (typeof navigator === "undefined" || !navigator.getGamepads) {
    console.warn("Gamepad API not supported; external controllers disabled.");
    return false;
  }
  state2.onSample = onSample;
  if (!state2.running) {
    state2.running = true;
    addEventListener("gamepadconnected", handleConnect);
    addEventListener("gamepaddisconnected", handleDisconnect);
    chooseActive();
    state2.rafId = requestAnimationFrame(poll);
  }
  fireGamepadsChanged();
  return true;
}
function lastInputSummary(sample) {
  if (!sample) {
    return "\u2014";
  }
  const downs = Object.entries(sample.physicalDown || {}).filter(([, d]) => d).map(([i]) => buttonLabel(Number(i)));
  const dir = sample.rawDirection ? `stick ${sample.rawDirection}` : null;
  const parts = [...downs, dir].filter(Boolean);
  return parts.length ? parts.join(" + ") : "\u2014";
}

// src/js/external-input.js
init_bindings();

// src/js/control-state.js
function createControlState() {
  const holders = /* @__PURE__ */ new Map();
  const listeners3 = [];
  function emitChange2(controlId, isDown2) {
    for (let i = 0; i < listeners3.length; i++) {
      try {
        listeners3[i](controlId, isDown2);
      } catch (e) {
        console.error("control state listener failed:", e);
      }
    }
  }
  function press(sourceId, controlId) {
    if (!sourceId || !controlId) {
      return;
    }
    let set = holders.get(controlId);
    if (!set) {
      holders.set(controlId, /* @__PURE__ */ new Set([sourceId]));
      emitChange2(controlId, true);
      return;
    }
    if (set.has(sourceId)) {
      return;
    }
    set.add(sourceId);
  }
  function release(sourceId, controlId) {
    if (!sourceId || !controlId) {
      return;
    }
    const set = holders.get(controlId);
    if (!set || !set.has(sourceId)) {
      return;
    }
    set.delete(sourceId);
    if (set.size === 0) {
      holders.delete(controlId);
      emitChange2(controlId, false);
    }
  }
  function releaseAll() {
    const remaining = [...holders.keys()];
    holders.clear();
    for (const controlId of remaining) {
      emitChange2(controlId, false);
    }
  }
  function isDown(controlId) {
    return holders.has(controlId);
  }
  function downs() {
    return [...holders.keys()];
  }
  function holdersOf(controlId) {
    const set = holders.get(controlId);
    return set ? [...set] : [];
  }
  function onChange2(cb) {
    if (typeof cb === "function" && !listeners3.includes(cb)) {
      listeners3.push(cb);
    }
  }
  return { press, release, releaseAll, isDown, downs, holdersOf, onChange: onChange2 };
}

// src/js/external-input.js
var SOURCE_BUTTON = "button";
var SOURCE_STICK = "stick";
var SOURCE_TOUCH = "touch";
function createExternalInput({ emit, setVisual, setStick, getBinding } = {}) {
  const resolveButton = getBinding ? (physicalIdx) => getBinding("button", physicalIdx) : getControlForButton;
  const resolveSector = getBinding ? (sector) => getBinding("direction", sector) || [] : getDirectionControls;
  const state3 = createControlState();
  state3.onChange((controlId, isDown) => {
    if (emit) {
      emit(controlId, isDown ? "touchstart" : "touchend");
    }
    if (setVisual) {
      setVisual(controlId, isDown);
    }
  });
  let currentSector = null;
  let lastPhysicalDown = {};
  let captureMode = false;
  let captureCallback = null;
  function handleButtons(physicalDown) {
    const indices = /* @__PURE__ */ new Set([
      ...Object.keys(lastPhysicalDown),
      ...Object.keys(physicalDown)
    ]);
    if (captureMode && captureCallback) {
      for (const idx of indices) {
        if (physicalDown[idx] && !lastPhysicalDown[idx]) {
          const cb = captureCallback;
          exitCapture();
          cb(Number(idx));
          lastPhysicalDown = Object.assign({}, physicalDown);
          return;
        }
      }
    }
    for (const idx of indices) {
      const now = !!physicalDown[idx];
      const before = !!lastPhysicalDown[idx];
      if (now === before) {
        continue;
      }
      const controlId = resolveButton(Number(idx));
      if (!controlId) {
        continue;
      }
      if (now) {
        state3.press(SOURCE_BUTTON, controlId);
      } else {
        state3.release(SOURCE_BUTTON, controlId);
      }
    }
    lastPhysicalDown = Object.assign({}, physicalDown);
  }
  function handleStick(sample) {
    const newSector = sample.direction;
    if (newSector === currentSector) {
      return;
    }
    const oldControls = resolveSector(currentSector);
    const newControls = resolveSector(newSector);
    for (const id of oldControls) {
      if (!newControls.includes(id)) {
        state3.release(SOURCE_STICK, id);
      }
    }
    for (const id of newControls) {
      state3.press(SOURCE_STICK, id);
    }
    currentSector = newSector;
    if (setStick) {
      setStick(newSector);
    }
  }
  function exitCapture() {
    captureMode = false;
    captureCallback = null;
  }
  return {
    /** Feed one poll sample from controller.js. */
    sample(s) {
      if (!s) {
        return;
      }
      handleButtons(s.physicalDown || {});
      handleStick(s);
    },
    /** Force-release everything the controller holds (edge 6.3). */
    releaseAll() {
      state3.releaseAll();
      currentSector = null;
      lastPhysicalDown = {};
    },
    /** On-screen control touched: press as the "touch" source. */
    touchDown(controlId) {
      state3.press(SOURCE_TOUCH, controlId);
    },
    /** On-screen control released: drop only the "touch" source. */
    touchUp(controlId) {
      state3.release(SOURCE_TOUCH, controlId);
    },
    /** Is this control down for ANY source? (on-screen visual re-assert) */
    isDown(controlId) {
      return state3.isDown(controlId);
    },
    /** Capture mode: next newly-pressed physical button calls cb(index). */
    beginCapture(cb) {
      captureMode = true;
      captureCallback = cb;
    },
    exitCapture,
    isCapturing() {
      return captureMode;
    },
    /** For tests/debugging. */
    heldControls() {
      return state3.downs();
    },
    /** Which sources hold a control (for tests/debugging). */
    holdersOf(controlId) {
      return state3.holdersOf(controlId);
    }
  };
}

// src/js/shell.js
var ONBOARD_KEY = "onboardingDone";
var THEME_KEY = "themeMode";
var ONBOARD_STEPS = [
  {
    title: "Meet controller-bit",
    body: "A wireless remote for your micro:bit. Drive it with the on-screen controls, a real controller, or your keyboard."
  },
  {
    title: "Bluetooth, one permission",
    body: "Needs Web Bluetooth. Chrome and Edge have it; on iPhone open this page in the free Bluefy browser."
  },
  {
    title: "Connect and drive",
    body: "Pick your micro:bit, then every press goes straight to it. Buttons show a readable name with the MakeCode letter beneath \u2014 remap any of it in Settings."
  }
];
function onboardingSeen() {
  try {
    return localStorage.getItem(ONBOARD_KEY) === "true";
  } catch (e) {
    return true;
  }
}
function markOnboardingDone() {
  try {
    localStorage.setItem(ONBOARD_KEY, "true");
  } catch (e) {
  }
}
function effectiveTheme(mode, systemPrefersDark) {
  const m = mode === "light" || mode === "dark" ? mode : "auto";
  if (m === "auto") {
    return systemPrefersDark ? "dark" : "light";
  }
  return m;
}
function getThemeMode() {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "light" || v === "dark" ? v : "auto";
  } catch (e) {
    return "auto";
  }
}
function setThemeMode(mode) {
  try {
    localStorage.setItem(THEME_KEY, mode);
  } catch (e) {
  }
}
var PALETTE_KEY = "themePalette";
var PALETTES = ["mono", "strict", "graphite"];
function getPalette() {
  try {
    const v = localStorage.getItem(PALETTE_KEY);
    return PALETTES.includes(v) ? v : "mono";
  } catch (e) {
    return "mono";
  }
}
function setPalette(palette) {
  try {
    localStorage.setItem(PALETTE_KEY, palette);
  } catch (e) {
  }
}
function initShell(deps) {
  const { document: document2 } = deps;
  const media = matchMedia("(prefers-color-scheme: dark)");
  const applyTheme = () => {
    document2.documentElement.setAttribute("data-theme", effectiveTheme(getThemeMode(), media.matches));
    document2.documentElement.setAttribute("data-palette", getPalette());
    document2.dispatchEvent(new CustomEvent("controller-bit:theme"));
  };
  applyTheme();
  try {
    media.addEventListener("change", applyTheme);
  } catch (e) {
    try {
      media.addListener(applyTheme);
    } catch (e2) {
    }
  }
  const activeMode = getThemeMode();
  for (const chip of document2.querySelectorAll(".theme-chip")) {
    chip.classList.toggle("on", chip.dataset.mode === activeMode);
    chip.addEventListener("click", () => {
      setThemeMode(chip.dataset.mode);
      applyTheme();
      for (const c of document2.querySelectorAll(".theme-chip")) {
        c.classList.toggle("on", c.dataset.mode === chip.dataset.mode);
      }
    });
  }
  const activePalette = getPalette();
  for (const chip of document2.querySelectorAll(".palette-chip")) {
    chip.classList.toggle("on", chip.dataset.palette === activePalette);
    chip.addEventListener("click", () => {
      setPalette(chip.dataset.palette);
      applyTheme();
      for (const c of document2.querySelectorAll(".palette-chip")) {
        c.classList.toggle("on", c.dataset.palette === chip.dataset.palette);
      }
    });
  }
  const overlay = document2.getElementById("onboarding");
  if (!overlay) {
    return;
  }
  let step = 0;
  const render = () => {
    const s = ONBOARD_STEPS[step];
    overlay.querySelector("h2").textContent = s.title;
    overlay.querySelector("p").textContent = s.body;
    const dots = overlay.querySelectorAll(".onboard-dots span");
    dots.forEach((d, i) => d.classList.toggle("on", i <= step));
    overlay.querySelector("#onboard-next").textContent = step === ONBOARD_STEPS.length - 1 ? "Get started" : "Next";
    overlay.querySelector(".face-slot").style.display = step === 0 ? "flex" : "none";
  };
  if (!onboardingSeen()) {
    overlay.classList.add("shown");
    render();
  }
  overlay.querySelector("#onboard-next").addEventListener("click", () => {
    if (step < ONBOARD_STEPS.length - 1) {
      step++;
      render();
    } else {
      overlay.classList.remove("shown");
      markOnboardingDone();
    }
  });
  overlay.querySelector("#onboard-skip").addEventListener("click", () => {
    overlay.classList.remove("shown");
    markOnboardingDone();
  });
}

// src/js/settings-nav.js
var TOPICS = ["connection", "layout", "controls", "bindings", "appearance", "multi"];
var DEFAULT_TOPIC = "connection";
function normaliseTopic(id) {
  return TOPICS.includes(id) ? id : DEFAULT_TOPIC;
}
function initSettingsNav(document2) {
  const dialog = document2.querySelector(".settings-dialog");
  if (!dialog) {
    return null;
  }
  const buttons = Array.from(dialog.querySelectorAll(".settings-nav button[data-topic]"));
  const panes = Array.from(dialog.querySelectorAll(".settings-section[data-topic]"));
  if (!buttons.length || !panes.length) {
    return null;
  }
  function show(topicId) {
    const topic = normaliseTopic(topicId);
    dialog.setAttribute("data-active-topic", topic);
    document2.dispatchEvent(new CustomEvent("controller-bit:topic", { detail: topic }));
    for (const btn of buttons) {
      const on = btn.dataset.topic === topic;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
      btn.setAttribute("tabindex", on ? "0" : "-1");
    }
    for (const pane of panes) {
      pane.hidden = pane.dataset.topic !== topic;
    }
    return topic;
  }
  for (const btn of buttons) {
    btn.addEventListener("click", () => show(btn.dataset.topic));
    btn.addEventListener("keydown", (e) => {
      const i = buttons.indexOf(btn);
      let next = null;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") {
        next = buttons[(i + 1) % buttons.length];
      }
      if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
        next = buttons[(i - 1 + buttons.length) % buttons.length];
      }
      if (!next) {
        return;
      }
      e.preventDefault();
      show(next.dataset.topic);
      next.focus();
    });
  }
  show(dialog.getAttribute("data-active-topic") || DEFAULT_TOPIC);
  return { show, topics: buttons.map((b) => b.dataset.topic) };
}

// src/js/multi-robot.js
init_robot_manager();
init_profiles();
init_bindings();
init_notification();
var MODE_KEY = "multiRobotMode";
var SLOTS_BACKUP_KEY = "multiRobotSavedSlots";
function isMultiRobotMode() {
  try {
    return localStorage.getItem(MODE_KEY) === "true";
  } catch (e) {
    return false;
  }
}
function setMultiRobotMode(on) {
  try {
    localStorage.setItem(MODE_KEY, on ? "true" : "false");
  } catch (e) {
  }
}
function saveSlotsForReconnect() {
  const connected = allSlots().filter((s) => s.device).map((s) => ({ deviceId: s.device.id, name: s.name }));
  try {
    localStorage.setItem(SLOTS_BACKUP_KEY, JSON.stringify(connected));
  } catch (e) {
  }
}
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) {
    e.className = cls;
  }
  if (text !== void 0) {
    e.textContent = text;
  }
  return e;
}
function renderCard(slot) {
  const card = el("div", `robot-card ${slot.connected ? "connected" : "inert"}`);
  card.dataset.slotId = slot.id;
  const titleRow = el("div", "robot-card-title");
  titleRow.appendChild(el("span", `robot-dot ${slot.connected ? "on" : "off"}`));
  const nameBtn = el("span", "robot-name", slot.name);
  nameBtn.title = "Tap to rename";
  nameBtn.addEventListener("click", () => {
    const name = prompt("Robot name:", slot.name);
    if (name) {
      Promise.resolve().then(() => (init_robot_manager(), robot_manager_exports)).then((m) => m.renameSlot(slot.id, name));
    }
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
      try {
        await connectSlot(slot.id);
      } catch (e) {
        notif_warn(String(e.message || e));
      }
      connBtn.disabled = false;
      card.classList.remove("connecting");
    }
  });
  titleRow.appendChild(connBtn);
  card.appendChild(titleRow);
  const body = el("div", "robot-card-body");
  const faceCol = el("div", "robot-card-mid");
  faceCol.appendChild(el(
    "span",
    "robot-controller-line",
    slot.connected ? slot.controllerIndex !== null ? `Controller ${slot.controllerIndex + 1}` : "No pad" : "\u2014"
  ));
  body.appendChild(faceCol);
  const ctrlCol = el("div", "robot-card-col");
  const padRow = el("div", "robot-card-pad");
  padRow.appendChild(el("span", "robot-card-label", "Controller"));
  const padSel = el("select", "robot-pad-select");
  const padsNow = listPads();
  const noneOpt = document.createElement("option");
  noneOpt.value = "";
  noneOpt.textContent = padsNow.length ? "\u2014 none \u2014" : "No controller detected";
  padSel.appendChild(noneOpt);
  for (const p of padsNow) {
    const o = document.createElement("option");
    o.value = String(p.index);
    o.textContent = `Controller ${p.index + 1} \u2014 ${String(p.id).slice(0, 28)}`;
    if (p.assignedSlot && p.assignedSlot !== slot.id) {
      o.textContent += `  (on ${p.assignedSlot})`;
    }
    padSel.appendChild(o);
  }
  padSel.value = slot.controllerIndex === null ? "" : String(slot.controllerIndex);
  padSel.addEventListener("change", () => {
    const val = padSel.value;
    if (val === "") {
      unassignSlot(slot.id);
      slot.controllerIndex = null;
    } else {
      const idx = Number(val);
      assignPad(idx, slot.id);
      slot.controllerIndex = idx;
    }
    notif_info(val === "" ? `${slot.name}: controller released.` : `${slot.name}: controller ${Number(val) + 1} assigned.`);
    renderAll();
  });
  padRow.appendChild(padSel);
  ctrlCol.appendChild(padRow);
  const profileRow = el("div", "robot-card-profile");
  profileRow.appendChild(el("span", "robot-card-label", "Profile"));
  const profSel = el("select", "robot-profile-select");
  for (const name of listProfiles()) {
    const o = document.createElement("option");
    o.value = name;
    o.textContent = name;
    profSel.appendChild(o);
  }
  profSel.value = getProfileForSlot(slot.id);
  profSel.addEventListener("change", () => {
    setProfileForSlot(slot.id, profSel.value);
    notif_info(`${slot.name} now uses profile "${profSel.value}".`);
  });
  profileRow.appendChild(profSel);
  const newBtn = el("button", "robot-profile-new", "New");
  newBtn.type = "button";
  newBtn.title = "Create a profile with default bindings";
  newBtn.addEventListener("click", () => {
    const name = window.prompt("Name for the new profile:", "Profile 2");
    if (name === null) {
      return;
    }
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
    if (name === null || name.trim() === current) {
      return;
    }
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
  const pressedLine = el("div", "robot-pressed", "pressed: \u2014");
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
function renderGridCell(slot) {
  const cell = el("div", "robot-grid-cell");
  cell.dataset.slotId = slot.id;
  const card = renderCard(slot);
  card.classList.add("robot-card-full");
  slot.cardEl = card;
  cell.appendChild(card);
  const chips = el("div", "robot-chips");
  slot.padButtons = {};
  for (const id of ["A", "B", "C", "D", "1", "2", "3", "4"]) {
    const b = el("div", "robot-chip", ALIAS_BY_CONTROL[id] || id);
    b.dataset.control = id;
    b.title = `micro:bit ${id}`;
    chips.appendChild(b);
    slot.padButtons[id] = b;
  }
  card.appendChild(chips);
  slot.stickLabel = el("div", "robot-stick-line", "stick: \u2014");
  card.appendChild(slot.stickLabel);
  slot.display = {
    setElementActive(controlId, isDown) {
      const b = slot.padButtons && slot.padButtons[controlId];
      if (b) {
        b.classList.toggle("down", !!isDown);
      }
    },
    setJoystickAxes() {
    },
    setGamepadLayout() {
    },
    stage: { canvas: null, resize() {
    } }
  };
  return cell;
}
function wireSlotInput(slot) {
  if (slot.externalInput) {
    return;
  }
  slot.onUnassign = () => {
    unassignSlot(slot.id);
  };
  slot.externalInput = createExternalInput({
    emit: (controlId, action) => {
      if (!slot.connected) {
        return;
      }
      const code = { A: [1, 2], B: [3, 4], C: [5, 6], D: [7, 8], "1": [9, 10], "2": [11, 12], "3": [13, 14], "4": [15, 16] }[controlId];
      if (!code) {
        return;
      }
      if (slot.ubit && slot.ubit.isConnected()) {
        slot.ubit.sendEvent(1104, action === "touchstart" ? code[0] : code[1]);
      }
    },
    setVisual: (controlId, isDown) => {
      if (slot.display) {
        slot.display.setElementActive(controlId, isDown);
      }
    },
    getBinding: (kind, key) => {
      const prof = getProfileForSlot(slot.id);
      return kind === "button" ? controlForButton(prof, key) : controlsForDirection(prof, key);
    }
  });
  autoAssignPads();
}
function syncBarHeight() {
  const bar = document.getElementById("robot-bar");
  if (!bar) {
    return;
  }
  document.documentElement.style.setProperty("--robot-bar-h", bar.offsetHeight + "px");
}
var rendered = false;
var lastAddClick = 0;
var rendering = false;
function renderAll() {
  if (rendering) {
    return;
  }
  rendering = true;
  try {
    const bar = document.getElementById("robot-bar");
    const grid = document.getElementById("robot-grid");
    if (!bar || !grid) {
      return;
    }
    syncBarHeight();
    const playersEl = document.getElementById("multi-robot-players");
    if (playersEl) {
      playersEl.innerHTML = "";
      for (const slot of allSlots()) {
        const row = el("div", "player-settings-row");
        row.appendChild(el("span", "player-name", slot.name));
        const rumbleLabel = el("label", "form-control form-cb player-cb");
        const rumbleCb = document.createElement("input");
        rumbleCb.type = "checkbox";
        rumbleCb.checked = getRumbleForSlot(slot.id);
        rumbleCb.addEventListener("change", () => setRumbleForSlot(slot.id, rumbleCb.checked));
        rumbleLabel.appendChild(rumbleCb);
        rumbleLabel.appendChild(el("span", null, "Rumble"));
        row.appendChild(rumbleLabel);
        const ninLabel = el("label", "form-control form-cb player-cb");
        const ninCb = document.createElement("input");
        ninCb.type = "checkbox";
        ninCb.checked = getNintendoForSlot(slot.id);
        ninCb.addEventListener("change", () => setNintendoForSlot(slot.id, ninCb.checked));
        ninLabel.appendChild(ninCb);
        ninLabel.appendChild(el("span", null, "Nintendo"));
        row.appendChild(ninLabel);
        const dzWrap = el("div", "player-dz");
        dzWrap.appendChild(el(
          "span",
          "player-dz-label",
          `Deadzone: ${Math.round(getDeadzoneForSlot(slot.id) * 100)}%`
        ));
        const dzSlider = document.createElement("input");
        dzSlider.type = "range";
        dzSlider.min = "5";
        dzSlider.max = "50";
        dzSlider.step = "1";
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
    grid.innerHTML = "";
    for (const slot of allSlots()) {
      const cell = renderGridCell(slot);
      if (!slot.connected) {
        cell.classList.add("inert");
      }
      grid.appendChild(cell);
      wireSlotInput(slot);
    }
    if (bar) {
      bar.innerHTML = "";
      bar.hidden = false;
      const addBtn = el("button", "robot-add-btn", "+ Add robot");
      addBtn.type = "button";
      addBtn.addEventListener("click", () => {
        const now = Date.now();
        if (now - lastAddClick < 300) {
          return;
        }
        lastAddClick = now;
        const slot = createSlot();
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
var assigning = false;
function autoAssignPads() {
  if (assigning) {
    return;
  }
  assigning = true;
  try {
    const pads = listPads();
    for (const p of pads) {
      if (p.assignedSlot) {
        continue;
      }
      const freeSlot = allSlots().find((s) => s.controllerIndex === null);
      if (!freeSlot) {
        break;
      }
      freeSlot.controllerIndex = p.index;
      assignPad(p.index, freeSlot.id);
    }
  } finally {
    assigning = false;
  }
}
function bindBindingsToActiveSlot() {
  const target = () => {
    const slots2 = allSlots();
    return slots2.length ? slots2[0] : null;
  };
  const profileNameFor = (slot) => slot ? getProfileForSlot(slot.id) : null;
  setProfileTarget({
    getButtons: () => (getProfile(profileNameFor(target())) || {}).buttons || {},
    getDirections: () => (getProfile(profileNameFor(target())) || {}).directions || {},
    setButton: (controlId, physicalIdx) => {
      const slot = target();
      const name = profileNameFor(slot);
      const prof = getProfile(name);
      if (!prof) {
        return;
      }
      const buttons = Object.assign({}, prof.buttons);
      for (const [idxStr, ctrl] of Object.entries(buttons)) {
        if (ctrl === controlId && Number(idxStr) !== physicalIdx) {
          delete buttons[idxStr];
        }
      }
      buttons[String(physicalIdx)] = controlId;
      saveProfile(name, Object.assign({}, prof, { buttons }));
    },
    label: () => {
      const slot = target();
      const name = profileNameFor(slot);
      return slot && name ? slot.name + ' - profile "' + name + '"' : "no robot yet - add one above";
    }
  });
}
function initMultiRobot(singleUbit) {
  document.body.classList.add("multi-robot");
  const globalControls = document.getElementById("section-controls");
  if (globalControls) {
    globalControls.style.display = "none";
  }
  const playerSection = document.getElementById("multi-robot-players");
  if (playerSection) {
    playerSection.style.display = "block";
  }
  bindBindingsToActiveSlot();
  syncBarHeight();
  addEventListener("resize", syncBarHeight);
  if (singleUbit && singleUbit.isConnected && singleUbit.isConnected()) {
    adoptExistingConnection(singleUbit);
  } else {
    createSlot();
  }
  bindBindingsToActiveSlot();
  setSampleHandler((slotId, sample) => {
    const slot = getSlot(slotId);
    if (!slot) {
      return;
    }
    if (slot.externalInput) {
      slot.externalInput.sample(sample);
    }
    if (slot.stickLabel) {
      slot.stickLabel.textContent = "stick: " + (sample.direction || "\u2014");
    }
    if (slot.pressedLine) {
      const downs = Object.entries(sample.physicalDown || {}).filter(([, d]) => d).map(([i]) => {
        const names = { 0: "A", 1: "B", 2: "X", 3: "Y", 4: "LB", 5: "RB", 6: "LT", 7: "RT" };
        return names[i] || `B${i}`;
      });
      slot.pressedLine.textContent = "pressed: " + (downs.length ? downs.join(" + ") : "\u2014");
    }
    if (sample.pressedLogical && sample.pressedLogical.length > (slot._lastPressed || 0)) {
      if (getRumbleForSlot(slotId)) {
        const act = sample.pad && sample.pad.vibrationActuator;
        if (act && typeof act.playEffect === "function") {
          try {
            act.playEffect("dual-rumble", { duration: 5, strongMagnitude: 0.5, weakMagnitude: 0.5 });
          } catch (e) {
          }
        }
      }
    }
    slot._lastPressed = sample.pressedLogical ? sample.pressedLogical.length : 0;
  });
  onGamepadsChanged(() => {
    autoAssignPads();
    renderAll();
  });
  autoAssignPads();
  onSlotsChanged(renderAll);
  renderAll();
  saveSlotsForReconnect();
  const saved = (() => {
    try {
      return JSON.parse(localStorage.getItem(SLOTS_BACKUP_KEY) || "[]");
    } catch (e) {
      return [];
    }
  })();
  if (canAutoReconnect() && saved.length > 0) {
    autoReconnect(saved).then((re) => {
      if (re.length) {
        notif_info(`Reconnected ${re.length} robot${re.length > 1 ? "s" : ""}.`);
      }
    });
  }
  onSlotsChanged(saveSlotsForReconnect);
  window.addEventListener("beforeunload", saveSlotsForReconnect);
  enableStripNavigation();
}
function teardownMultiRobot() {
  document.body.classList.remove("multi-robot");
  setProfileTarget(null);
  const globalControls = document.getElementById("section-controls");
  if (globalControls) {
    globalControls.style.display = "";
  }
  const playerSection = document.getElementById("multi-robot-players");
  if (playerSection) {
    playerSection.style.display = "none";
  }
  document.documentElement.style.setProperty("--robot-bar-h", "0px");
  saveSlotsForReconnect();
  rendered = false;
}
var stripNavInstalled = false;
function enableStripNavigation() {
  if (stripNavInstalled) {
    return;
  }
  stripNavInstalled = true;
  const grid = document.getElementById("robot-grid");
  if (!grid) {
    return;
  }
  grid.addEventListener("wheel", (e) => {
    if (grid.scrollWidth <= grid.clientWidth) {
      return;
    }
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      return;
    }
    grid.scrollLeft += e.deltaY;
    e.preventDefault();
  }, { passive: false });
  let touchX = null;
  let touchStartScroll = 0;
  grid.addEventListener("touchstart", (e) => {
    if (grid.scrollWidth <= grid.clientWidth) {
      return;
    }
    touchX = e.touches[0].clientX;
    touchStartScroll = grid.scrollLeft;
  }, { passive: true });
  grid.addEventListener("touchmove", (e) => {
    if (touchX === null) {
      return;
    }
    const x = e.touches[0].clientX;
    const dx = x - touchX;
    if (Math.abs(dx) < 12) {
      return;
    }
    grid.scrollLeft = touchStartScroll - dx;
    e.preventDefault();
  }, { passive: false });
  const endTouch = () => {
    touchX = null;
  };
  grid.addEventListener("touchend", endTouch, { passive: true });
  grid.addEventListener("touchcancel", endTouch, { passive: true });
}

// src/js/main.js
var DIRECTION_ROWS_SAFE = ["up", "down", "left", "right", "upleft", "upright", "downleft", "downright"];
var _a;
var BUILD_VERSION = ((_a = document.querySelector(".app-info .version")) == null ? void 0 : _a.textContent.trim()) || "unknown";
console.log(`%c controller-bit ${BUILD_VERSION} `, "background:#60a5fa;color:#0b1220;font-weight:bold;border-radius:4px");
document.documentElement.dataset.build = BUILD_VERSION;
var sw = "service-worker.js";
if (navigator.serviceWorker) {
  navigator.serviceWorker.register(
    sw,
    { scope: "/controller-bit/", updateViaCache: "none" }
  ).then((registration) => {
    registration.onupdatefound = () => {
      const installingWorker = registration.installing;
      if (installingWorker == null) {
        return;
      }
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
  }).catch((error) => {
    notif_warn("Could not install service worker...");
    console.error("Error during service worker registration:", error);
  });
}
document.addEventListener("controller-bit:theme", () => {
  invalidatePalette();
  gamepad.stage.scheduleFrame();
});
if (!navigator.bluetooth) {
  console.error("You do not have a bluetooth enabled browser, you need to have a bluetooth enabled browser...");
  notif_alert("Your browser does not seem to support bluetooth. On iPhone, open this page in the Bluefy browser. Otherwise try Chrome or Edge.");
  const helperText = document.getElementById("helper-text");
  if (helperText) {
    helperText.textContent = "This browser has no Web Bluetooth. Open this page in Chrome or Edge \u2014 or in the free Bluefy browser on iPhone.";
  }
}
var gamepad = new Gamepad();
window.gamepad = gamepad;
var ubit = new uBitBLE();
var robotAliveAt = 0;
var robotLines = createLineDecoder({
  onLine: (line) => {
    robotAliveAt = Date.now();
    notif_info(line);
  }
});
ubit.onUartTx((bytes) => robotLines.push(Uint8Array.from(bytes)));
window.ubit = ubit;
var STATUS_LABELS = {
  connected: "Connected",
  disconnected: "Not connected",
  unavailable: "No Bluetooth",
  unknown: "Not connected"
};
function setStatus(state3) {
  const dot = document.getElementById("status-dot");
  if (dot) {
    dot.setAttribute("data-state", state3);
  }
  const label = document.getElementById("status-label");
  if (label) {
    label.textContent = STATUS_LABELS[state3] || STATUS_LABELS.unknown;
  }
}
setStatus(navigator.bluetooth ? "unknown" : "unavailable");
initShell({ document });
initSettingsNav(document);
var _a2;
if (isMultiRobotMode()) {
  initMultiRobot(ubit);
  (_a2 = document.getElementById("btn_connect")) == null ? void 0 : _a2.addEventListener("click", () => {
    notif_info("Multi-Robot mode is ON - connect robots from the cards at the top.");
  });
}
gamepad.stage.onOrientationChange = () => {
  if (!gamepad.editMode) {
    gamepad.refreshLayout();
  }
};
var portraitHint = document.getElementById("portrait-hint");
document.querySelector(".settings-dialog #layout").addEventListener("change", (v) => {
  gamepad.setGamepadLayout(v.target.value);
  localStorage.setItem("gamepadLayout", v.target.value);
  document.querySelector(".button-states pre").innerHTML = "No buttons pressed yet";
});
var DEFAULT_LAYOUT_ID = "1";
if (!LAYOUT_OPTIONS.some((o) => o.value === localStorage.getItem("gamepadLayout"))) {
  localStorage.setItem("gamepadLayout", DEFAULT_LAYOUT_ID);
}
gamepad.setGamepadLayout(localStorage.getItem("gamepadLayout"));
document.querySelector(".button-states pre").innerHTML = "No buttons pressed yet";
document.querySelector(".settings-dialog #layout").value = localStorage.getItem("gamepadLayout");
document.querySelector(".settings-dialog #show-touches").addEventListener("change", (v) => {
  gamepad.stage.showTouches = v.target.checked;
  localStorage.setItem("showTouches", v.target.checked);
});
if (localStorage.getItem("showTouches") === null) {
  localStorage.setItem("showTouches", false);
}
gamepad.stage.showTouches = localStorage.getItem("showTouches") == "true";
document.querySelector(".settings-dialog #show-touches").checked = localStorage.getItem("showTouches") == "true";
document.querySelector(".settings-dialog #show-gamepad-alt-text").addEventListener("change", (v) => {
  gamepad.showAltText = v.target.checked;
  localStorage.setItem("showAltText", v.target.checked);
});
if (localStorage.getItem("showAltText") === null) {
  localStorage.setItem("showAltText", false);
}
gamepad.showAltText = localStorage.getItem("showAltText") == "true";
document.querySelector(".settings-dialog #show-gamepad-alt-text").checked = localStorage.getItem("showAltText") == "true";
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
    if (localStorage.getItem("controlLabels") === null) {
      localStorage.setItem("controlLabels", "alias");
    }
    const stored = localStorage.getItem("controlLabels") === "raw" ? "raw" : "alias";
    sel.value = stored;
    apply(stored);
  }
}
document.querySelector(".settings-dialog #enable-haptic").addEventListener("change", (v) => {
  gamepad.enableVibration = v.target.checked;
  localStorage.setItem("enableHaptic", v.target.checked);
});
if (localStorage.getItem("enableHaptic") === null) {
  localStorage.setItem("enableHaptic", true);
}
gamepad.enableVibration = localStorage.getItem("enableHaptic") == "true";
document.querySelector(".settings-dialog #enable-haptic").checked = localStorage.getItem("enableHaptic") == "true";
document.querySelector(".settings-dialog #enable-debug").addEventListener("change", (v) => {
  gamepad.showDebug = v.target.checked;
  if (v.target.checked) {
    document.body.classList.add("debug");
  } else {
    document.body.classList.remove("debug");
  }
  localStorage.setItem("enableDebug", v.target.checked);
});
if (localStorage.getItem("enableDebug") === null) {
  localStorage.setItem("enableDebug", false);
}
gamepad.showDebug = localStorage.getItem("enableDebug") == "true";
if (localStorage.getItem("enableDebug") === "true") {
  document.body.classList.add("debug");
} else {
  document.body.classList.remove("debug");
}
document.querySelector(".settings-dialog #enable-debug").checked = localStorage.getItem("enableDebug") == "true";
document.querySelector("#btn_show_settings").addEventListener("click", () => {
  document.querySelector(".settings-dialog").classList.add("shown");
});
document.querySelector("#btn_hide_settings").addEventListener("click", () => {
  document.querySelector(".settings-dialog").classList.remove("shown");
  gamepad.stage.scheduleFrame();
});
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
var gamepadState = {};
gamepad.onTouchEvent((e) => {
  if (["touchstart", "touchmove"].includes(e.action)) {
    gamepadState[e.id] = { state: true, ...e };
  }
  if (["touchend"].includes(e.action)) {
    gamepadState[e.id] = { state: false, ...e };
  }
  let debugString = "";
  for (const [key, value] of Object.entries(gamepadState)) {
    debugString += `${key}: ${value.state ? "Pressed" : "Not pressed"}`;
    if (value.hasOwnProperty("x")) {
      debugString += ` (x: ${value.x}, y: ${value.y})`;
    }
    debugString += `
`;
  }
  document.querySelector(".button-states pre").innerHTML = debugString;
});
var wireHeld = /* @__PURE__ */ new Set();
function sendControlEvent(controlId, action) {
  const code = CONTROL_CODES[controlId];
  if (!code) {
    return;
  }
  if (ubit.isConnected()) {
    ubit.sendEvent(
      MESEvents.MES_DPAD_CONTROLLER_ID,
      action === "touchstart" ? code.down : code.up
    );
    if (action === "touchstart") {
      wireHeld.add(controlId);
    } else {
      wireHeld.delete(controlId);
    }
  }
}
var externalInput = createExternalInput({
  /* controller event -> BLE */
  emit: (controlId, action) => sendControlEvent(controlId, action),
  /* controller event -> light up the on-screen control (PLAN 2.11) */
  setVisual: (controlId, isDown) => gamepad.setElementActive(controlId, isDown),
  /* stick -> move the on-screen knob for joystick layouts */
  setStick: () => {
  }
});
gamepad.onTouchEvent((e) => {
  if (e.type === "GamepadJoystick") {
    return;
  }
  if (e.action === "touchstart") {
    externalInput.touchDown(e.id);
    return;
  }
  if (e.action !== "touchend") {
    return;
  }
  externalInput.touchUp(e.id);
  if (externalInput.isDown(e.id)) {
    gamepad.setElementActive(e.id, true);
  }
});
start((sample) => {
  externalInput.sample(sample);
  for (const el2 of gamepad.registeredElements) {
    if (el2.type === "GamepadJoystick") {
      gamepad.setJoystickAxes(el2.id, sample.axes.x, sample.axes.y);
    }
  }
  const testEl = document.getElementById("controller-test-input");
  if (testEl) {
    testEl.textContent = lastInputSummary(sample);
  }
  if (sample.pressedLogical && sample.pressedLogical.length > lastPressedCount) {
    rumble(5, 0.5);
  }
  lastPressedCount = sample.pressedLogical ? sample.pressedLogical.length : 0;
});
var lastPressedCount = 0;
onGamepadsChanged((list) => {
  const listEl = document.getElementById("controller-list");
  if (!listEl) {
    return;
  }
  listEl.innerHTML = "";
  if (!list.length) {
    const li = document.createElement("li");
    li.textContent = "No controller detected. Press a button on your controller.";
    listEl.appendChild(li);
    return;
  }
  for (const gp of list) {
    const li = document.createElement("li");
    li.textContent = `${gp.active ? "\u25B6 " : "   "}${gp.id}`;
    if (gp.active) {
      li.classList.add("active");
    }
    listEl.appendChild(li);
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    externalInput.releaseAll();
  }
});
addEventListener("gamepaddisconnected", () => {
  externalInput.releaseAll();
  gamepad.clearExternalState();
});
ubit.onConnect(() => {
  document.body.classList.add("connected");
  setStatus("connected");
  for (const controlId of wireHeld) {
    const code = CONTROL_CODES[controlId];
    if (code) {
      ubit.sendEvent(MESEvents.MES_DPAD_CONTROLLER_ID, code.up);
    }
  }
  wireHeld.clear();
  externalInput.releaseAll();
  stickStates.clear();
});
ubit.onDisconnect(() => {
  document.body.classList.remove("connected");
  setStatus("disconnected");
});
var stickStates = /* @__PURE__ */ new Map();
function stickStateFor(id) {
  let s = stickStates.get(id);
  if (!s) {
    s = { sector: null, pending: null, pendingCount: 0 };
    stickStates.set(id, s);
  }
  return s;
}
function touchStickPress(controlId) {
  if (externalInput && typeof externalInput.touchDown === "function") {
    externalInput.touchDown(controlId);
  } else {
    const code = CONTROL_CODES[controlId];
    if (code && ubit.isConnected()) {
      ubit.sendEvent(MESEvents.MES_DPAD_CONTROLLER_ID, code.down);
    }
  }
}
function touchStickRelease(controlId) {
  if (externalInput && typeof externalInput.touchUp === "function") {
    externalInput.touchUp(controlId);
  } else {
    const code = CONTROL_CODES[controlId];
    if (code && ubit.isConnected()) {
      ubit.sendEvent(MESEvents.MES_DPAD_CONTROLLER_ID, code.up);
    }
  }
}
function touchStickSendSector(newSector, oldSector) {
  if (!ubit.isConnected()) {
    return;
  }
  const oldControls = oldSector ? getDirectionControls(oldSector) : [];
  const newControls = newSector ? getDirectionControls(newSector) : [];
  for (const controlId of oldControls) {
    if (!newControls.includes(controlId)) {
      touchStickRelease(controlId);
    }
  }
  for (const controlId of newControls) {
    touchStickPress(controlId);
  }
}
gamepad.onTouchEvent((e) => {
  if (e.type !== "GamepadJoystick") {
    return;
  }
  if (e.action !== "touchmove" && e.action !== "touchend") {
    return;
  }
  const stick = stickStateFor(e.id);
  if (e.action === "touchend") {
    touchStickSendSector(null, stick.sector);
    stick.sector = null;
    stick.pending = null;
    stick.pendingCount = 0;
    return;
  }
  const nx = (typeof e.x === "number" ? e.x : 0) / 100;
  const ny = -(typeof e.y === "number" ? e.y : 0) / 100;
  const dir = directionOf(nx, ny, 0.3);
  if (dir === stick.sector) {
    stick.pending = null;
    stick.pendingCount = 0;
    return;
  }
  if (dir === stick.pending) {
    stick.pendingCount++;
  } else {
    stick.pending = dir;
    stick.pendingCount = 1;
  }
  if (stick.pendingCount >= 2 || dir === null) {
    const old = stick.sector;
    stick.sector = dir;
    stick.pending = null;
    stick.pendingCount = 0;
    touchStickSendSector(dir, old);
  }
});
function bindToggle(id, storageKey, apply, defaultValue) {
  const el2 = document.querySelector(`.settings-dialog #${id}`);
  if (!el2) {
    return;
  }
  if (localStorage.getItem(storageKey) === null) {
    localStorage.setItem(storageKey, defaultValue);
  }
  el2.checked = localStorage.getItem(storageKey) == "true";
  apply(el2.checked);
  el2.addEventListener("change", (v) => {
    localStorage.setItem(storageKey, v.target.checked);
    apply(v.target.checked);
  });
}
bindToggle(
  "enable-controller-rumble",
  "controllerRumble",
  (v) => setRumbleEnabled(v),
  "false"
);
bindToggle(
  "enable-controller-nintendo",
  "controllerNintendoSwap",
  (v) => setNintendoSwap(v),
  "false"
);
{
  const slider = document.querySelector(".settings-dialog #controller-deadzone");
  const label = document.querySelector(".settings-dialog #controller-deadzone-value");
  if (slider && label) {
    const dz = getDeadzone();
    slider.value = Math.round(dz * 100);
    label.textContent = `${Math.round(dz * 100)}%`;
    slider.addEventListener("input", (v) => {
      const pct = Number(v.target.value);
      setDeadzone(pct / 100);
      label.textContent = `${pct}%`;
    });
  }
}
document.querySelector(".settings-dialog form").addEventListener("submit", (e) => {
  e.preventDefault();
});
{
  const table = document.querySelector(".settings-dialog #remap-table");
  if (table) {
    let capturingRow = null;
    const makeButton = (text) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = text;
      b.classList.add("rebind-button");
      return b;
    };
    const render = () => {
      table.innerHTML = "";
      const targetEl = document.getElementById("bindings-target");
      if (targetEl) {
        const label = getProfileTargetLabel();
        targetEl.textContent = label ? `Editing: ${label}` : "";
        targetEl.hidden = !label;
      }
      for (const controlId of CONTROL_IDS) {
        const tr = document.createElement("tr");
        const tdControl = document.createElement("td");
        tdControl.textContent = controlLabel(controlId);
        tr.appendChild(tdControl);
        const tdPhysical = document.createElement("td");
        const physical = getEditableButtonForControl(controlId);
        tdPhysical.textContent = physical === null ? "(unbound)" : physicalLabel(physical);
        if (capturingRow === controlId) {
          tdPhysical.textContent = "press a pad button\u2026";
          tdPhysical.classList.add("capturing");
        } else {
          tdPhysical.classList.remove("capturing");
        }
        tr.appendChild(tdPhysical);
        const tdAction = document.createElement("td");
        const btn = makeButton("Rebind");
        btn.addEventListener("click", () => {
          capturingRow = controlId;
          externalInput.beginCapture((idx) => {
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
    onChange(() => render());
    document.addEventListener("controller-bit:topic", (e) => {
      if (e.detail === "bindings") {
        render();
      }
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
          chip.textContent = ALIAS_BY_CONTROL[controlId] || controlId;
          chip.title = `micro:bit ${controlId}`;
          chip.classList.add("dir-chip");
          if (active.includes(controlId)) {
            chip.classList.add("on");
          }
          chip.addEventListener("click", () => {
            const cur = getDirectionControls(sector);
            if (cur.includes(controlId)) {
              if (cur.length > 1) {
                setDirectionControls(sector, cur.filter((c) => c !== controlId));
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
    onChange(render);
  }
}
{
  let setEditing = function(on) {
    document.body.classList.toggle("editing", on);
    gamepad.editMode = on;
    gamepad.stage.canvas.style.touchAction = on ? "none" : "";
    if (!on) {
      selectedId = null;
    }
    bar.classList.toggle("shown", on);
  };
  const editBtn = document.getElementById("btn_edit_layout");
  const bar = document.getElementById("layout-editor-bar");
  const addSelect = document.getElementById("editor-add-control");
  const removeBtn = document.getElementById("editor-remove");
  const resetBtn = document.getElementById("editor-reset");
  const doneBtn = document.getElementById("editor-done");
  let selectedId = null;
  editBtn.addEventListener("click", () => {
    document.querySelector(".settings-dialog").classList.remove("shown");
    setEditing(true);
  });
  doneBtn.addEventListener("click", () => setEditing(false));
  removeBtn.addEventListener("click", () => {
    if (!selectedId) {
      return;
    }
    if (gamepad.registeredElements.length <= 1) {
      return;
    }
    setElementOverride(gamepad.currentOrientationKey, selectedId, { removed: true });
    gamepad.refreshLayout();
    selectedId = null;
  });
  resetBtn.addEventListener("click", () => {
    clearLayout(gamepad.currentLayoutId);
    clearLayout(gamepad.currentLayoutId + ":p");
    gamepad.refreshLayout();
    selectedId = null;
  });
  addSelect.addEventListener("change", () => {
    const kind = addSelect.value;
    if (!kind) {
      return;
    }
    const isStick = kind === "joystick";
    const id = isStick ? "stick" : kind;
    const exists = gamepad.registeredElements.some((el2) => el2.id === id);
    if (exists) {
      notif_warn(`A control "${id}" is already on this layout.`);
      addSelect.value = "";
      return;
    }
    setElementOverride(gamepad.currentOrientationKey, `add:${id}:${Date.now()}`, { x: 0, y: 0, scale: 1, add: isStick ? "joystick" : "button", control: id });
    gamepad.refreshLayout();
    addSelect.value = "";
  });
  const canvas = gamepad.stage.canvas;
  let dragging = null;
  const toVirtual = (clientX, clientY) => {
    const rect = canvas.getBoundingClientRect();
    const sy = canvas.height / rect.height;
    const cx = (clientX - rect.left) * sy;
    const cy = (clientY - rect.top) * sy;
    return { fx: cx / canvas.height - 0.5, fy: cy / canvas.height - 0.5 };
  };
  canvas.addEventListener("pointerdown", (e) => {
    if (!gamepad.editMode) {
      return;
    }
    e.preventDefault();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (err) {
    }
    const target = gamepad.stage.getTarget(e.clientX, e.clientY);
    selectedId = target ? target.id : null;
    if (target) {
      dragging = {
        id: target.id,
        startFx: toVirtual(e.clientX, e.clientY).fx,
        startFy: toVirtual(e.clientX, e.clientY).fy,
        origX: target.x,
        origY: target.y
      };
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!gamepad.editMode || !dragging) {
      return;
    }
    e.preventDefault();
    const p = toVirtual(e.clientX, e.clientY);
    const bounds = virtualBounds(canvas.width, canvas.height);
    const nx = clampVirtual(dragging.origX + (p.fx - dragging.startFx) * 100, bounds);
    const ny = clampVirtual(dragging.origY + (p.fy - dragging.startFy) * 100, bounds);
    dragging.curX = nx;
    dragging.curY = ny;
  });
  const endDrag = () => {
    if (!dragging) {
      return;
    }
    if (typeof dragging.curX === "number") {
      setElementOverride(
        gamepad.currentOrientationKey,
        dragging.id,
        { x: dragging.curX, y: dragging.curY }
      );
      gamepad.refreshLayout();
    }
    dragging = null;
  };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
}
{
  const helperBtn = document.getElementById("btn_connect_helper");
  const dismissBtn = document.getElementById("helper-dismiss");
  const dismissKey = "helperDismissed";
  if (dismissBtn) {
    dismissBtn.addEventListener("click", () => {
      document.body.classList.remove("disconnected-help");
      try {
        sessionStorage.setItem(dismissKey, "true");
      } catch (e) {
      }
    });
    try {
      if (sessionStorage.getItem(dismissKey) === "true") {
        document.body.classList.remove("disconnected-help");
      }
    } catch (e) {
    }
  }
  if (helperBtn) {
    helperBtn.addEventListener("click", () => document.getElementById("btn_connect").click());
  }
}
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
        if (playersEl) {
          playersEl.innerHTML = "";
        }
        teardownMultiRobot();
        notif_info("Multi-Robot mode OFF.");
      }
    });
    const onAtBoot = isMultiRobotMode();
    document.getElementById("robot-bar").hidden = !onAtBoot;
    document.getElementById("robot-grid").hidden = !onAtBoot;
  }
}
