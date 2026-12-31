"use strict";
// Victron "Instant Readout" BLE advertisements.
//
// Victron devices broadcast their live values in the manufacturer data of
// their advertisements (company id 0x02E1). The values are encrypted with
// AES-128-CTR and a key per device, shown in VictronConnect under
// product info → "Instant readout details".
//
// Manufacturer data (as the gateway passes it, company id included):
//   0-1  company id 0x02E1 (little endian)
//   2    0x10 (product advertisement)
//   3    (unused here)
//   4-5  product id (little endian)
//   6    record type (what the device is: solar charger, battery monitor, ...)
//   7-8  nonce = initial counter of AES-CTR (little endian)
//   9    first byte of the key (to tell a wrong key)
//   10-  encrypted record, a bit field read from the least significant bit on
//
// The record layouts follow victron-ble by Keshav Varma (public domain) and
// Victron's description of the extra manufacturer data.
Object.defineProperty(exports, "__esModule", { value: true });
exports.VALUE_DEFINITIONS = exports.METER_TYPES = exports.BALANCER_STATES = exports.OUTPUT_STATES = exports.ALARM_LEVELS = exports.AC_IN_STATES = exports.AUX_MODES = exports.CHARGER_ERRORS = exports.OPERATION_MODES = exports.RecordType = exports.VICTRON_MANUFACTURER_ID = void 0;
exports.productName = productName;
exports.recordTypeName = recordTypeName;
exports.normalizeMac = normalizeMac;
exports.normalizeKey = normalizeKey;
exports.parseAdvertisement = parseAdvertisement;
exports.decryptRecord = decryptRecord;
exports.decodeRecord = decodeRecord;
exports.fillMissing = fillMissing;
const node_crypto_1 = require("node:crypto");
const products_1 = require("./products");
exports.VICTRON_MANUFACTURER_ID = 0x02e1;
exports.RecordType = {
    SolarCharger: 0x01,
    BatteryMonitor: 0x02,
    Inverter: 0x03,
    DcDcConverter: 0x04,
    SmartLithium: 0x05,
    InverterRs: 0x06,
    AcCharger: 0x08,
    SmartBatteryProtect: 0x09,
    LynxSmartBms: 0x0a,
    MultiRs: 0x0b,
    VeBus: 0x0c,
    DcEnergyMeter: 0x0d,
    OrionXs: 0x0f,
};
const RECORD_TYPE_NAMES = {
    0x01: 'Solar charger',
    0x02: 'Battery monitor',
    0x03: 'Inverter',
    0x04: 'DC/DC converter',
    0x05: 'Smart lithium battery',
    0x06: 'Inverter RS',
    0x07: 'GX device',
    0x08: 'AC charger',
    0x09: 'Smart BatteryProtect',
    0x0a: 'Lynx Smart BMS',
    0x0b: 'Multi RS',
    0x0c: 'VE.Bus',
    0x0d: 'DC energy meter',
    0x0f: 'Orion XS',
};
// Products that report as battery monitor, but only fill voltage and temperature.
const BATTERY_SENSE_PRODUCTS = new Set([0xa3a4, 0xa3a5]);
/** Product name for a product id, or a generic name. */
function productName(productId) {
    return products_1.VICTRON_PRODUCTS[productId] || `Victron product 0x${productId.toString(16).toUpperCase().padStart(4, '0')}`;
}
/** Name of a record type, e.g. "Solar charger". */
function recordTypeName(recordType) {
    return RECORD_TYPE_NAMES[recordType] || `Record type 0x${recordType.toString(16).padStart(2, '0')}`;
}
/** Normalize a MAC to "aa:bb:cc:dd:ee:ff", or return '' if it is none. */
function normalizeMac(mac) {
    const hex = (typeof mac === 'string' ? mac : '').toLowerCase().replace(/[^0-9a-f]/g, '');
    return hex.length === 12 ? hex.replace(/(..)(?!$)/g, '$1:') : '';
}
/** Normalize an encryption key to 32 lowercase hex digits, or return '' if it is none. */
function normalizeKey(key) {
    const hex = (typeof key === 'string' ? key : '').toLowerCase().replace(/[\s:-]/g, '');
    return /^[0-9a-f]{32}$/.test(hex) ? hex : '';
}
/**
 * Split the manufacturer data of a Victron advertisement. Accepts the data
 * with or without the leading company id. Returns null for other
 * advertisements (other manufacturers, other Victron frames, too short).
 */
function parseAdvertisement(manufacturerData) {
    if (!manufacturerData) {
        return null;
    }
    let data = manufacturerData;
    if (data.length >= 2 && data.readUInt16LE(0) === exports.VICTRON_MANUFACTURER_ID) {
        data = data.subarray(2);
    }
    // prefix (2) + product (2) + record type (1) + nonce (2) + key check (1) + at least one byte
    if (data.length < 9 || data[0] !== 0x10) {
        return null;
    }
    return {
        productId: data.readUInt16LE(2),
        recordType: data[4],
        nonce: data.readUInt16LE(5),
        keyCheck: data[7],
        encrypted: data.subarray(8),
    };
}
/** Decrypt the record. Returns null if the key does not belong to the device. */
function decryptRecord(adv, key) {
    if (key.length !== 16 || adv.keyCheck !== key[0]) {
        return null;
    }
    const iv = Buffer.alloc(16);
    iv.writeUInt16LE(adv.nonce, 0);
    const decipher = (0, node_crypto_1.createDecipheriv)('aes-128-ctr', key, iv);
    return Buffer.concat([decipher.update(adv.encrypted), decipher.final()]);
}
/** Reads a little-endian bit field, least significant bit first. Bits past the end read as 1 ("not available"). */
class BitReader {
    data;
    pos = 0;
    constructor(data) {
        this.data = data;
    }
    /** Raw unsigned value of the next `bits` bits. */
    raw(bits) {
        let value = 0;
        for (let i = 0; i < bits; i++) {
            const byte = this.pos >> 3;
            const bit = byte < this.data.length ? (this.data[byte] >> (this.pos & 7)) & 1 : 1;
            value += bit * 2 ** i;
            this.pos++;
        }
        return value;
    }
    /** Unsigned value; null if all bits are set (not available). */
    unsigned(bits) {
        const value = this.raw(bits);
        return value === 2 ** bits - 1 ? null : value;
    }
    /** Signed (two's complement) value; null for the largest positive value (not available). */
    signed(bits) {
        const value = this.raw(bits);
        if (value === 2 ** (bits - 1) - 1) {
            return null;
        }
        return toSigned(value, bits);
    }
    skip(bits) {
        this.pos += bits;
    }
}
function toSigned(value, bits) {
    return value >= 2 ** (bits - 1) ? value - 2 ** bits : value;
}
/** Scale and round away floating point noise (e.g. 12.530000000000001). */
function scale(value, factor, offset = 0) {
    if (value === null) {
        return null;
    }
    return Math.round((value * factor + offset) * 1000) / 1000;
}
function kelvinToCelsius(value) {
    return value === null ? null : Math.round((value / 100 - 273.15) * 100) / 100;
}
// ---- enumerations ---------------------------------------------------------
exports.OPERATION_MODES = {
    0: 'Off',
    1: 'Low power',
    2: 'Fault',
    3: 'Bulk',
    4: 'Absorption',
    5: 'Float',
    6: 'Storage',
    7: 'Equalize (manual)',
    8: 'Passthru',
    9: 'Inverting',
    10: 'Assisting',
    11: 'Power supply',
    244: 'Sustain',
    245: 'Starting up',
    246: 'Repeated absorption',
    247: 'Auto equalize / recondition',
    248: 'BatterySafe',
    249: 'Active',
    252: 'External control',
};
exports.CHARGER_ERRORS = {
    0: 'No error',
    1: 'Battery temperature too high',
    2: 'Battery voltage too high',
    3: 'Remote temperature sensor failure',
    4: 'Remote temperature sensor failure',
    5: 'Remote temperature sensor failure (connection lost)',
    6: 'Remote battery voltage sense failure',
    7: 'Remote battery voltage sense failure',
    8: 'Remote battery voltage sense failure (connection lost)',
    11: 'Battery high ripple voltage',
    14: 'Battery temperature too low',
    17: 'Charger temperature too high',
    18: 'Charger over current',
    20: 'Bulk time limit exceeded',
    21: 'Current sensor issue',
    22: 'Internal temperature sensor failure',
    23: 'Internal temperature sensor failure',
    24: 'Fan failure',
    26: 'Terminals overheated',
    27: 'Charger short circuit',
    28: 'Power stage issue',
    29: 'Over-charge protection',
    33: 'PV over-voltage',
    34: 'PV over-current',
    35: 'PV over-power',
    38: 'Input shutdown (battery over-voltage)',
    39: 'Input shutdown (current flow during off mode)',
    40: 'PV input failed to shut down',
    41: 'Inverter shutdown (PV isolation)',
    42: 'Inverter shutdown (PV isolation)',
    43: 'Inverter shutdown (ground fault)',
    50: 'Inverter overload',
    51: 'Inverter temperature too high',
    52: 'Inverter peak current',
    53: 'Inverter output voltage',
    54: 'Inverter output voltage',
    55: 'Inverter self test failed',
    56: 'Inverter self test failed',
    57: 'Inverter AC voltage on output',
    58: 'Inverter self test failed',
    65: 'Communication warning',
    66: 'Incompatible device',
    67: 'BMS connection lost',
    68: 'Network misconfigured',
    69: 'Network misconfigured',
    70: 'Network misconfigured',
    71: 'Network misconfigured',
    80: 'PV input shutdown',
    81: 'PV input shutdown',
    82: 'PV input shutdown',
    83: 'PV input shutdown',
    84: 'PV input shutdown',
    85: 'PV input shutdown',
    86: 'PV input shutdown',
    87: 'PV input shutdown',
    114: 'CPU temperature too high',
    116: 'Factory calibration data lost',
    117: 'Invalid or incompatible firmware',
    119: 'Settings data lost',
    121: 'Tester fail',
    200: 'Internal DC voltage error',
    201: 'Internal DC voltage error',
    202: 'PV residual current sensor self-test failure',
    203: 'Internal supply voltage error',
    205: 'Internal supply voltage error',
    212: 'Internal supply voltage error',
    215: 'Internal supply voltage error',
};
const ALARM_REASONS = [
    [0x0001, 'Low voltage'],
    [0x0002, 'High voltage'],
    [0x0004, 'Low SoC'],
    [0x0008, 'Low starter voltage'],
    [0x0010, 'High starter voltage'],
    [0x0020, 'Low temperature'],
    [0x0040, 'High temperature'],
    [0x0080, 'Mid voltage'],
    [0x0100, 'Overload'],
    [0x0200, 'DC ripple'],
    [0x0400, 'Low AC output voltage'],
    [0x0800, 'High AC output voltage'],
    [0x1000, 'Short circuit'],
    [0x2000, 'BMS lockout'],
];
const OFF_REASONS = [
    [0x0001, 'No input power'],
    [0x0002, 'Switched off (power switch)'],
    [0x0004, 'Switched off (device mode register)'],
    [0x0008, 'Remote input'],
    [0x0010, 'Protection active'],
    [0x0020, 'Pay-as-you-go out of credit'],
    [0x0040, 'BMS'],
    [0x0080, 'Engine shutdown detection'],
    [0x0100, 'Analysing input voltage'],
];
exports.AUX_MODES = {
    0: 'Starter voltage',
    1: 'Midpoint voltage',
    2: 'Temperature',
    3: 'Disabled',
};
exports.AC_IN_STATES = { 0: 'AC in 1', 1: 'AC in 2', 2: 'Not connected' };
exports.ALARM_LEVELS = { 0: 'No alarm', 1: 'Warning', 2: 'Alarm' };
exports.OUTPUT_STATES = { 0: 'Shutdown', 1: 'On', 4: 'Off' };
exports.BALANCER_STATES = { 0: 'Unknown', 1: 'Balanced', 2: 'Balancing', 3: 'Imbalance' };
exports.METER_TYPES = {
    [-9]: 'Solar charger',
    [-8]: 'Wind charger',
    [-7]: 'Shaft generator',
    [-6]: 'Alternator',
    [-5]: 'Fuel cell',
    [-4]: 'Water generator',
    [-3]: 'DC/DC charger',
    [-2]: 'AC charger',
    [-1]: 'Generic source',
    1: 'Generic load',
    2: 'Electric drive',
    3: 'Fridge',
    4: 'Water pump',
    5: 'Bilge pump',
    6: 'DC system',
    7: 'Inverter',
    8: 'Water heater',
};
/** Text of the bits set in a flag field, e.g. "Low voltage, Low SoC"; '' if none. */
function flagsText(value, flags) {
    if (value === null) {
        return null;
    }
    const names = flags.filter(([bit]) => value & bit).map(([, name]) => name);
    const known = flags.reduce((all, [bit]) => all | bit, 0);
    // `>>> 0` keeps 32-bit fields (off reasons) unsigned
    const unknown = (value & ~known) >>> 0;
    if (unknown) {
        names.push(`0x${unknown.toString(16)}`);
    }
    return names.join(', ');
}
// ---- records --------------------------------------------------------------
function auxValues(aux, auxMode, values, withMidpoint) {
    if (auxMode === 0) {
        values.starterVoltage = scale(toSigned(aux, 16), 0.01);
    }
    else if (auxMode === 1 && withMidpoint) {
        values.midpointVoltage = scale(aux, 0.01);
    }
    else if (auxMode === 2) {
        values.temperature = aux === 0xffff ? null : kelvinToCelsius(aux);
    }
}
function solarCharger(r) {
    const chargeState = r.unsigned(8);
    const chargerError = r.unsigned(8);
    const batteryVoltage = r.signed(16);
    const batteryCurrent = r.signed(16);
    const yieldToday = r.unsigned(16);
    const pvPower = r.unsigned(16);
    const loadCurrent = r.unsigned(9);
    return {
        kind: 'solarCharger',
        values: {
            chargeState,
            chargerError,
            batteryVoltage: scale(batteryVoltage, 0.01),
            batteryCurrent: scale(batteryCurrent, 0.1),
            yieldToday: scale(yieldToday, 0.01),
            pvPower,
            loadCurrent: scale(loadCurrent, 0.1),
        },
    };
}
function batteryMonitor(r, productId) {
    const remainingTime = r.unsigned(16);
    const voltage = r.signed(16);
    const alarm = r.raw(16);
    const aux = r.raw(16);
    const auxMode = r.raw(2);
    if (BATTERY_SENSE_PRODUCTS.has(productId)) {
        // Smart Battery Sense: only voltage and temperature (in the aux field) are meaningful.
        return {
            kind: 'batterySense',
            values: { voltage: scale(voltage, 0.01), temperature: aux === 0xffff ? null : kelvinToCelsius(aux) },
        };
    }
    const current = r.signed(22);
    const consumedAh = r.unsigned(20);
    const soc = r.unsigned(10);
    const values = {
        remainingTime,
        voltage: scale(voltage, 0.01),
        alarm,
        alarmText: flagsText(alarm, ALARM_REASONS),
        auxMode,
        current: scale(current, 0.001),
        consumedAh: consumedAh === null ? null : scale(-consumedAh, 0.1),
        soc: scale(soc, 0.1),
    };
    auxValues(aux, auxMode, values, true);
    return { kind: 'batteryMonitor', values };
}
function inverter(r) {
    const deviceState = r.unsigned(8);
    const alarm = r.raw(16);
    const batteryVoltage = r.signed(16);
    const acApparentPower = r.unsigned(16);
    const acVoltage = r.unsigned(15);
    const acCurrent = r.unsigned(11);
    return {
        kind: 'inverter',
        values: {
            deviceState,
            alarm,
            alarmText: flagsText(alarm, ALARM_REASONS),
            batteryVoltage: scale(batteryVoltage, 0.01),
            acApparentPower,
            acVoltage: scale(acVoltage, 0.01),
            acCurrent: scale(acCurrent, 0.1),
        },
    };
}
function dcDcConverter(r) {
    const chargeState = r.unsigned(8);
    const chargerError = r.unsigned(8);
    const inputVoltage = r.unsigned(16);
    const outputVoltage = r.signed(16);
    const offReason = r.raw(32);
    return {
        kind: 'dcDcConverter',
        values: {
            chargeState,
            chargerError,
            inputVoltage: scale(inputVoltage, 0.01),
            outputVoltage: scale(outputVoltage, 0.01),
            offReason,
            offReasonText: flagsText(offReason, OFF_REASONS),
        },
    };
}
function smartLithium(r) {
    const bmsFlags = r.raw(32);
    const errorFlags = r.raw(16);
    const values = { bmsFlags, errorFlags };
    for (let i = 1; i <= 8; i++) {
        // 0 = at most 2.60 V, 0x7E = at least 3.86 V, 0x7F = not available
        values[`cell${i}Voltage`] = scale(r.unsigned(7), 0.01, 2.6);
    }
    const batteryVoltage = r.unsigned(12);
    const balancerStatus = r.unsigned(4);
    const batteryTemperature = r.unsigned(7);
    values.batteryVoltage = scale(batteryVoltage, 0.01);
    values.balancerStatus = balancerStatus;
    values.batteryTemperature = scale(batteryTemperature, 1, -40);
    return { kind: 'smartLithium', values };
}
function acCharger(r) {
    const chargeState = r.unsigned(8);
    const chargerError = r.unsigned(8);
    const values = { chargeState, chargerError };
    for (let i = 1; i <= 3; i++) {
        values[`output${i}Voltage`] = scale(r.unsigned(13), 0.01);
        values[`output${i}Current`] = scale(r.unsigned(11), 0.1);
    }
    values.temperature = scale(r.unsigned(7), 1, -40);
    values.acCurrent = scale(r.unsigned(9), 0.1);
    return { kind: 'acCharger', values };
}
function smartBatteryProtect(r) {
    const deviceState = r.unsigned(8);
    const outputState = r.unsigned(8);
    const chargerError = r.unsigned(8);
    const alarm = r.raw(16);
    const warning = r.raw(16);
    const inputVoltage = r.signed(16);
    const outputVoltage = r.unsigned(16);
    const offReason = r.raw(32);
    return {
        kind: 'smartBatteryProtect',
        values: {
            deviceState,
            outputState,
            chargerError,
            alarm,
            alarmText: flagsText(alarm, ALARM_REASONS),
            warning,
            warningText: flagsText(warning, ALARM_REASONS),
            inputVoltage: scale(inputVoltage, 0.01),
            outputVoltage: scale(outputVoltage, 0.01),
            offReason,
            offReasonText: flagsText(offReason, OFF_REASONS),
        },
    };
}
function lynxSmartBms(r) {
    const errorFlags = r.raw(8);
    const remainingTime = r.unsigned(16);
    const voltage = r.signed(16);
    const current = r.signed(16);
    const ioStatus = r.raw(16);
    const alarmFlags = r.raw(18);
    const soc = r.unsigned(10);
    const consumedAh = r.unsigned(20);
    const batteryTemperature = r.unsigned(7);
    return {
        kind: 'lynxSmartBms',
        values: {
            errorFlags,
            remainingTime,
            voltage: scale(voltage, 0.01),
            current: scale(current, 0.1),
            ioStatus,
            alarmFlags,
            soc: scale(soc, 0.1),
            consumedAh: scale(consumedAh, 0.1),
            batteryTemperature: scale(batteryTemperature, 1, -40),
        },
    };
}
function multiRs(r) {
    const deviceState = r.unsigned(8);
    const chargerError = r.unsigned(8);
    const batteryCurrent = r.signed(16);
    const batteryVoltage = r.unsigned(14);
    const acInState = r.unsigned(2);
    const acInPower = r.signed(16);
    const acOutPower = r.signed(16);
    const pvPower = r.unsigned(16);
    const yieldToday = r.unsigned(16);
    return {
        kind: 'multiRs',
        values: {
            deviceState,
            chargerError,
            batteryCurrent: scale(batteryCurrent, 0.1),
            batteryVoltage: scale(batteryVoltage, 0.01),
            acInState,
            acInPower,
            acOutPower,
            pvPower,
            yieldToday: scale(yieldToday, 0.01),
        },
    };
}
function veBus(r) {
    const deviceState = r.unsigned(8);
    const vebusError = r.unsigned(8);
    const batteryCurrent = r.signed(16);
    const batteryVoltage = r.unsigned(14);
    const acInState = r.unsigned(2);
    const acInPower = r.signed(19);
    const acOutPower = r.signed(19);
    const alarmLevel = r.unsigned(2);
    const batteryTemperature = r.unsigned(7);
    const soc = r.unsigned(7);
    return {
        kind: 'veBus',
        values: {
            deviceState,
            vebusError,
            batteryCurrent: scale(batteryCurrent, 0.1),
            batteryVoltage: scale(batteryVoltage, 0.01),
            acInState,
            acInPower,
            acOutPower,
            alarmLevel,
            batteryTemperature: scale(batteryTemperature, 1, -40),
            soc,
        },
    };
}
function dcEnergyMeter(r) {
    const meterType = toSigned(r.raw(16), 16);
    const voltage = r.signed(16);
    const alarm = r.raw(16);
    const aux = r.raw(16);
    const auxMode = r.raw(2);
    const current = r.signed(22);
    const values = {
        meterType,
        voltage: scale(voltage, 0.01),
        alarm,
        alarmText: flagsText(alarm, ALARM_REASONS),
        auxMode,
        current: scale(current, 0.001),
    };
    auxValues(aux, auxMode, values, false);
    return { kind: 'dcEnergyMeter', values };
}
function orionXs(r) {
    const chargeState = r.unsigned(8);
    const chargerError = r.unsigned(8);
    const outputVoltage = r.unsigned(16);
    const outputCurrent = r.unsigned(16);
    const inputVoltage = r.unsigned(16);
    const inputCurrent = r.unsigned(16);
    const offReason = r.raw(32);
    return {
        kind: 'orionXs',
        values: {
            chargeState,
            chargerError,
            outputVoltage: scale(outputVoltage, 0.01),
            outputCurrent: scale(outputCurrent, 0.1),
            inputVoltage: scale(inputVoltage, 0.01),
            inputCurrent: scale(inputCurrent, 0.1),
            offReason,
            offReasonText: flagsText(offReason, OFF_REASONS),
        },
    };
}
/** Decode a decrypted record. Returns null for record types not supported (yet). */
function decodeRecord(recordType, productId, decrypted) {
    const r = new BitReader(decrypted);
    switch (recordType) {
        case exports.RecordType.SolarCharger:
            return solarCharger(r);
        case exports.RecordType.BatteryMonitor:
            return batteryMonitor(r, productId);
        case exports.RecordType.Inverter:
            return inverter(r);
        case exports.RecordType.DcDcConverter:
            return dcDcConverter(r);
        case exports.RecordType.SmartLithium:
            return smartLithium(r);
        case exports.RecordType.AcCharger:
            return acCharger(r);
        case exports.RecordType.SmartBatteryProtect:
            return smartBatteryProtect(r);
        case exports.RecordType.LynxSmartBms:
            return lynxSmartBms(r);
        case exports.RecordType.MultiRs:
            return multiRs(r);
        case exports.RecordType.VeBus:
            return veBus(r);
        case exports.RecordType.DcEnergyMeter:
            return dcEnergyMeter(r);
        case exports.RecordType.OrionXs:
            return orionXs(r);
        default:
            return null;
    }
}
/**
 * A record without the values that depend on the settings of the device, e.g. `temperature` after the aux input was
 * switched to the starter battery: set them to null, so their states do not keep the last value for ever.
 *
 * @param values values of the record
 * @param known values the device has a state for
 */
function fillMissing(values, known) {
    const out = { ...values };
    for (const key of known) {
        if (!(key in out)) {
            out[key] = null;
        }
    }
    return out;
}
const V = (name, role = 'value.voltage') => ({ name, type: 'number', role, unit: 'V' });
const A = (name) => ({ name, type: 'number', role: 'value.current', unit: 'A' });
const W = (name, role = 'value.power') => ({ name, type: 'number', role, unit: 'W' });
const C = (name) => ({ name, type: 'number', role: 'value.temperature', unit: '°C' });
const N = (name, states) => ({
    name,
    type: 'number',
    role: 'value',
    ...(states ? { states } : {}),
});
const T = (name) => ({ name, type: 'string', role: 'text' });
/** Name, type, role and unit of every value a record can carry. */
exports.VALUE_DEFINITIONS = {
    chargeState: N('Charge state', exports.OPERATION_MODES),
    deviceState: N('Device state', exports.OPERATION_MODES),
    chargerError: N('Error', exports.CHARGER_ERRORS),
    vebusError: N('VE.Bus error'),
    batteryVoltage: V('Battery voltage'),
    batteryCurrent: A('Battery current'),
    yieldToday: { name: 'Yield today', type: 'number', role: 'value.energy.produced', unit: 'kWh' },
    pvPower: W('PV power', 'value.power.produced'),
    loadCurrent: A('Load output current'),
    remainingTime: { name: 'Time to go', type: 'number', role: 'value.interval', unit: 'min' },
    voltage: V('Voltage'),
    current: A('Current'),
    consumedAh: { name: 'Consumed Ah', type: 'number', role: 'value', unit: 'Ah' },
    soc: { name: 'State of charge', type: 'number', role: 'value.battery', unit: '%' },
    alarm: N('Alarm reasons (bits)'),
    alarmText: T('Alarm reasons'),
    warning: N('Warning reasons (bits)'),
    warningText: T('Warning reasons'),
    auxMode: N('Aux input mode', exports.AUX_MODES),
    starterVoltage: V('Starter battery voltage'),
    midpointVoltage: V('Midpoint voltage'),
    temperature: C('Temperature'),
    batteryTemperature: C('Battery temperature'),
    acApparentPower: { name: 'AC apparent power', type: 'number', role: 'value.power', unit: 'VA' },
    acVoltage: V('AC voltage'),
    acCurrent: A('AC current'),
    inputVoltage: V('Input voltage'),
    inputCurrent: A('Input current'),
    outputVoltage: V('Output voltage'),
    outputCurrent: A('Output current'),
    offReason: N('Off reasons (bits)'),
    offReasonText: T('Off reasons'),
    bmsFlags: N('BMS flags'),
    errorFlags: N('Error flags'),
    balancerStatus: N('Balancer status', exports.BALANCER_STATES),
    output1Voltage: V('Output 1 voltage'),
    output1Current: A('Output 1 current'),
    output2Voltage: V('Output 2 voltage'),
    output2Current: A('Output 2 current'),
    output3Voltage: V('Output 3 voltage'),
    output3Current: A('Output 3 current'),
    outputState: N('Output state', exports.OUTPUT_STATES),
    ioStatus: N('I/O status (bits)'),
    alarmFlags: N('Alarm flags'),
    acInState: N('Active AC input', exports.AC_IN_STATES),
    acInPower: W('AC input power'),
    acOutPower: W('AC output power'),
    alarmLevel: N('Alarm', exports.ALARM_LEVELS),
    meterType: N('Meter type', exports.METER_TYPES),
};
for (let i = 1; i <= 8; i++) {
    exports.VALUE_DEFINITIONS[`cell${i}Voltage`] = V(`Cell ${i} voltage`);
}
//# sourceMappingURL=victron.js.map