"use strict";
// Where the advertisements come from: an own Bluetooth controller of this host
// ("direct", through noble) or the ble-gateway adapter ("gateway"), which can
// share one controller between several adapters. Both offer the same
// subscribe/unsubscribe interface, so decoding and states do not care.
Object.defineProperty(exports, "__esModule", { value: true });
exports.GatewaySource = exports.DirectSource = void 0;
const ble_gateway_client_1 = require("./ble-gateway-client");
const controllers_1 = require("./controllers");
const scanner_1 = require("./scanner");
const used_resources_1 = require("./used-resources");
// A running scan without a single advertisement for this long is restarted.
const SCAN_SILENCE_MS = 60_000;
// A controller that stays lost this long makes the adapter restart itself.
const POWER_LOSS_RESTART_MS = 15_000;
const POWER_ON_TIMEOUT_MS = 15_000;
// ---- own controller ---------------------------------------------------------
class DirectSource {
    adapter;
    controller;
    onConnection;
    restartAdapter;
    noble = null;
    scanner = null;
    hci = -1;
    opening = null;
    subscriptions = new Map();
    watchdog;
    powerLossTimer;
    wasPoweredOn = false;
    sawAdvertisement = false;
    scanRestartedAt = 0;
    silenceWarned = false;
    stopped = false;
    /**
     * @param adapter the adapter instance (log, timers, restart)
     * @param controller configured controller: MAC address or hciX index
     * @param onConnection called with true while the scan runs, false when it stops or the controller is lost
     * @param restartAdapter restarts the adapter process (noble cannot open a controller twice in a process)
     */
    constructor(adapter, controller, onConnection, restartAdapter) {
        this.adapter = adapter;
        this.controller = controller;
        this.onConnection = onConnection;
        this.restartAdapter = restartAdapter;
    }
    describe() {
        return this.hci >= 0 ? `Bluetooth controller hci${this.hci}` : 'own Bluetooth controller';
    }
    isAvailable() {
        return !!this.scanner?.isPoweredOn();
    }
    async subscribe(id, filter, handler) {
        this.subscriptions.set(id, {
            manufacturerId: filter.manufacturerId,
            macs: filter.macs ? new Set(filter.macs) : null,
            handler,
        });
        await this.open();
        await this.scanner.start(adv => this.dispatch(adv));
        this.onConnection(true);
    }
    async unsubscribe(id) {
        this.subscriptions.delete(id);
        if (!this.subscriptions.size && this.scanner) {
            await this.scanner.stop();
            this.onConnection(false);
        }
    }
    async stop() {
        this.stopped = true;
        this.subscriptions.clear();
        this.adapter.clearInterval(this.watchdog);
        this.adapter.clearTimeout(this.powerLossTimer);
        await this.scanner?.stop().catch(() => undefined);
    }
    // Open the controller once per process and wait until it is powered on.
    async open() {
        if (this.scanner) {
            // noble cannot be opened twice in a process: wait for the existing one
            if (!this.scanner.isPoweredOn()) {
                await this.scanner.waitPoweredOn(POWER_ON_TIMEOUT_MS);
            }
            return;
        }
        if (!this.opening) {
            this.opening = this.doOpen().finally(() => {
                this.opening = null;
            });
        }
        await this.opening;
    }
    async doOpen() {
        const hci = await (0, controllers_1.resolveHciId)(this.adapter, this.controller);
        if (hci < 0) {
            const adapters = await (0, controllers_1.readHciAdapters)(this.adapter);
            throw new Error(`Configured Bluetooth controller ${String(this.controller)} not present. ` +
                `Available: ${adapters.map(a => `hci${a.id}=${a.address || '?'}`).join(', ') || 'none'}`);
        }
        const nobleModule = require('@stoprocent/noble');
        // `deviceId` reaches noble's HCI layer directly (no NOBLE_HCI_DEVICE_ID environment variable needed).
        this.noble = nobleModule.withBindings('hci', { deviceId: hci });
        this.hci = hci;
        void (0, used_resources_1.claimBluetoothController)(this.adapter, hci);
        this.noble.on?.('stateChange', (state) => this.handlePowerState(state));
        const log = this.adapter.log;
        this.scanner = new scanner_1.BleScanner(this.noble, {
            info: m => log.info(m),
            warn: m => log.warn(m),
            error: m => log.error(m),
            debug: m => log.debug(m),
        }, this.adapter);
        // Before the wait: if the controller powers on too late, the next call only waits for it again
        this.watchdog = this.adapter.setInterval(() => this.checkScanAlive(), SCAN_SILENCE_MS / 2);
        await this.scanner.waitPoweredOn(POWER_ON_TIMEOUT_MS);
        log.info(`Bluetooth controller hci${hci} powered on`);
    }
    dispatch(adv) {
        this.sawAdvertisement = true;
        this.scanRestartedAt = 0;
        this.silenceWarned = false;
        const md = adv.manufacturerData;
        if (!md || md.length < 2) {
            return;
        }
        const manufacturerId = md.readUInt16LE(0);
        for (const sub of this.subscriptions.values()) {
            if (sub.manufacturerId !== manufacturerId || (sub.macs && !sub.macs.has(adv.address))) {
                continue;
            }
            sub.handler({
                address: adv.address,
                rssi: adv.rssi,
                ts: Date.now(),
                localName: adv.localName,
                manufacturerData: md,
            });
        }
    }
    // A controller can drop off while in use: USB dongles re-enumerate after a
    // firmware hang, often under a new hciX. noble cannot re-open a controller
    // in-process, so if it stays lost the adapter restarts itself, and on start
    // resolves the configured MAC to its current hciX again.
    handlePowerState(state) {
        if (state === 'poweredOn') {
            this.wasPoweredOn = true;
            if (this.powerLossTimer) {
                this.adapter.clearTimeout(this.powerLossTimer);
                this.powerLossTimer = undefined;
                this.adapter.log.info(`Bluetooth controller hci${this.hci} is back`);
                this.onConnection(!!this.scanner?.isScanning());
            }
            return;
        }
        if (!this.wasPoweredOn || this.powerLossTimer || this.stopped) {
            return;
        }
        this.adapter.log.warn(`Bluetooth controller hci${this.hci} is ${state} — restarting the adapter ` +
            `if it is not back within ${POWER_LOSS_RESTART_MS / 1000} s`);
        this.onConnection(false);
        this.powerLossTimer = this.adapter.setTimeout(() => {
            this.powerLossTimer = undefined;
            this.restart(`controller hci${this.hci} is ${state}`);
        }, POWER_LOSS_RESTART_MS);
    }
    // Watchdog: the controller can refuse "scan enable" while noble believes it
    // scans; then nothing arrives at all. Restart the scan; if that does not help
    // either (and devices were seen before, so the air is not simply empty),
    // restart the adapter.
    checkScanAlive() {
        if (this.stopped || !this.scanner?.isScanning()) {
            return;
        }
        const silent = this.scanner.silentMs();
        if (silent < SCAN_SILENCE_MS) {
            return;
        }
        if (this.scanRestartedAt && this.sawAdvertisement) {
            this.restart(`scan delivers no advertisements for ${Math.round(silent / 1000)} s`);
            return;
        }
        this.scanRestartedAt = Date.now();
        const msg = `No BLE advertisement for ${Math.round(silent / 1000)} s — restarting the scan`;
        if (this.silenceWarned) {
            this.adapter.log.debug(msg);
        }
        else {
            this.adapter.log.warn(msg);
            this.silenceWarned = true;
        }
        void this.scanner.restart().catch(e => this.adapter.log.debug(`Scan restart failed: ${e.message}`));
    }
    restart(reason) {
        if (this.stopped) {
            return;
        }
        this.adapter.log.error(`Bluetooth ${reason} — restarting the adapter to open it again`);
        this.restartAdapter(`Bluetooth ${reason}`);
    }
}
exports.DirectSource = DirectSource;
// ---- ble-gateway ----------------------------------------------------------
class GatewaySource {
    gateway;
    client;
    /**
     * @param adapter the adapter instance
     * @param gateway gateway instance, e.g. "ble-gateway.0"
     * @param onConnection called with true once the gateway confirmed a subscription, false when it stops
     */
    constructor(adapter, gateway, onConnection) {
        this.gateway = gateway;
        this.client = new ble_gateway_client_1.BleGatewayClient(adapter, gateway, onConnection);
    }
    describe() {
        return this.gateway;
    }
    isAvailable() {
        return this.client.isGatewayAlive();
    }
    async subscribe(id, filter, handler) {
        await this.client.subscribe(id, { manufacturerId: filter.manufacturerId, ...(filter.macs ? { macs: filter.macs } : {}) }, packet => handler({
            address: packet.address.toLowerCase(),
            rssi: packet.rssi,
            ts: packet.ts || Date.now(),
            localName: packet.localName,
            manufacturerData: packet.manufacturerData,
        }));
    }
    async unsubscribe(id) {
        await this.client.unsubscribe(id);
    }
    async stop() {
        await this.client.destroy();
    }
}
exports.GatewaySource = GatewaySource;
//# sourceMappingURL=source.js.map