import { notif_alert, notif_warn, notif_info, notif_success } from './notification';
/*
 * This code is written with a lot of help from these resources:
 * https://github.com/antefact/microBit.js/blob/master/src/microBit.js
 * https://gist.github.com/kotobuki/7c67f8b9361e08930da1a5cfcfb0653f
 * https://lancaster-university.github.io/microbit-docs/resources/bluetooth/bluetooth_profile.html
 */
const UART_SERVICE_UUID                      = "6e400001-b5a3-f393-e0a9-e50e24dcca9e";
/* Used for reading UART data from micro bit */
const UART_TX_CHARACTERISTIC_UUID            = "6e400002-b5a3-f393-e0a9-e50e24dcca9e";
/* Used for writing UART data to micro bit */
const UART_RX_CHARACTERISTIC_UUID            = "6e400003-b5a3-f393-e0a9-e50e24dcca9e";
/* The event service characteristic (which extends the uBit message bus over bluetooth) */
const EVENT_SERVICE_UUID                     = "e95d93af-251d-470a-a062-fa1922dfa9a8";
/* This should be read once connected, as the ubit will advertise which events it wants to subscribe to */
const UBIT_REQUIREMENT_CHARACTERISTIC_UUID   = "e95db84c-251d-470a-a062-fa1922dfa9a8";
/* The characteristic where we should write the events we wish to be informed of from the microbit */
const CLIENTREQUIREMENTS_CHARACTERISTIC_UUID = "e95d23c4-251d-470a-a062-fa1922dfa9a8"
/* The characteristic used for reading EventService messages */
const UBITEVENT_CHARACTERISTIC_UUID          = "e95d9775-251d-470a-a062-fa1922dfa9a8";
/* The characteristic used for writing EventService messages */
const CLIENTEVENT_CHARACTERISTIC_UUID        = "e95d5404-251d-470a-a062-fa1922dfa9a8";

/* This table is retrieved from this site:
 * https://github.com/lancaster-university/microbit-dal/blob/master/inc/bluetooth/MESEvents.h */
export const MESEvents = {
    MES_DPAD_CONTROLLER_ID: 1104,
    MES_DPAD_BUTTON_A_DOWN: 1,
    MES_DPAD_BUTTON_A_UP:   2,
    MES_DPAD_BUTTON_B_DOWN: 3,
    MES_DPAD_BUTTON_B_UP:   4,
    MES_DPAD_BUTTON_C_DOWN: 5,
    MES_DPAD_BUTTON_C_UP:   6,
    MES_DPAD_BUTTON_D_DOWN: 7,
    MES_DPAD_BUTTON_D_UP:   8,
    MES_DPAD_BUTTON_1_DOWN: 9,
    MES_DPAD_BUTTON_1_UP:   10,
    MES_DPAD_BUTTON_2_DOWN: 11,
    MES_DPAD_BUTTON_2_UP:   12,
    MES_DPAD_BUTTON_3_DOWN: 13,
    MES_DPAD_BUTTON_3_UP:   14,
    MES_DPAD_BUTTON_4_DOWN: 15,
    MES_DPAD_BUTTON_4_UP:   16
}

/* Retry policy for a rejected GATT write. Three attempts over ~90ms covers a
 * transient "operation failed"; a characteristic that is truly gone gives up
 * rather than spinning. */
const MAX_WRITE_ATTEMPTS = 3;
const RETRY_BACKOFF_MS = 30;

/* Multi-robot (PLAN 2.2.0 §4.1): the GATT queue is PER CONNECTION, not
 * static. A static queue interleaved writes from two robots into whichever
 * characteristic popped first. Each BluetoothService subtree (EventService /
 * UartService of one connection) now owns its own queue and its own pump. */
class BluetoothService {
    gattEventQueue = [];
    SERVICE_UUID = null;
    pumpInterval = null;
    /* true while a writeValue promise is pending - BLE serializes GATT
     * operations, so a second overlapping write would be rejected and its
     * event lost (see doGattEvent) */
    writeInFlight = false;

    doGattEvent() {
        /* ONE write in flight at a time.
         *
         * Real BLE serializes GATT operations: a second writeValue on the
         * same characteristic while the first is still pending is rejected
         * by the browser. The old fixed-40ms pump fired regardless, so during
         * quick steering (forward -> forward+right -> right -> forward) the
         * UP events were the ones that got dropped - leaving the robot
         * believing a button was still held, so pressing that direction again
         * did nothing until you wiggled or pressed another button.
         *
         * Now: shift one job, await it, then continue. The 40ms tick only
         * kicks the drain; it never starts a second overlapping write. */
        if (this.writeInFlight) { return; }
        if (this.gattEventQueue.length === 0) { return; }
        const job = this.gattEventQueue.shift();
        this.writeInFlight = true;
        Promise.resolve()
            .then(job)
            .catch((e) => {
                /* A rejected write used to be dropped outright: the event never
                 * reached the robot at all. Losing a UP leaves the button held
                 * forever; losing a DOWN means the press silently does nothing.
                 * Real triggers are transient - "GATT Server is disconnected"
                 * or "GATT operation failed" while the link is still up.
                 *
                 * Put the job back at the FRONT so FIFO survives (an UP must
                 * never overtake its own DOWN), and hold the single-flight flag
                 * across a short backoff so the retry cannot overlap. Capped,
                 * because a characteristic that is genuinely gone must not spin
                 * forever. */
                const attempts = (job.__attempts || 0) + 1;
                if (attempts <= MAX_WRITE_ATTEMPTS) {
                    job.__attempts = attempts;
                    this.gattEventQueue.unshift(job);
                    return new Promise((r) => setTimeout(r, RETRY_BACKOFF_MS));
                }
                console.debug("GATT write dropped after retries:", e && e.message);
            })
            .then(() => {
                this.writeInFlight = false;
                /* keep draining immediately while work remains, so a burst of
                 * events is not throttled to one write per 40ms tick */
                if (this.gattEventQueue.length > 0) { this.doGattEvent(); }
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
        if (this.pumpInterval) { return; }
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
}

class EventService extends BluetoothService {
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
        /* instance queue: this write goes to THIS connection's robot only.
         * NOTE: nothing drains on push - doGattEvent() is strictly
         * single-flight and is kicked by the pump. Draining here as well
         * would let two writes overlap (BLE rejects the second, and that is
         * how UP events went missing during quick steering). */
        this.gattEventQueue.push(() => {
            return this.ubitEvent.writeValue(
                new Uint16Array([event_type, event_value])
            );
        });
    }

    static async getService(gattServer) {
        console.debug("Getting EventService");
        let service = await gattServer.getPrimaryService(EventService.SERVICE_UUID);
        console.debug("Getting ClientEvent characteristic");
        let ubitEventCharacteristic = await service.getCharacteristic(CLIENTEVENT_CHARACTERISTIC_UUID);
        return new EventService(service, ubitEventCharacteristic);
    }
}

class UartService extends BluetoothService {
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

    async sendUart(str, isVolatile=true) {
        let encoder = new TextEncoder();
        try {
            await this.uartRx.writeValue(
                encoder.encode(str)
            )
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
        let service = await gattServer.getPrimaryService(UartService.SERVICE_UUID);

        console.debug("Getting Uart characteristics");
        
        let uartTxCharacteristic = await service.getCharacteristic(UART_TX_CHARACTERISTIC_UUID);

        let uartRxCharacteristic = await service.getCharacteristic(UART_RX_CHARACTERISTIC_UUID);

        const instance = new UartService(service, uartTxCharacteristic, uartRxCharacteristic);

        /* The notification listener MUST be bound to the INSTANCE. This is a
         * static method, so `this` is the class, not the service - the old
         * `this.#onUartTx(e)` threw
         *   TypeError: Receiver must be an instance of class UartService
         * on every UART byte the robot sent back (serial.writeLine etc.).
         * Attaching after construction also guarantees `handlers` exists and
         * that the listener can never outlive the instance. */
        await uartTxCharacteristic.startNotifications();
        uartTxCharacteristic.addEventListener("characteristicvaluechanged", (e) => {
            instance.#onUartTx(e);
        });

        return instance;
    }


}

export class uBitBLE {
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
        /* the pump starts per connection (searchDevice), not per instance -
         * one fewer timer per disconnected slot */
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
        /* Reconnecting re-binds this.device, but the device we moved AWAY from
         * keeps the listener it was given. When that abandoned device finally
         * drops (powers off, goes out of range - often minutes later) its
         * handler used to tear down the CURRENT connection's pump, and the live
         * link then queued writes nothing drained: connected, no control, no
         * error. Only the device we are currently attached to may do that. */
        const from = source || (e && e.target);
        if (from && this.device && from !== this.device) {
            console.debug("Ignoring disconnect from a superseded device");
            return;
        }
        /* flush + stop THIS connection's queue and pump only */
        if (this.eventService) { this.eventService.stopPump(); }
        if (this.uartService) { this.uartService.stopPump(); }
        for (let i = 0; i < this.onDisconnectCallback.length; i++) {
            this.onDisconnectCallback[i](this.slotId);
        }
    }

    #onConnect() {
        console.debug("Device connected");
        /* start THIS connection's queue pump */
        if (this.eventService) { this.eventService.startPump(() => this.isConnected()); }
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
        this.#listenForDisconnect(device)
        console.log("Reconnecting to device", this.device.name, this.device.id);

        console.debug("Connection to GATT server...");
        const server = await this.device.gatt.connect()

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

        /* pump starts AFTER services exist (see searchDevice) */
        this.#onConnect();
    }

    async searchDevice() {
        this.device = await navigator.bluetooth.requestDevice({
            filters: [{namePrefix: "BBC micro:bit"}],
            optionalServices: [EVENT_SERVICE_UUID, UART_SERVICE_UUID]
        });
        this.#listenForDisconnect(this.device);
        console.log("Connected to new device", this.device.name, this.device.id);

        console.debug("Connection to GATT server...");
        const server = await this.device.gatt.connect()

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
            console.debug("Could not get UartService", e)
            notif_info("Connected device's firmware does not support bluetooth UartService, joysticks won't work.");
        }

        /* #onConnect AFTER services exist: the per-connection queue pump
         * starts on the real EventService instance, and connect callbacks
         * see eventServiceAvailable. (2.2.0 regression: #onConnect fired
         * before the services were fetched, so the pump never started and
         * queued writes never drained - connect worked, control didn't.
         * The original repo used an always-running global pump and had no
         * such race.) */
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

}

function getSupportedProperties(characteristic) {
    let supportedProperties = [];
    for (const p in characteristic.properties) {
        if (characteristic.properties[p] === true) {
            supportedProperties.push(p.toUpperCase());
        }
    }
    return '[' + supportedProperties.join(', ') + ']';
}

function eventByteArrayToString(event) {
    return String.fromCharCode.apply(null, uartBytesFromEvent(event));
}

/* Bytes the micro:bit sent over the UART TX characteristic, as a plain
 * array. Handlers used to be called with NO argument, so a consumer could
 * never read what the robot actually wrote back. A missing/malformed payload
 * yields an empty array instead of throwing inside a Web Bluetooth listener. */
function uartBytesFromEvent(event) {
    const value = event && event.target && event.target.value;
    if (!value) { return []; }
    const out = [];
    const len = typeof value.byteLength === "number" ? value.byteLength : 0;
    for (let i = 0; i < len; i++) {
        out.push(value.getUint8(i));
    }
    return out;
}
