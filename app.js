// src/js/notification.js
var waiting_timer = void 0;
var notif_queue = [];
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

// src/js/uBit.js
var UART_SERVICE_UUID = "6e400001-b5a3-f393-e0a9-e50e24dcca9e";
var UART_TX_CHARACTERISTIC_UUID = "6e400002-b5a3-f393-e0a9-e50e24dcca9e";
var UART_RX_CHARACTERISTIC_UUID = "6e400003-b5a3-f393-e0a9-e50e24dcca9e";
var EVENT_SERVICE_UUID = "e95d93af-251d-470a-a062-fa1922dfa9a8";
var CLIENTEVENT_CHARACTERISTIC_UUID = "e95d5404-251d-470a-a062-fa1922dfa9a8";
var MESEvents = {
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
var BluetoothService = class _BluetoothService {
  static gattEventQueue = [];
  SERVICE_UUID = null;
  static doGattEvent() {
    if (_BluetoothService.gattEventQueue.length === 0) {
      return;
    }
    const job = _BluetoothService.gattEventQueue.shift();
    Promise.resolve().then(job).catch((e) => console.debug("GATT write dropped:", e && e.message));
  }
  /* Drop everything queued - called when the device disconnects, so a
   * dead characteristic never replays stale button states on reconnect. */
  static flushGattEventQueue() {
    _BluetoothService.gattEventQueue.length = 0;
  }
};
var EventService = class _EventService extends BluetoothService {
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
    BluetoothService.gattEventQueue.push(() => {
      this.ubitEvent.writeValue(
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
var UartService = class _UartService extends BluetoothService {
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
    for (let i2 = 0; i2 < this.handlers.length; i2++) {
      this.handlers[i2]();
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
    await uartTxCharacteristic.startNotifications();
    await uartTxCharacteristic.addEventListener("characteristicvaluechanged", (e) => {
      this.#onUartTx(e);
    });
    let uartRxCharacteristic = await service.getCharacteristic(UART_RX_CHARACTERISTIC_UUID);
    return new _UartService(service, uartTxCharacteristic, uartRxCharacteristic);
  }
};
var uBitBLE = class {
  eventService;
  eventServiceAvailable = false;
  uartService;
  uartServiceAvailable = false;
  uartTxHandlers = [];
  device;
  constructor() {
    this.onConnectCallback = [];
    this.onDisconnectCallback = [];
    this.pushInterval = setInterval(BluetoothService.doGattEvent, 40);
  }
  #onDisconnect(e) {
    console.debug("Device disconnected", e);
    BluetoothService.flushGattEventQueue();
    for (let i2 = 0; i2 < this.onDisconnectCallback.length; i2++) {
      this.onDisconnectCallback[i2]();
    }
  }
  #onConnect() {
    console.debug("Device connected");
    for (let i2 = 0; i2 < this.onConnectCallback.length; i2++) {
      this.onConnectCallback[i2]();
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
  async searchDevice() {
    this.device = await navigator.bluetooth.requestDevice({
      filters: [{ namePrefix: "BBC micro:bit" }],
      optionalServices: [EVENT_SERVICE_UUID, UART_SERVICE_UUID]
    });
    this.device.addEventListener("gattserverdisconnected", (e) => this.#onDisconnect(e));
    console.log("Connected to new device", this.device.name, this.device.id);
    console.debug("Connection to GATT server...");
    const server = await this.device.gatt.connect();
    this.#onConnect();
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
      for (let i2 = 0; i2 < this.uartTxHandlers.length; i2++) {
        this.uartService.onUartTx(this.uartTxHandlers[i2]);
      }
      this.uartServiceAvailable = true;
    } catch (e) {
      this.uartServiceAvailable = false;
      console.debug("Could not get UartService", e);
      notif_info("Connected device's firmware does not support bluetooth UartService, joysticks won't work.");
    }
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

// src/js/layouts.js
var LAYOUTS = {
  "1": [
    { kind: "square", id: "filler1", x: 40, y: 0, alignX: "left", alignY: "center" },
    { kind: "button", id: "C", x: 20, y: 0, alignX: "left", alignY: "center", shape: "square", keyboardButton: "ArrowLeft", altText: "\u25C0", altTextAlign: "right" },
    { kind: "button", id: "D", x: 60, y: 0, alignX: "left", alignY: "center", shape: "square", keyboardButton: "ArrowRight", altText: "\u25B6", altTextAlign: "left" },
    { kind: "button", id: "A", x: 40, y: -20, alignX: "left", alignY: "center", shape: "square", keyboardButton: "ArrowUp", altText: "\u25B2", altTextAlign: "bottom" },
    { kind: "button", id: "B", x: 40, y: 20, alignX: "left", alignY: "center", shape: "square", keyboardButton: "ArrowDown", altText: "\u25BC", altTextAlign: "top" },
    { kind: "button", id: "3", x: 20, y: 0, alignX: "right", alignY: "center", shape: "round", keyboardButton: "3", altText: "3", altTextAlign: "left" },
    { kind: "button", id: "4", x: 60, y: 0, alignX: "right", alignY: "center", shape: "round", keyboardButton: "4", altText: "4", altTextAlign: "right" },
    { kind: "button", id: "1", x: 40, y: -20, alignX: "right", alignY: "center", shape: "round", keyboardButton: "1", altText: "1", altTextAlign: "bottom" },
    { kind: "button", id: "2", x: 40, y: 20, alignX: "right", alignY: "center", shape: "round", keyboardButton: "2", altText: "2", altTextAlign: "top" }
  ],
  "2": [
    { kind: "square", id: "filler2", x: 40, y: 0, alignX: "right", alignY: "center" },
    { kind: "square", id: "filler1", x: 40, y: 0, alignX: "left", alignY: "center" },
    { kind: "button", id: "C", x: 20, y: 0, alignX: "left", alignY: "center", shape: "square", keyboardButton: "ArrowLeft", altText: "\u25C0", altTextAlign: "right" },
    { kind: "button", id: "D", x: 60, y: 0, alignX: "left", alignY: "center", shape: "square", keyboardButton: "ArrowRight", altText: "\u25B6", altTextAlign: "left" },
    { kind: "button", id: "A", x: 40, y: -20, alignX: "left", alignY: "center", shape: "square", keyboardButton: "ArrowUp", altText: "\u25B2", altTextAlign: "bottom" },
    { kind: "button", id: "B", x: 40, y: 20, alignX: "left", alignY: "center", shape: "square", keyboardButton: "ArrowDown", altText: "\u25BC", altTextAlign: "top" },
    { kind: "button", id: "3", x: 20, y: 0, alignX: "right", alignY: "center", shape: "square", keyboardButton: "3" },
    { kind: "button", id: "4", x: 60, y: 0, alignX: "right", alignY: "center", shape: "square", keyboardButton: "4" },
    { kind: "button", id: "1", x: 40, y: -20, alignX: "right", alignY: "center", shape: "square", keyboardButton: "1" },
    { kind: "button", id: "2", x: 40, y: 20, alignX: "right", alignY: "center", shape: "square", keyboardButton: "2" }
  ],
  "4": [
    { kind: "joystick", id: "stick", x: 40, y: 0, alignX: "left", alignY: "center" },
    { kind: "button", id: "3", x: 20, y: 0, alignX: "right", alignY: "center", shape: "round", keyboardButton: "3", altText: "3", altTextAlign: "left" },
    { kind: "button", id: "4", x: 60, y: 0, alignX: "right", alignY: "center", shape: "round", keyboardButton: "4", altText: "4", altTextAlign: "right" },
    { kind: "button", id: "1", x: 40, y: -20, alignX: "right", alignY: "center", shape: "round", keyboardButton: "1", altText: "1", altTextAlign: "bottom" },
    { kind: "button", id: "2", x: 40, y: 20, alignX: "right", alignY: "center", shape: "round", keyboardButton: "2", altText: "2", altTextAlign: "top" }
  ],
  "9": [
    { kind: "joystick", id: "left", x: 40, y: 0, alignX: "left", alignY: "center", lockX: true, bindUp: "ArrowUp", bindDown: "ArrowDown" },
    { kind: "joystick", id: "right", x: 40, y: 0, alignX: "right", alignY: "center", lockY: true, bindLeft: "ArrowLeft", bindRight: "ArrowRight" }
  ]
};
var LAYOUTS_PORTRAIT = {
  "1": [
    { kind: "button", id: "3", x: 0, y: -42, alignX: "center", alignY: "center", shape: "round", keyboardButton: "3", altText: "3", altTextAlign: "bottom" },
    { kind: "button", id: "1", x: -18, y: -32, alignX: "center", alignY: "center", shape: "round", keyboardButton: "1", altText: "1", altTextAlign: "bottom" },
    { kind: "button", id: "4", x: 18, y: -32, alignX: "center", alignY: "center", shape: "round", keyboardButton: "4", altText: "4", altTextAlign: "bottom" },
    { kind: "button", id: "2", x: 0, y: -22, alignX: "center", alignY: "center", shape: "round", keyboardButton: "2", altText: "2", altTextAlign: "bottom" },
    { kind: "button", id: "A", x: 0, y: 8, alignX: "center", alignY: "center", shape: "square", keyboardButton: "ArrowUp", altText: "\u25B2", altTextAlign: "bottom" },
    { kind: "button", id: "B", x: 0, y: 34, alignX: "center", alignY: "center", shape: "square", keyboardButton: "ArrowDown", altText: "\u25BC", altTextAlign: "top" },
    { kind: "button", id: "C", x: -24, y: 21, alignX: "center", alignY: "center", shape: "square", keyboardButton: "ArrowLeft", altText: "\u25C0", altTextAlign: "right" },
    { kind: "button", id: "D", x: 24, y: 21, alignX: "center", alignY: "center", shape: "square", keyboardButton: "ArrowRight", altText: "\u25B6", altTextAlign: "left" }
  ],
  "2": [
    { kind: "button", id: "3", x: 0, y: -42, alignX: "center", alignY: "center", shape: "square", keyboardButton: "3" },
    { kind: "button", id: "1", x: -18, y: -32, alignX: "center", alignY: "center", shape: "square", keyboardButton: "1" },
    { kind: "button", id: "4", x: 18, y: -32, alignX: "center", alignY: "center", shape: "square", keyboardButton: "4" },
    { kind: "button", id: "2", x: 0, y: -22, alignX: "center", alignY: "center", shape: "square", keyboardButton: "2" },
    { kind: "button", id: "A", x: 0, y: 8, alignX: "center", alignY: "center", shape: "square", keyboardButton: "ArrowUp", altText: "\u25B2", altTextAlign: "bottom" },
    { kind: "button", id: "B", x: 0, y: 34, alignX: "center", alignY: "center", shape: "square", keyboardButton: "ArrowDown", altText: "\u25BC", altTextAlign: "top" },
    { kind: "button", id: "C", x: -24, y: 21, alignX: "center", alignY: "center", shape: "square", keyboardButton: "ArrowLeft", altText: "\u25C0", altTextAlign: "right" },
    { kind: "button", id: "D", x: 24, y: 21, alignX: "center", alignY: "center", shape: "square", keyboardButton: "ArrowRight", altText: "\u25B6", altTextAlign: "left" }
  ],
  "4": [
    { kind: "joystick", id: "stick", x: -28, y: 24, alignX: "center", alignY: "center" },
    { kind: "button", id: "1", x: 20, y: -32, alignX: "center", alignY: "center", shape: "round", keyboardButton: "1", altText: "1", altTextAlign: "bottom" },
    { kind: "button", id: "2", x: 20, y: 0, alignX: "center", alignY: "center", shape: "round", keyboardButton: "2", altText: "2", altTextAlign: "top" },
    { kind: "button", id: "3", x: 2, y: -16, alignX: "center", alignY: "center", shape: "round", keyboardButton: "3", altText: "3", altTextAlign: "left" },
    { kind: "button", id: "4", x: 20, y: -16, alignX: "center", alignY: "center", shape: "round", keyboardButton: "4", altText: "4", altTextAlign: "right" }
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
    this._idleTimer = null;
    const frame = () => {
      this._rafId = null;
      try {
        if (document.hidden) {
          this.scheduleIdle();
          return;
        }
        const busy = this._activeCount > 0 || this.onKnobProbe && this.onKnobProbe();
        this.drawElements();
        if (busy) {
          this.scheduleFrame();
        } else {
          this.scheduleIdle();
        }
      } catch (e) {
        console.error("repaint loop error:", e);
        this.scheduleIdle();
      }
    };
    this._frame = frame;
    this.scheduleFrame();
  }
  /* Next vsync frame (drawing cadence while anything animates). */
  scheduleFrame() {
    if (this._rafId !== null) {
      return;
    }
    clearTimeout(this._idleTimer);
    this._idleTimer = null;
    this._rafId = requestAnimationFrame(() => this._frame());
  }
  /* Low-frequency tick when nothing is animating. */
  scheduleIdle() {
    if (this._idleTimer !== null || this._rafId !== null) {
      return;
    }
    this._idleTimer = setTimeout(() => {
      this._idleTimer = null;
      this._frame();
    }, document.hidden ? 500 : 250);
  }
  /* Called by TouchElement/external-input state changes: bump the activity
   * count AND kick an immediate frame so a press paints on the next vsync
   * instead of waiting out a pending idle timer (up to 250 ms - the
   * reported "pressed animation doesn't follow the action"). */
  notifyActivity(delta) {
    this._activeCount = Math.max(0, this._activeCount + delta);
    if (this._activeCount > 0) {
      this.scheduleFrame();
    }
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
    for (let i2 = 0; i2 < this.#elements.length; i2++) {
      if (this.#elements[i2] instanceof TouchElement && this.#elements[i2].collides(this.#ctx, x, y)) {
        return this.#elements[i2];
      }
    }
  }
  /* Redraws all elements of the stage on the screen.
   * Per-element try/catch: one broken element must never blank the whole
   * gamepad or kill the repaint chain (the v2.0.5 lesson). */
  drawElements() {
    this.#ctx.clearRect(0, 0, this.#width * this.#dpi, this.#height * this.#dpi);
    for (let i2 = 0; i2 < this.#elements.length; i2++) {
      try {
        this.#elements[i2].draw(this.#ctx);
      } catch (e) {
        console.error("control draw failed:", this.#elements[i2].id, e);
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
    for (let i2 = 0; i2 < ids.length; i2++) {
      const touch = this.touches[ids[i2]];
      const color = colors[i2 % colors.length];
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
    for (let i2 = 0; i2 < this.#elements.length; i2++) {
      if (id === this.#elements[i2].id) {
        this.#elements.splice(i2, 1);
        return;
      }
    }
  }
  /* Wipe all elements from the stage */
  removeAllElements() {
    this.#elements.splice(0, this.#elements.length);
  }
};
function canvasPalette(ctx) {
  const host = ctx.canvas.parentElement || document.documentElement;
  const cs = getComputedStyle(host);
  const v = (name, fb) => cs.getPropertyValue(name).trim() || fb;
  return {
    idle: v("--idle-fill", "rgba(255,255,255,0.07)"),
    active: v("--press-fill", "rgba(255,255,255,0.14)"),
    idleStroke: v("--hairline", "rgba(255,255,255,0.08)"),
    label: v("--fg-z2", "#e6e9ee"),
    alt: v("--fg-base", "#9aa1ad")
  };
}
var Element = class {
  gamepad;
  id;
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
      x: 0,
      y: 0,
      alignX: null,
      alignY: null
    }, opts);
    this.id = _opts.id;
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
  /* Get the x-axis scaling factor (currently unused, only the y scaling factor is in use) */
  getScaleX(ctx) {
    return ctx.canvas.width / 100;
  }
  /* Get the y-axis scaling factor */
  getScaleY(ctx) {
    return ctx.canvas.height / 100;
  }
  /* Get the canvas x position of this element, adjusted from the virtual canvas coordinates */
  getX(ctx) {
    let x = this.x * this.getScaleY(ctx);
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
    let y = this.y * this.getScaleY(ctx);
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
    let w = this.getScaleY(ctx) * 20 * this.scale;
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
    this.pressAnim = this.pressAnim === void 0 ? 0 : this.pressAnim;
    const target = this.isActive ? 1 : 0;
    const step = 0.25;
    this.pressAnim += (target - this.pressAnim) * step;
    if (Math.abs(target - this.pressAnim) < 0.01) {
      this.pressAnim = target;
    }
    const press = this.pressAnim;
    const r = this.getScaleY(ctx) * 10 * this.scale * (1 - 0.07 * press);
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
    ctx.strokeStyle = press > 0.05 ? p.active : p.idleStroke;
    ctx.stroke(this.path);
    ctx.font = `500 ${Math.max(14, Math.floor(r * 0.9))}px 'Kufam', monospace`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.fillStyle = p.label;
    ctx.fillText(this.id, this.getX(ctx), this.getY(ctx));
    if (this.altText !== null && this.gamepad.showAltText) {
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
    this.pressAnim = this.pressAnim === void 0 ? 0 : this.pressAnim;
    const target = this.isActive ? 1 : 0;
    this.pressAnim += (target - this.pressAnim) * 0.25;
    if (Math.abs(target - this.pressAnim) < 0.01) {
      this.pressAnim = target;
    }
    this.cR = this.getScaleY(ctx) * 25 * this.scale * (1 - 0.05 * this.pressAnim);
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
    ctx.arc(this.cX + this.mouseX, this.cY - this.mouseY, this.getScaleY(ctx) * 15 * this.scale, 0, 4 * Math.PI, true);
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
  enableVibration = true;
  constructor() {
    this.stage = new CanvasStage("GamePad", document.querySelector(".gamepad-wrapper"));
    this.stage.onKnobProbe = () => this._knobsMoving();
    this.addEventListeners();
  }
  /* Any joystick whose knob is not centred? */
  /* Anything animating? Joystick knobs mid-move OR button press eases
   * mid-flight (pressAnim in (0,1)) - keeps the rAF cadence until the
   * ease settles, then the loop drops back to idle. */
  _knobsMoving() {
    for (const el of this.registeredElements) {
      if (el instanceof GamepadJoystick && (el.mouseX !== 0 || el.mouseY !== 0)) {
        return true;
      }
      if (el.pressAnim !== void 0 && el.pressAnim > 0 && el.pressAnim < 1) {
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
      this.stage.canvas.addEventListener(ev[e], (e2) => this.handleTouchEvent(e2), false);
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
    for (let i2 = 0; i2 < e.changedTouches.length; i2++) {
      let touch = e.changedTouches[i2];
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
      case "cancel":
        if (this.#touches[gtEvent.touchId].hasOwnProperty("target") && this.#touches[gtEvent.touchId].target != null) {
          this.#touches[gtEvent.touchId].target.setActive(gtEvent);
        }
        delete this.#touches[gtEvent.touchId];
        break;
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
      for (const [i2, t] of Object.entries(this.#touches)) {
        s += `[${i2}] `;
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
    for (let i2 = 0; i2 < this.#touchEventCallbacks.length; i2++) {
      this.#touchEventCallbacks[i2](e);
    }
  }
  /* Register a method as a callback for gamepad touch events */
  onTouchEvent(callback) {
    this.#touchEventCallbacks.push(callback);
  }
  /* Add a list of elements to the gamepad stage */
  addElements(elements) {
    for (let i2 = 0; i2 < elements.length; i2++) {
      elements[i2].gamepad = this;
      this.stage.addElement(elements[i2]);
      this.registeredElements.push(elements[i2]);
    }
  }
  /* Remove a list of elements from the gamepad stage by id */
  removeElementsById(elementIds) {
    for (let i2 = 0; i2 < elementIds.length; i2++) {
      this.stage.removeElementById(elementIds[i2]);
      const at = this.registeredElements.findIndex((e) => e.id === elementIds[i2]);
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
   * The redraw loop picks it up (fast cadence while active). */
  setElementActive(id, isActive) {
    const element = this.#findElement(id);
    if (!element) {
      return;
    }
    if (element.isActive !== isActive) {
      element.isActive = isActive;
      this.notifyActivity(isActive ? 1 : -1);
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
    this.scheduleFrame();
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

// src/js/bindings.js
var CONTROL_CODES = {
  "A": { down: 1, up: 2 },
  "B": { down: 3, up: 4 },
  "C": { down: 5, up: 6 },
  "D": { down: 7, up: 8 },
  "1": { down: 9, up: 10 },
  "2": { down: 11, up: 12 },
  "3": { down: 13, up: 14 },
  "4": { down: 15, up: 16 }
};
var CONTROL_IDS = Object.keys(CONTROL_CODES);
var DEFAULT_BUTTON_MAP = {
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
  "7": "4"
  // pad RT              -> micro:bit 4
};
var DEFAULT_DIRECTION_MAP = {
  "up": ["A"],
  "down": ["B"],
  "left": ["C"],
  "right": ["D"],
  "upleft": ["A", "C"],
  "upright": ["A", "D"],
  "downleft": ["B", "C"],
  "downright": ["B", "D"]
};
var DIRECTION_ROWS = Object.keys(DEFAULT_DIRECTION_MAP);
var STORAGE_KEY = "controllerBindingsV2";
var state = null;
var listeners = [];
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
          buttons: Object.assign({}, DEFAULT_BUTTON_MAP, parsed.buttons),
          directions: Object.assign({}, DEFAULT_DIRECTION_MAP, parsed.directions)
        };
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
function getControlForButton(physicalIdx) {
  return load().buttons[String(physicalIdx)] || null;
}
function getButtonForControl(controlId) {
  const { buttons } = load();
  for (const [idxStr, ctrl] of Object.entries(buttons)) {
    if (ctrl === controlId) {
      return Number(idxStr);
    }
  }
  return null;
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
function activeGamepad() {
  if (state2.activeIndex === null) {
    return null;
  }
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  return pads[state2.activeIndex] || null;
}
function connectedList() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const out = [];
  for (const p of pads) {
    if (p) {
      out.push({ index: p.index, id: p.id, active: p.index === state2.activeIndex });
    }
  }
  return out;
}
function onGamepadsChanged(cb) {
  state2.onGamepadsChanged = cb;
}
function chooseActive() {
  if (state2.activeIndex !== null) {
    return;
  }
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of pads) {
    if (p) {
      state2.activeIndex = p.index;
      break;
    }
  }
  if (state2.activeIndex !== null && state2.onGamepadsChanged) {
    state2.onGamepadsChanged(connectedList());
  }
}
function handleConnect(e) {
  state2.gamepads[e.gamepad.index] = { id: e.gamepad.id, connected: true };
  chooseActive();
  if (state2.onGamepadsChanged) {
    state2.onGamepadsChanged(connectedList());
  }
}
function handleDisconnect(e) {
  delete state2.gamepads[e.gamepad.index];
  if (e.gamepad.index === state2.activeIndex) {
    state2.activeIndex = null;
    state2.lastDirection = null;
    state2.pendingDirection = null;
    state2.pendingCount = 0;
    state2.lastButtons = {};
    chooseActive();
  }
  if (state2.onGamepadsChanged) {
    state2.onGamepadsChanged(connectedList());
  }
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
function poll() {
  if (!state2.running) {
    return;
  }
  if (state2.activeIndex === null) {
    chooseActive();
  }
  const pad = activeGamepad();
  if (pad) {
    const dz = getDeadzone();
    const nintendo = getNintendoSwap();
    const pressed = [];
    for (let i2 = 0; i2 < pad.buttons.length; i2++) {
      const isDown = pad.buttons[i2] && (pad.buttons[i2].pressed || pad.buttons[i2].value > 0.5);
      const logical = swappedIndex(i2, nintendo);
      state2.lastButtons[logical] = isDown || state2.lastButtons[logical] || false;
      if (isDown) {
        pressed.push(logical);
      }
    }
    const physicalDown = {};
    for (let i2 = 0; i2 < pad.buttons.length; i2++) {
      physicalDown[i2] = !!(pad.buttons[i2] && (pad.buttons[i2].pressed || pad.buttons[i2].value > 0.5));
    }
    const ax = pad.axes && pad.axes.length > 1 ? pad.axes[0] : 0;
    const ay = pad.axes && pad.axes.length > 1 ? pad.axes[1] : 0;
    const dir = directionOf(ax, ay, dz);
    if (dir !== state2.lastDirection) {
      if (dir === state2.pendingDirection) {
        state2.pendingCount++;
      } else {
        state2.pendingDirection = dir;
        state2.pendingCount = 1;
      }
      if (state2.pendingCount >= 2 || dir === null) {
        state2.lastDirection = dir;
        state2.pendingDirection = null;
        state2.pendingCount = 0;
      }
    } else {
      state2.pendingDirection = null;
      state2.pendingCount = 0;
    }
    if (state2.onSample) {
      state2.onSample({
        pad,
        deadzone: dz,
        physicalDown,
        pressedLogical: pressed,
        direction: state2.lastDirection,
        rawDirection: dir,
        axes: { x: ax, y: ay }
      });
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
  if (state2.onGamepadsChanged) {
    state2.onGamepadsChanged(connectedList());
  }
  return true;
}
function lastInputSummary(sample) {
  if (!sample) {
    return "\u2014";
  }
  const downs = Object.entries(sample.physicalDown || {}).filter(([, d]) => d).map(([i2]) => buttonLabel(Number(i2)));
  const dir = sample.rawDirection ? `stick ${sample.rawDirection}` : null;
  const parts = [...downs, dir].filter(Boolean);
  return parts.length ? parts.join(" + ") : "\u2014";
}

// src/js/external-input.js
function createExternalInput({ emit, setVisual, setStick }) {
  const held = /* @__PURE__ */ new Set();
  let currentSector = null;
  let lastPhysicalDown = {};
  let captureMode = false;
  let captureCallback = null;
  function fire(controlId, action) {
    if (action === "touchstart") {
      held.add(controlId);
    } else {
      held.delete(controlId);
    }
    emit(controlId, action);
    if (setVisual) {
      setVisual(controlId, action === "touchstart");
    }
  }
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
      const controlId = getControlForButton(Number(idx));
      if (!controlId) {
        continue;
      }
      fire(controlId, now ? "touchstart" : "touchend");
    }
    lastPhysicalDown = Object.assign({}, physicalDown);
  }
  function handleStick(sample) {
    const newSector = sample.direction;
    if (newSector === currentSector) {
      return;
    }
    const oldControls = getDirectionControls(currentSector);
    const newControls = getDirectionControls(newSector);
    for (const id of oldControls) {
      if (!newControls.includes(id)) {
        fire(id, "touchend");
      }
    }
    for (const id of newControls) {
      if (!oldControls.includes(id)) {
        fire(id, "touchstart");
      }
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
      for (const id of [...held]) {
        fire(id, "touchend");
      }
      if (currentSector) {
        for (const id of getDirectionControls(currentSector)) {
          fire(id, "touchend");
        }
        currentSector = null;
      }
      lastPhysicalDown = {};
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
      return [...held];
    }
  };
}

// src/js/ubitface.js
var FACE_SIZE = 5;
var IDLE_PATTERN = [
  [1, 0, 0, 0, 1],
  [1, 0, 0, 0, 1],
  [0, 0, 1, 0, 0],
  [0, 1, 0, 1, 0],
  [0, 0, 0, 0, 0]
];
var PULSE_PATTERN = [
  [0, 0, 1, 0, 0],
  [0, 0, 1, 0, 0],
  [0, 0, 1, 0, 0],
  [0, 0, 1, 0, 0],
  [0, 0, 1, 0, 0]
];
var STATE_PATTERN = {
  disconnected: [
    [0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0],
    [1, 0, 0, 0, 0]
  ],
  connected: [
    [0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0],
    [1, 1, 0, 0, 0],
    [1, 1, 0, 0, 0]
  ]
};
function createUbitFace(document2) {
  const root = document2.createElement("div");
  root.className = "ubit-face idle";
  const dots = [];
  for (let i2 = 0; i2 < FACE_SIZE * FACE_SIZE; i2++) {
    const d = document2.createElement("span");
    d.className = "ubit-dot";
    root.appendChild(d);
    dots.push(d);
  }
  let reducedMotion = false;
  try {
    reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch (e) {
  }
  function applyPattern(pattern) {
    for (let r = 0; r < FACE_SIZE; r++) {
      for (let c = 0; c < FACE_SIZE; c++) {
        const dot = dots[r * FACE_SIZE + c];
        dot.classList.toggle("on", !!pattern[r][c]);
      }
    }
  }
  let pulseTimer = null;
  const api = {
    el: root,
    /** Show the idle face (and breathing when motion allowed). */
    idle() {
      if (pulseTimer) {
        clearTimeout(pulseTimer);
        pulseTimer = null;
      }
      applyPattern(IDLE_PATTERN);
      root.classList.add("idle");
      dots.forEach((d, i2) => d.classList.toggle("breathe", !reducedMotion && !!IDLE_PATTERN[Math.floor(i2 / FACE_SIZE)][i2 % FACE_SIZE]));
    },
    /** Flash a pulse pattern for ~180ms, then return to the base pattern. */
    pulse() {
      if (reducedMotion) {
        return;
      }
      applyPattern(PULSE_PATTERN);
      clearTimeout(pulseTimer);
      pulseTimer = setTimeout(() => api.showState(api._state || "disconnected"), 180);
    },
    /** Set the connection-state pattern. */
    showState(state3) {
      api._state = state3;
      root.classList.remove("idle");
      applyPattern(STATE_PATTERN[state3] || STATE_PATTERN.disconnected);
    }
  };
  api.idle();
  return api;
}

// src/js/shell.js
var ONBOARD_KEY = "onboardingDone";
var THEME_KEY = "themeMode";
var ONBOARD_STEPS = [
  {
    title: "Meet controller-bit",
    body: "A wireless gamepad for your micro:bit. Touch the controls, or pair a real controller."
  },
  {
    title: "Bluetooth, one permission",
    body: "Connecting needs Web Bluetooth. Chrome and Edge have it; on iPhone use the free Bluefy browser."
  },
  {
    title: "Connect and drive",
    body: "Pick your micro:bit, then every button press is sent to it. You can remap everything in Settings."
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
function initShell(deps) {
  const { document: document2, face: face2 } = deps;
  const media = matchMedia("(prefers-color-scheme: dark)");
  const applyTheme = () => {
    document2.documentElement.setAttribute("data-theme", effectiveTheme(getThemeMode(), media.matches));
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
    dots.forEach((d, i2) => d.classList.toggle("on", i2 <= step));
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

// src/js/main.js
var DIRECTION_ROWS_SAFE = ["up", "down", "left", "right", "upleft", "upright", "downleft", "downright"];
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
window.ubit = ubit;
var face = createUbitFace(document);
var statusFaceEl = document.getElementById("status-face");
if (statusFaceEl) {
  while (statusFaceEl.firstChild) {
    statusFaceEl.removeChild(statusFaceEl.firstChild);
  }
  statusFaceEl.replaceWith(face.el);
  face.el.id = "status-face";
}
initShell({ document, face });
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
if (localStorage.getItem("gamepadLayout") === null) {
  localStorage.setItem("gamepadLayout", "1");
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
function sendControlEvent(controlId, action) {
  const code = CONTROL_CODES[controlId];
  if (!code) {
    return;
  }
  if (action === "touchstart") {
    face.pulse();
  }
  if (ubit.isConnected()) {
    ubit.sendEvent(
      MESEvents.MES_DPAD_CONTROLLER_ID,
      action === "touchstart" ? code.down : code.up
    );
  }
}
gamepad.onTouchEvent((e) => {
  if (e.action === "touchstart" || e.action === "touchend") {
    sendControlEvent(e.id, e.action);
  }
});
var externalInput = createExternalInput({
  /* controller event -> BLE */
  emit: (controlId, action) => sendControlEvent(controlId, action),
  /* controller event -> light up the on-screen control (PLAN 2.11) */
  setVisual: (controlId, isDown) => gamepad.setElementActive(controlId, isDown),
  /* stick -> move the on-screen knob for joystick layouts */
  setStick: () => {
  }
});
start((sample) => {
  externalInput.sample(sample);
  for (const el of gamepad.registeredElements) {
    if (el.type === "GamepadJoystick") {
      gamepad.setJoystickAxes(el.id, sample.axes.x, sample.axes.y);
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
  face.showState("connected");
});
ubit.onDisconnect(() => {
  document.body.classList.remove("connected");
  face.showState("disconnected");
});
var gamepadJoysickState = {};
gamepad.onTouchEvent((e) => {
  if (gamepad.currentLayoutId !== "9") {
    return;
  }
  if (e.id === "right") {
    gamepadJoysickState.x = e.x;
  }
  if (e.id === "left") {
    gamepadJoysickState.y = e.y;
  }
});
var i = 0;
setInterval(() => {
  if (i == 0 && gamepadJoysickState.hasOwnProperty("x")) {
    ubit.sendUart(`x:${gamepadJoysickState.x}
`);
  }
  if (i == 1 && gamepadJoysickState.hasOwnProperty("y")) {
    ubit.sendUart(`y:${gamepadJoysickState.y}
`);
  }
  i++;
  if (i > 1) {
    i = 0;
  }
}, 20);
function bindToggle(id, storageKey, apply, defaultValue) {
  const el = document.querySelector(`.settings-dialog #${id}`);
  if (!el) {
    return;
  }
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
      for (const controlId of CONTROL_IDS) {
        const tr = document.createElement("tr");
        const tdControl = document.createElement("td");
        tdControl.textContent = `micro:bit ${controlId}`;
        tr.appendChild(tdControl);
        const tdPhysical = document.createElement("td");
        const physical = getButtonForControl(controlId);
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
    onChange(() => render());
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
          chip.textContent = controlId;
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
    const over = loadCustom()[gamepad.currentOrientationKey] || {};
    const count = Object.keys(over).length + gamepad.registeredElements.length;
    if (count <= 1) {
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
    const exists = gamepad.registeredElements.some((el) => el.id === id);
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
