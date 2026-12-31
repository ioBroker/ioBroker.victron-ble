"use strict";
// Device manager (admin → devices): one card per configured Victron device with
// its main values, details with all values, and search, edit, enable and delete.
Object.defineProperty(exports, "__esModule", { value: true });
exports.VictronDeviceManagement = void 0;
const dm_utils_1 = require("@iobroker/dm-utils");
const i18n_1 = require("./i18n");
const victron_1 = require("./victron");
// Icons of Material Design (Apache License 2.0)
function svgIcon(...paths) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${paths
        .map(d => `<path fill="currentColor" d="${d}"/>`)
        .join('')}</svg>`;
    return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}
const ICON_SOLAR = svgIcon('M3.33 16H11v-3H4zM13 16h7.67L20 13h-7zm8.11 2H13v4h9zM2 22h9v-4H2.89zm9-14h2v3h-2zm4.7647-.7949 1.4142-1.4142 2.1213 2.1213-1.4142 1.4142zm-11.0598.7077 2.1213-2.1213 1.4142 1.4142L6.1191 9.327zM3 2h3v2H3zm15 0h3v2h-3zm-6 5c2.76 0 5-2.24 5-5H7c0 2.76 2.24 5 5 5');
const ICON_BATTERY = svgIcon('M15.67 4H14V2h-4v2H8.33C7.6 4 7 4.6 7 5.33v15.33C7 21.4 7.6 22 8.33 22h7.33c.74 0 1.34-.6 1.34-1.33V5.33C17 4.6 16.4 4 15.67 4M11 20v-5.5H9L13 7v5.5h2z');
const ICON_SOC = svgIcon('M15.67 4H14V2h-4v2H8.33C7.6 4 7 4.6 7 5.33v15.33C7 21.4 7.6 22 8.33 22h7.33c.74 0 1.34-.6 1.34-1.33V5.33C17 4.6 16.4 4 15.67 4');
const ICON_AC = svgIcon('M17 16.99c-1.35 0-2.2.42-2.95.8-.65.33-1.18.6-2.05.6-.9 0-1.4-.25-2.05-.6-.75-.38-1.57-.8-2.95-.8s-2.2.42-2.95.8c-.65.33-1.17.6-2.05.6v1.95c1.35 0 2.2-.42 2.95-.8.65-.33 1.17-.6 2.05-.6s1.4.25 2.05.6c.75.38 1.57.8 2.95.8s2.2-.42 2.95-.8c.65-.33 1.18-.6 2.05-.6.9 0 1.4.25 2.05.6.75.38 1.58.8 2.95.8v-1.95c-.9 0-1.4-.25-2.05-.6-.75-.38-1.6-.8-2.95-.8m0-4.45c-1.35 0-2.2.43-2.95.8-.65.32-1.18.6-2.05.6-.9 0-1.4-.25-2.05-.6-.75-.38-1.57-.8-2.95-.8s-2.2.43-2.95.8c-.65.32-1.17.6-2.05.6v1.95c1.35 0 2.2-.43 2.95-.8.65-.35 1.15-.6 2.05-.6s1.4.25 2.05.6c.75.38 1.57.8 2.95.8s2.2-.43 2.95-.8c.65-.35 1.15-.6 2.05-.6s1.4.25 2.05.6c.75.38 1.58.8 2.95.8v-1.95c-.9 0-1.4-.25-2.05-.6-.75-.38-1.6-.8-2.95-.8m2.95-8.08c-.75-.38-1.58-.8-2.95-.8s-2.2.42-2.95.8c-.65.32-1.18.6-2.05.6-.9 0-1.4-.25-2.05-.6-.75-.37-1.57-.8-2.95-.8s-2.2.42-2.95.8c-.65.33-1.17.6-2.05.6v1.93c1.35 0 2.2-.43 2.95-.8.65-.33 1.17-.6 2.05-.6s1.4.25 2.05.6c.75.38 1.57.8 2.95.8s2.2-.43 2.95-.8c.65-.32 1.18-.6 2.05-.6.9 0 1.4.25 2.05.6.75.38 1.58.8 2.95.8V5.04c-.9 0-1.4-.25-2.05-.58M17 8.09c-1.35 0-2.2.43-2.95.8-.65.35-1.15.6-2.05.6s-1.4-.25-2.05-.6c-.75-.38-1.57-.8-2.95-.8s-2.2.43-2.95.8c-.65.35-1.15.6-2.05.6v1.95c1.35 0 2.2-.43 2.95-.8.65-.32 1.18-.6 2.05-.6s1.4.25 2.05.6c.75.38 1.57.8 2.95.8s2.2-.43 2.95-.8c.65-.32 1.18-.6 2.05-.6.9 0 1.4.25 2.05.6.75.38 1.58.8 2.95.8V9.49c-.9 0-1.4-.25-2.05-.6-.75-.38-1.6-.8-2.95-.8');
const ICON_DCDC = svgIcon('M6.99 11 3 15l3.99 4v-3H14v-2H6.99zM21 9l-3.99-4v3H10v2h7.01v3z');
const ICON_CHARGER = svgIcon('M16.01 7 16 3h-2v4h-4V3H8v4h-.01C7 6.99 6 7.99 6 8.99v5.49L9.5 18v3h5v-3l3.5-3.51v-5.5c0-1-1-2-1.99-1.99');
const ICON_METER = svgIcon('m20.38 8.57-1.23 1.85a8 8 0 0 1-.22 7.58H5.07A8 8 0 0 1 15.58 6.85l1.85-1.23A10 10 0 0 0 3.35 19a2 2 0 0 0 1.72 1h13.85a2 2 0 0 0 1.74-1 10 10 0 0 0-.27-10.44zm-9.79 6.84a2 2 0 0 0 2.83 0l5.66-8.49-8.49 5.66a2 2 0 0 0 0 2.83');
const ICON_BOLT = svgIcon('M11 21h-1l1-7H7.5c-.58 0-.57-.32-.38-.66s.05-.08.07-.12C8.48 10.94 10.42 7.54 13 3h1l-1 7h3.5c.49 0 .56.33.47.51l-.07.15C12.96 17.55 11 21 11 21');
const ICON_VOLTAGE = svgIcon('M14.69 2.21 4.33 11.49c-.64.58-.28 1.65.58 1.73L13 14l-4.85 6.76c-.22.31-.19.74.08 1.01.3.3.77.31 1.08.02l10.36-9.28c.64-.58.28-1.65-.58-1.73L11 10l4.85-6.76c.22-.31.19-.74-.08-1.01-.3-.3-.77-.31-1.08-.02');
const ICON_CURRENT = svgIcon('M2 9v2h19V9zm0 6h5v-2H2zm7 0h5v-2H9zm7 0h5v-2h-5z');
const ICON_SUN = svgIcon('m6.76 4.84-1.8-1.79-1.41 1.41 1.79 1.79zM4 10.5H1v2h3zm9-9.95h-2V3.5h2zm7.45 3.91-1.41-1.41-1.79 1.79 1.41 1.41zm-3.21 13.7 1.79 1.8 1.41-1.41-1.8-1.79zM20 10.5v2h3v-2zm-8-5c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6-2.69-6-6-6m-1 16.95h2V19.5h-2zm-7.45-3.91 1.41 1.41 1.79-1.8-1.41-1.41z');
const ICON_YIELD = svgIcon('m3.5 18.49 6-6.01 4 4L22 6.92l-1.41-1.41-7.09 7.97-4-4L2 16.99z');
const ICON_TEMPERATURE = svgIcon('M15 13V5c0-1.66-1.34-3-3-3S9 3.34 9 5v8c-1.21.91-2 2.37-2 4 0 2.76 2.24 5 5 5s5-2.24 5-5c0-1.63-.79-3.09-2-4m-4-2V5c0-.55.45-1 1-1s1 .45 1 1v1h-1v1h1v2h-1v1h1v1z');
/** Card icon by the kind of record the device sends */
function deviceIcon(recordType) {
    switch (recordType) {
        case victron_1.RecordType.SolarCharger:
            return ICON_SOLAR;
        case victron_1.RecordType.BatteryMonitor:
        case victron_1.RecordType.SmartLithium:
        case victron_1.RecordType.LynxSmartBms:
            return ICON_BATTERY;
        case victron_1.RecordType.Inverter:
        case victron_1.RecordType.InverterRs:
        case victron_1.RecordType.MultiRs:
        case victron_1.RecordType.VeBus:
            return ICON_AC;
        case victron_1.RecordType.DcDcConverter:
        case victron_1.RecordType.OrionXs:
            return ICON_DCDC;
        case victron_1.RecordType.AcCharger:
            return ICON_CHARGER;
        case victron_1.RecordType.DcEnergyMeter:
            return ICON_METER;
        default:
            return ICON_BOLT;
    }
}
/** Main values on the card: the first state of each list the device has */
const INDICATORS = [
    { id: 'soc', states: ['soc'], icon: ICON_SOC, tooltip: (0, i18n_1.t)('State of charge'), soc: true },
    { id: 'pv', states: ['pvPower'], icon: ICON_SUN, tooltip: (0, i18n_1.t)('PV power') },
    {
        id: 'voltage',
        states: ['batteryVoltage', 'voltage', 'outputVoltage', 'output1Voltage'],
        icon: ICON_VOLTAGE,
        tooltip: (0, i18n_1.t)('Voltage'),
    },
    {
        id: 'current',
        states: ['batteryCurrent', 'current', 'outputCurrent', 'output1Current'],
        icon: ICON_CURRENT,
        tooltip: (0, i18n_1.t)('Current'),
    },
    { id: 'ac', states: ['acOutPower', 'acApparentPower'], icon: ICON_AC, tooltip: (0, i18n_1.t)('AC power') },
    { id: 'yield', states: ['yieldToday'], icon: ICON_YIELD, tooltip: (0, i18n_1.t)('Yield today') },
    {
        id: 'temperature',
        states: ['temperature', 'batteryTemperature'],
        icon: ICON_TEMPERATURE,
        tooltip: (0, i18n_1.t)('Temperature'),
    },
];
/** States shown in the device section of the details, not among the values */
const INFO_STATES = new Set(['reachable', 'unreachable', 'rssi', 'lastSeen', 'model', 'deviceType']);
class VictronDeviceManagement extends dm_utils_1.DeviceManagement {
    full(relId) {
        return `${this.adapter.namespace}.${relId}`;
    }
    getDevices() {
        const list = this.adapter.config.devices;
        return Array.isArray(list) ? list.filter(d => (0, victron_1.normalizeMac)(d?.mac)) : [];
    }
    findDevice(mac) {
        return this.getDevices().find(d => (0, victron_1.normalizeMac)(d.mac) === mac);
    }
    /** Names of the states each device has, by object id of the device */
    async existingStates() {
        const prefix = `${this.adapter.namespace}.`;
        const view = await this.adapter.getObjectViewAsync('system', 'state', {
            startkey: prefix,
            endkey: `${prefix}香`,
        });
        const out = new Map();
        for (const row of view.rows) {
            const parts = row.id.slice(prefix.length).split('.');
            if (parts.length !== 2) {
                continue;
            }
            let states = out.get(parts[0]);
            if (!states) {
                states = new Set();
                out.set(parts[0], states);
            }
            states.add(parts[1]);
        }
        return out;
    }
    /** Record type each device sent last, kept in the native part of the device object */
    async recordTypes() {
        const out = new Map();
        for (const obj of await this.adapter.getDevicesAsync()) {
            const recordType = obj.native?.recordType;
            if (typeof recordType === 'number') {
                out.set(obj._id.split('.').pop() || '', recordType);
            }
        }
        return out;
    }
    getInstanceInfo() {
        return {
            apiVersion: 'v3',
            identifierLabel: 'MAC',
            actions: [
                {
                    id: 'search',
                    icon: 'search',
                    title: (0, i18n_1.t)('Search for Victron devices'),
                    description: (0, i18n_1.t)('Search for Victron devices'),
                    handler: (context) => this.onSearch(context),
                },
            ],
        };
    }
    async loadDevices(context) {
        const devices = [...this.getDevices()].sort((a, b) => (a.name || a.mac || '').localeCompare(b.name || b.mac || '', undefined, {
            numeric: true,
            sensitivity: 'base',
        }));
        const [states, types] = await Promise.all([this.existingStates(), this.recordTypes()]);
        context.setTotalDevices(devices.length);
        for (const device of devices) {
            const mac = (0, victron_1.normalizeMac)(device.mac);
            const objId = this.adapter.deviceObjectId(mac);
            context.addDevice(this.buildDeviceInfo(device, mac, states.get(objId), types.get(objId)));
        }
    }
    getDeviceDetails(id) {
        const device = this.findDevice(id);
        if (!device) {
            return Promise.resolve({ error: `Unknown device ${id}` });
        }
        return this.getDetails(device, id);
    }
    // ---- cards --------------------------------------------------------------
    getIndicators(objId, states) {
        const out = [];
        INDICATORS.forEach((indicator, i) => {
            const state = indicator.states.find(s => states.has(s));
            if (!state) {
                return;
            }
            out.push({
                id: indicator.id,
                value: { stateId: this.full(`${objId}.${state}`) },
                icon: indicator.icon,
                showValue: true,
                unit: victron_1.VALUE_DEFINITIONS[state]?.unit,
                tooltip: indicator.tooltip,
                configurable: true,
                order: (i + 1) * 10,
                levels: indicator.soc
                    ? [{ max: 10, color: 'error' }, { max: 20, color: 'warning' }, { color: 'ok' }]
                    : undefined,
            });
        });
        return out;
    }
    buildDeviceInfo(device, mac, states, recordType) {
        const enabled = device.enabled !== false;
        const objId = this.adapter.deviceObjectId(mac);
        const actions = [
            {
                id: dm_utils_1.ACTIONS.ENABLE_DISABLE,
                description: (0, i18n_1.t)('Enabled'),
                handler: async (id, context) => {
                    await this.adapter.updateDevices(list => list.map(d => ((0, victron_1.normalizeMac)(d.mac) === id ? { ...d, enabled: d.enabled === false } : d)));
                    await context.showMessage((0, i18n_1.t)('Settings saved'));
                    return { refresh: 'devices' };
                },
            },
            {
                id: 'edit',
                icon: 'edit',
                description: (0, i18n_1.t)('Edit'),
                handler: (id, context) => this.onEdit(id, context),
            },
            {
                id: 'delete',
                icon: 'delete',
                description: (0, i18n_1.t)('Delete'),
                confirmation: (0, i18n_1.t)('Delete device?'),
                handler: async (id) => {
                    await this.adapter.updateDevices(list => list.filter(d => (0, victron_1.normalizeMac)(d.mac) !== id));
                    return { delete: id };
                },
            },
        ];
        const info = {
            id: mac,
            identifier: mac,
            name: device.name || mac,
            icon: deviceIcon(recordType),
            manufacturer: 'Victron Energy',
            enabled,
            actions,
        };
        if (!enabled) {
            // Nothing is received for a disabled device: its states, if it has some, only keep the last values
            info.status = 'disconnected';
            return info;
        }
        info.model = { stateId: this.full(`${objId}.model`) };
        info.status = {
            connection: {
                stateId: this.full(`${objId}.reachable`),
                mapping: { true: 'connected', false: 'disconnected' },
            },
            rssi: { stateId: this.full(`${objId}.rssi`) },
        };
        if (states?.has('alarmText')) {
            info.status.warning = { stateId: this.full(`${objId}.alarmText`) };
        }
        info.indicators = this.getIndicators(objId, states || new Set());
        info.hasDetails = true;
        return info;
    }
    // ---- details --------------------------------------------------------------
    stateItem(relId, label, unit) {
        return { type: 'state', oid: this.full(relId), foreign: true, label, unit, xs: 12, sm: 6 };
    }
    staticItem(label, data) {
        return { type: 'staticInfo', label, data, xs: 12, sm: 6 };
    }
    header(text) {
        return { type: 'header', text, size: 4, newLine: true, xs: 12 };
    }
    async getDetails(device, mac) {
        const objId = this.adapter.deviceObjectId(mac);
        const states = (await this.existingStates()).get(objId) || new Set();
        const items = { _values: this.header((0, i18n_1.t)('Values')) };
        // In the order of the definitions, which groups related values
        const values = Object.keys(victron_1.VALUE_DEFINITIONS).filter(key => states.has(key) && !INFO_STATES.has(key));
        for (const key of values) {
            const definition = victron_1.VALUE_DEFINITIONS[key];
            items[key] = this.stateItem(`${objId}.${key}`, definition.name, definition.unit);
        }
        if (!values.length) {
            items._none = { type: 'staticText', text: (0, i18n_1.t)('No values yet'), xs: 12 };
        }
        items._device = this.header((0, i18n_1.t)('Device'));
        items._mac = this.staticItem('MAC', mac);
        items._model = this.stateItem(`${objId}.model`, (0, i18n_1.t)('Model'));
        items._deviceType = this.stateItem(`${objId}.deviceType`, (0, i18n_1.t)('Device type'));
        items._rssi = this.stateItem(`${objId}.rssi`, (0, i18n_1.t)('Signal strength'), 'dBm');
        const lastSeen = await this.adapter.getStateAsync(`${objId}.lastSeen`);
        const ts = typeof lastSeen?.val === 'number' && lastSeen.val > 0 ? lastSeen.val : 0;
        const systemConfig = ts ? await this.adapter.getForeignObjectAsync('system.config') : null;
        items._lastSeen = this.staticItem((0, i18n_1.t)('Last seen'), ts ? new Date(ts).toLocaleString(systemConfig?.common.language) : '—');
        items._key = this.staticItem((0, i18n_1.t)('Encryption key'), (0, victron_1.normalizeKey)(device.key) ? (0, i18n_1.t)('Key set') : (0, i18n_1.t)('Key missing'));
        return { id: mac, schema: { type: 'panel', items } };
    }
    // ---- actions --------------------------------------------------------------
    async onSearch(context) {
        const progress = await context.openProgress((0, i18n_1.t)('Searching'), { indeterminate: true });
        let found;
        try {
            found = await this.adapter.scanDevices();
        }
        catch (e) {
            await progress.close();
            await context.showMessage(e instanceof Error ? e.message : String(e));
            return { refresh: false };
        }
        await progress.close();
        const known = new Set(this.getDevices().map(d => (0, victron_1.normalizeMac)(d.mac)));
        const fresh = found.filter(d => !known.has(d.mac));
        if (!fresh.length) {
            await context.showMessage((0, i18n_1.t)('No new devices found'));
            return { refresh: false };
        }
        const items = {
            _info: { type: 'staticText', text: (0, i18n_1.t)('Add selected devices'), xs: 12 },
        };
        const data = {};
        fresh.forEach((d, i) => {
            const model = (0, victron_1.productName)(d.productId);
            items[`add_${i}`] = {
                type: 'checkbox',
                label: `${model}${d.localName ? ` "${d.localName}"` : ''} (${d.mac}, ${d.rssi} dBm)`,
                newLine: true,
                xs: 12,
            };
            items[`name_${i}`] = {
                type: 'text',
                label: (0, i18n_1.t)('Name'),
                hidden: `!data.add_${i}`,
                xs: 12,
                sm: 5,
            };
            items[`key_${i}`] = {
                type: 'text',
                label: (0, i18n_1.t)('Encryption key'),
                help: (0, i18n_1.t)('Key help'),
                hidden: `!data.add_${i}`,
                xs: 12,
                sm: 7,
            };
            data[`add_${i}`] = true;
            data[`name_${i}`] = d.localName || model;
            data[`key_${i}`] = '';
        });
        const result = await context.showForm({ type: 'panel', items }, { data, title: (0, i18n_1.t)('Found devices'), buttons: ['apply', 'cancel'] });
        if (!result) {
            return { refresh: false };
        }
        const toAdd = [];
        let invalidKeys = false;
        fresh.forEach((d, i) => {
            if (!result[`add_${i}`]) {
                return;
            }
            const entered = String(result[`key_${i}`] ?? '').trim();
            const key = (0, victron_1.normalizeKey)(entered);
            if (entered && !key) {
                invalidKeys = true;
            }
            toAdd.push({
                enabled: true,
                name: String(result[`name_${i}`] ?? '').trim() || (0, victron_1.productName)(d.productId),
                mac: d.mac,
                key,
            });
        });
        if (!toAdd.length) {
            return { refresh: false };
        }
        await this.adapter.updateDevices(list => [...list, ...toAdd]);
        await context.showMessage(invalidKeys ? (0, i18n_1.t)('Invalid keys skipped') : (0, i18n_1.t)('Settings saved'));
        return { refresh: true };
    }
    async onEdit(mac, context) {
        const device = this.findDevice(mac);
        if (!device) {
            return { refresh: 'devices' };
        }
        const result = await context.showForm({
            type: 'panel',
            items: {
                name: { type: 'text', label: (0, i18n_1.t)('Name'), xs: 12 },
                key: {
                    type: 'text',
                    label: (0, i18n_1.t)('Encryption key'),
                    help: (0, i18n_1.t)('Key help'),
                    newLine: true,
                    xs: 12,
                },
                enabled: { type: 'checkbox', label: (0, i18n_1.t)('Enabled'), newLine: true, xs: 12 },
            },
        }, {
            data: { name: device.name || '', key: device.key || '', enabled: device.enabled !== false },
            title: (0, i18n_1.t)('Device settings'),
            buttons: ['apply', 'cancel'],
        });
        if (!result) {
            return { refresh: 'none' };
        }
        const name = String(result.name ?? '').trim();
        const entered = String(result.key ?? '').trim();
        const key = (0, victron_1.normalizeKey)(entered);
        if (entered && !key) {
            await context.showMessage((0, i18n_1.t)('Invalid key'));
            return { refresh: 'none' };
        }
        const enabled = !!result.enabled;
        if (name === (device.name || '') &&
            key === (0, victron_1.normalizeKey)(device.key) &&
            enabled === (device.enabled !== false)) {
            return { refresh: 'none' };
        }
        await this.adapter.updateDevices(list => list.map(d => ((0, victron_1.normalizeMac)(d.mac) === mac ? { ...d, name, key, enabled } : d)));
        await context.showMessage((0, i18n_1.t)('Settings saved'));
        return { refresh: 'devices' };
    }
}
exports.VictronDeviceManagement = VictronDeviceManagement;
//# sourceMappingURL=DeviceManagement.js.map