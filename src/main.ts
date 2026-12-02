// victron-ble: reads the "Instant Readout" advertisements of Victron devices
// (SmartSolar, SmartShunt, Orion, Phoenix, Blue Smart, ...), decrypts them with
// the key of each device and writes the values into states. The advertisements
// come from an own Bluetooth controller of the host or from the ble-gateway
// adapter (see lib/source.ts).

import { Adapter, EXIT_CODES, type AdapterOptions } from '@iobroker/adapter-core';
import type { DeviceConfig, DiscoveredDevice, VictronBleConfig } from './lib/config';
import { listHciAdapters } from './lib/controllers';
import { VictronDeviceManagement } from './lib/DeviceManagement';
import { type BleSource, DirectSource, GatewaySource, type SourcePacket } from './lib/source';
import { bluetoothControllerUsers, usedBySuffix } from './lib/used-resources';
import {
    VALUE_DEFINITIONS,
    VICTRON_MANUFACTURER_ID,
    decodeRecord,
    decryptRecord,
    normalizeKey,
    normalizeMac,
    parseAdvertisement,
    productName,
    recordTypeName,
    type VictronValue,
} from './lib/victron';

interface Device {
    mac: string;
    /** Object id below the instance: the MAC without colons. */
    id: string;
    name: string;
    key: Buffer | null;
    productId?: number;
    recordType?: number;
    // last encrypted payload, to skip repeated advertisements with the same data
    lastPayload?: string;
    lastSeen: number;
    rssi?: number;
    // decoded values not written yet
    pending: Record<string, VictronValue> | null;
    // values as written to the states
    written: Map<string, VictronValue>;
    // states whose object exists
    created: Set<string>;
    reachable: boolean | null;
    // "productId:recordType" stored in the device object (for the icon of the device manager)
    savedType?: string;
    warnedKey: boolean;
    warnedType: boolean;
}

const SUBSCRIPTION = 'victron';
const DISCOVERY = 'discover';
const DEFAULT_DISCOVERY_MS = 10_000;
const MIN_UNREACHABLE_MS = 60_000;

class VictronBleAdapter extends Adapter {
    declare public config: VictronBleConfig;

    private source: BleSource | null = null;
    private readonly devices = new Map<string, Device>();
    private intervalMs = 5000;
    private timer: ioBroker.Interval | undefined;
    // collects all Victron devices while a discovery runs
    private discovered: Map<string, DiscoveredDevice> | null = null;
    private deviceManagement: VictronDeviceManagement | null = null;

    public constructor(options: Partial<AdapterOptions> = {}) {
        super({
            ...options,
            name: 'victron-ble',
        });
        this.on('ready', () => this.onReady());
        this.on('message', obj => this.onMessage(obj));
        this.on('stateChange', (id, state) => this.gatewayClient()?.handleStateChange(id, state));
        this.on('unload', cb => this.onUnload(cb));
    }

    private async onReady(): Promise<void> {
        // The device manager reads the configuration and the states, so it works without Bluetooth too
        this.deviceManagement = new VictronDeviceManagement(this);
        await this.setStateAsync('info.connection', false, true);
        const seconds = Number(this.config.updateInterval);
        this.intervalMs = Number.isFinite(seconds) && seconds >= 1 ? Math.round(seconds * 1000) : 5000;

        this.readDevices();
        await this.syncObjects();

        // info.connection: true while advertisements are received (scan running, or the gateway confirmed our subscription)
        const onConnection = (connected: boolean): void => {
            void this.setStateAsync('info.connection', connected, true).catch(() => undefined);
        };
        if (this.config.source === 'gateway') {
            const gateway = String(this.config.gatewayInstance || 'ble-gateway.0').replace(/^system\.adapter\./, '');
            this.source = new GatewaySource(this, gateway, onConnection);
        } else {
            this.source = new DirectSource(this, this.config.hciDevice, onConnection, reason =>
                this.terminate(reason, EXIT_CODES.START_IMMEDIATELY_AFTER_STOP),
            );
        }

        if (!this.devices.size) {
            this.log.info('No Victron device configured. Search for devices in the settings of the instance.');
            return;
        }
        for (const device of this.devices.values()) {
            if (!device.key) {
                this.log.warn(
                    `${device.name} (${device.mac}) has no valid encryption key: only reachability is shown. ` +
                        'The key (32 hex digits) is shown in VictronConnect under product info → instant readout details.',
                );
            }
        }
        this.timer = this.setInterval(() => this.flushAll(), this.intervalMs);
        try {
            await this.source.subscribe(
                SUBSCRIPTION,
                { manufacturerId: VICTRON_MANUFACTURER_ID, macs: [...this.devices.keys()] },
                packet => this.onPacket(packet),
            );
        } catch (e) {
            this.log.error(`Cannot receive Bluetooth advertisements: ${e instanceof Error ? e.message : String(e)}`);
            return;
        }
        this.log.info(
            `Listening for ${this.devices.size} Victron device(s) via ${this.source.describe()}, ` +
                `updating every ${this.intervalMs / 1000} s`,
        );
    }

    private onUnload(cb: () => void): void {
        this.clearInterval(this.timer);
        this.deviceManagement = null;
        const source = this.source;
        this.source = null;
        if (!source) {
            cb();
            return;
        }
        source
            .stop()
            .catch(() => undefined)
            .finally(() => cb());
    }

    /** The ble-gateway client in gateway mode (it needs the messages and state changes). */
    private gatewayClient(): GatewaySource['client'] | null {
        return this.source instanceof GatewaySource ? this.source.client : null;
    }

    // ---- configuration ----------------------------------------------------

    private readDevices(): void {
        const list = Array.isArray(this.config.devices) ? this.config.devices : [];
        for (const entry of list) {
            if (!entry || entry.enabled === false) {
                continue;
            }
            const mac = normalizeMac(entry.mac);
            if (!mac) {
                this.log.warn(`Ignoring device "${entry.name || ''}": invalid MAC address "${entry.mac || ''}"`);
                continue;
            }
            if (this.devices.has(mac)) {
                this.log.warn(`Ignoring second entry for ${mac}`);
                continue;
            }
            const key = normalizeKey(entry.key);
            this.devices.set(mac, {
                mac,
                id: this.deviceObjectId(mac),
                name: String(entry.name || '').trim() || mac,
                key: key ? Buffer.from(key, 'hex') : null,
                lastSeen: 0,
                pending: null,
                written: new Map(),
                created: new Set(),
                reachable: null,
                warnedKey: false,
                warnedType: false,
            });
        }
    }

    /** Create the device objects and remove those of devices no longer configured. */
    private async syncObjects(): Promise<void> {
        const existing = await this.getDevicesAsync();
        for (const obj of existing) {
            const id = obj._id.split('.').pop() || '';
            if (![...this.devices.values()].some(d => d.id === id)) {
                this.log.info(`Removing objects of ${id} (no longer configured)`);
                await this.delObjectAsync(id, { recursive: true });
            }
        }
        for (const device of this.devices.values()) {
            await this.extendObjectAsync(device.id, {
                type: 'device',
                common: { name: device.name },
                native: { mac: device.mac },
            });
            await this.ensureState(device, 'reachable', {
                name: 'Advertisements received',
                type: 'boolean',
                role: 'indicator.reachable',
            });
            await this.ensureState(device, 'rssi', {
                name: 'Signal strength',
                type: 'number',
                role: 'value',
                unit: 'dBm',
            });
            await this.ensureState(device, 'lastSeen', { name: 'Last seen', type: 'number', role: 'date' });
            await this.ensureState(device, 'model', { name: 'Model', type: 'string', role: 'info.model' });
            await this.ensureState(device, 'deviceType', { name: 'Device type', type: 'string', role: 'text' });
        }
    }

    private async ensureState(
        device: Device,
        key: string,
        common: Partial<ioBroker.StateCommon> & Pick<ioBroker.StateCommon, 'name' | 'type' | 'role'>,
    ): Promise<void> {
        await this.extendObjectAsync(`${device.id}.${key}`, {
            type: 'state',
            common: { read: true, write: false, ...common },
            native: {},
        });
        device.created.add(key);
    }

    // ---- advertisements ---------------------------------------------------

    private onPacket(packet: SourcePacket): void {
        const device = this.devices.get(normalizeMac(packet.address));
        const adv = parseAdvertisement(packet.manufacturerData);
        if (!device || !adv) {
            return;
        }
        device.lastSeen = packet.ts || Date.now();
        device.rssi = packet.rssi;
        device.productId = adv.productId;
        device.recordType = adv.recordType;
        if (!device.key) {
            return;
        }
        // The device repeats its advertisement until its values change.
        const payload = `${adv.nonce}:${adv.encrypted.toString('hex')}`;
        if (payload === device.lastPayload) {
            return;
        }
        device.lastPayload = payload;

        const decrypted = decryptRecord(adv, device.key);
        if (!decrypted) {
            if (!device.warnedKey) {
                device.warnedKey = true;
                this.log.warn(
                    `The encryption key of ${device.name} (${device.mac}) does not match the device. ` +
                        'Copy it again from VictronConnect (product info → instant readout details).',
                );
            }
            return;
        }
        device.warnedKey = false;
        const record = decodeRecord(adv.recordType, adv.productId, decrypted);
        if (!record) {
            if (!device.warnedType) {
                device.warnedType = true;
                this.log.warn(
                    `${device.name} (${device.mac}, ${productName(adv.productId)}) sends ` +
                        `"${recordTypeName(adv.recordType)}" records, which are not supported yet. ` +
                        `Please report this with the data ${decrypted.toString('hex')}`,
                );
            }
            return;
        }
        device.pending = { ...device.pending, ...record.values };
    }

    private flushAll(): void {
        const now = Date.now();
        for (const device of this.devices.values()) {
            void this.flush(device, now).catch(e => this.log.warn(`Cannot write states of ${device.name}: ${e}`));
        }
    }

    private async flush(device: Device, now: number): Promise<void> {
        const reachable =
            device.lastSeen > 0 && now - device.lastSeen < Math.max(MIN_UNREACHABLE_MS, 3 * this.intervalMs);
        if (reachable !== device.reachable) {
            device.reachable = reachable;
            await this.setStateAsync(`${device.id}.reachable`, reachable, true);
            if (!reachable && device.lastSeen) {
                this.log.info(`${device.name} (${device.mac}) is not received any more`);
            }
        }
        if (!reachable) {
            return;
        }
        const values: Record<string, VictronValue> = {
            ...device.pending,
            rssi: device.rssi ?? null,
            lastSeen: device.lastSeen,
        };
        if (device.productId !== undefined && device.recordType !== undefined) {
            values.model = productName(device.productId);
            values.deviceType = recordTypeName(device.recordType);
            const type = `${device.productId}:${device.recordType}`;
            if (type !== device.savedType) {
                device.savedType = type;
                await this.extendObjectAsync(device.id, {
                    native: { productId: device.productId, recordType: device.recordType },
                });
            }
        }
        device.pending = null;
        for (const [key, value] of Object.entries(values)) {
            if (device.written.has(key) && device.written.get(key) === value) {
                continue;
            }
            if (!device.created.has(key)) {
                const definition = VALUE_DEFINITIONS[key];
                if (!definition) {
                    continue;
                }
                await this.ensureState(device, key, definition);
            }
            await this.setStateAsync(`${device.id}.${key}`, value, true);
            device.written.set(key, value);
        }
    }

    // ---- messages ---------------------------------------------------------

    private onMessage(obj: ioBroker.Message): void {
        // `dm:*` commands are answered by the device manager, which listens on its own
        if (!obj?.command || obj.command.startsWith('dm:')) {
            return;
        }
        if (this.gatewayClient()?.handleMessage(obj)) {
            return;
        }
        if (obj?.command === 'listHciAdapters') {
            void this.listControllers().then(list => {
                if (obj.callback) {
                    this.sendTo(obj.from, obj.command, list, obj.callback);
                }
            });
            return;
        }
        if (obj?.command === 'discover') {
            void this.discover(obj.message)
                .catch(e => ({ error: e instanceof Error ? e.message : String(e) }))
                .then(result => {
                    if (obj.callback) {
                        this.sendTo(obj.from, obj.command, result, obj.callback);
                    }
                });
        }
    }

    /**
     * Listen for all Victron devices for a while (search of the settings and of the device manager).
     *
     * @param durationMs how long to listen, 2 to 60 s
     * @returns the devices found, strongest signal first
     */
    public async scanDevices(durationMs = DEFAULT_DISCOVERY_MS): Promise<DiscoveredDevice[]> {
        const source = this.source;
        if (!source) {
            throw new Error('The adapter is not ready yet');
        }
        if (this.discovered) {
            throw new Error('A search is already running');
        }
        const duration = Math.min(Math.max(Number(durationMs) || DEFAULT_DISCOVERY_MS, 2000), 60_000);
        const found = new Map<string, DiscoveredDevice>();
        this.discovered = found;
        try {
            await source.subscribe(DISCOVERY, { manufacturerId: VICTRON_MANUFACTURER_ID }, packet => {
                const adv = parseAdvertisement(packet.manufacturerData);
                const mac = normalizeMac(packet.address);
                if (adv && mac) {
                    found.set(mac, {
                        mac,
                        localName: packet.localName || found.get(mac)?.localName,
                        productId: adv.productId,
                        recordType: adv.recordType,
                        rssi: packet.rssi,
                    });
                }
            });
            if (!source.isAvailable()) {
                throw new Error(`${source.describe()} is not available`);
            }
            await this.delay(duration);
        } finally {
            this.discovered = null;
            await source.unsubscribe(DISCOVERY).catch(() => undefined);
        }
        const list = [...found.values()].sort((a, b) => b.rssi - a.rssi);
        for (const d of list) {
            this.log.info(
                `Found ${d.mac}: ${productName(d.productId)} (${recordTypeName(d.recordType)})` +
                    `${d.localName ? ` "${d.localName}"` : ''}, ${d.rssi} dBm`,
            );
        }
        return list;
    }

    /**
     * Listen for all Victron devices for a while and return the device table
     * with the new ones added (for the "search" button in the settings).
     */
    private async discover(message: unknown): Promise<Record<string, unknown>> {
        const msg = (message && typeof message === 'object' ? message : {}) as {
            devices?: DeviceConfig[];
            durationMs?: number;
        };
        const found = await this.scanDevices(msg.durationMs);
        const devices: DeviceConfig[] = Array.isArray(msg.devices)
            ? msg.devices
            : Array.isArray(this.config.devices)
              ? this.config.devices
              : [];
        const known = new Set(devices.map(d => normalizeMac(d?.mac)));
        let added = 0;
        for (const d of found) {
            if (!known.has(d.mac)) {
                devices.push({ enabled: true, name: d.localName || productName(d.productId), mac: d.mac, key: '' });
                added++;
            }
        }
        return {
            native: { devices },
            result: `Found ${found.length} Victron device(s), ${added} new. Enter the encryption key of each new device.`,
        };
    }

    /**
     * Object id of a device below the instance.
     *
     * @param mac MAC address "aa:bb:cc:dd:ee:ff"
     * @returns the MAC without colons
     */
    public deviceObjectId(mac: string): string {
        return mac.replace(/:/g, '');
    }

    /**
     * Change the device table and save it. js-controller restarts the instance then.
     *
     * @param mutate gets a copy of the table and returns the new one
     */
    public async updateDevices(mutate: (devices: DeviceConfig[]) => DeviceConfig[]): Promise<void> {
        const current = Array.isArray(this.config.devices) ? this.config.devices : [];
        const devices = mutate(current.map(d => ({ ...d })));
        this.config.devices = devices;
        const objId = `system.adapter.${this.namespace}`;
        const obj = await this.getForeignObjectAsync(objId);
        if (!obj) {
            throw new Error(`Instance object ${objId} not found`);
        }
        obj.native.devices = devices;
        // Save after the answer reached the device manager: saving restarts the instance
        this.setTimeout(() => {
            this.setForeignObject(objId, obj, err => err && this.log.error(`Cannot save the configuration: ${err}`));
        }, 500);
    }

    /** Bluetooth controllers of the host for the settings; controllers other instances use are marked. */
    private async listControllers(): Promise<{ value: number | string; label: string }[]> {
        let adapters = await listHciAdapters(this).catch(() => []);
        if (!adapters.length) {
            adapters = [
                { value: 0, label: 'hci0' },
                { value: 1, label: 'hci1' },
            ];
        }
        const users = await bluetoothControllerUsers(this);
        return adapters.map(a => ({ ...a, label: `${a.label}${usedBySuffix(users, a.label)}` }));
    }
}

if (require.main !== module) {
    // Export the constructor in compact mode
    module.exports = (options: Partial<AdapterOptions> | undefined) => new VictronBleAdapter(options);
} else {
    // otherwise start the instance directly
    (() => new VictronBleAdapter())();
}
