// Test vectors: real advertisements with their keys and decrypted records,
// from victron-ble by Keshav Varma (https://github.com/keshavdv/victron-ble,
// public domain). The advertisements there start after the company id.
const assert = require('node:assert/strict');
const {
    parseAdvertisement,
    decryptRecord,
    decodeRecord,
    fillMissing,
    productName,
    normalizeMac,
    normalizeKey,
} = require('../../build/lib/victron');

/** Parse an advertisement as the gateway passes it (company id 0x02E1 first) and decode it. */
function decodeAdvertisement(hex, key) {
    const adv = parseAdvertisement(Buffer.concat([Buffer.from([0xe1, 0x02]), Buffer.from(hex, 'hex')]));
    assert.ok(adv, 'advertisement not recognized');
    const decrypted = decryptRecord(adv, Buffer.from(key, 'hex'));
    assert.ok(decrypted, 'key rejected');
    return { adv, record: decodeRecord(adv.recordType, adv.productId, decrypted) };
}

function decodeDecrypted(recordType, hex, productId = 0) {
    return decodeRecord(recordType, productId, Buffer.from(hex, 'hex')).values;
}

describe('Victron advertisement', () => {
    it('accepts the manufacturer data with and without company id', () => {
        const hex = '100242a0016207adceb37b605d7e0ee21b24df5c';
        const a = parseAdvertisement(Buffer.from(hex, 'hex'));
        const b = parseAdvertisement(Buffer.from(`e102${hex}`, 'hex'));
        assert.deepEqual(a, b);
        assert.equal(a.productId, 0xa042);
        assert.equal(a.recordType, 0x01);
        assert.equal(a.nonce, 0x0762);
    });

    it('ignores other frames', () => {
        assert.equal(parseAdvertisement(Buffer.from('e1021102', 'hex')), null);
        assert.equal(parseAdvertisement(Buffer.from('e102200289a302b040af925d09', 'hex')), null);
        assert.equal(parseAdvertisement(undefined), null);
    });

    it('rejects a wrong key', () => {
        const adv = parseAdvertisement(Buffer.from('100289a302bb01af129087600b9b97bc2c32867c8238da', 'hex'));
        assert.equal(decryptRecord(adv, Buffer.from('ffffffffffffffffffffffffffffffff', 'hex')), null);
    });

    it('normalizes MAC addresses and keys', () => {
        assert.equal(normalizeMac('AA-BB-CC-DD-EE-FF'), 'aa:bb:cc:dd:ee:ff');
        assert.equal(normalizeMac('aabbccddeeff'), 'aa:bb:cc:dd:ee:ff');
        assert.equal(normalizeMac('aa:bb'), '');
        assert.equal(normalizeKey('AFF4D099 5B7D1E17 6C0C33EC B9E70DCD'), 'aff4d0995b7d1e176c0c33ecb9e70dcd');
        assert.equal(normalizeKey('xyz'), '');
    });
});

describe('Victron records from real advertisements', () => {
    it('solar charger (BlueSolar MPPT 75/15)', () => {
        const { adv, record } = decodeAdvertisement(
            '100242a0016207adceb37b605d7e0ee21b24df5c',
            'adeccb947395801a4dd45a2eaa44bf17',
        );
        assert.equal(productName(adv.productId), 'BlueSolar Charger MPPT 75/15');
        assert.equal(record.kind, 'solarCharger');
        assert.equal(record.values.chargeState, 4); // absorption
        assert.equal(record.values.chargerError, 0);
        assert.equal(record.values.batteryVoltage, 13.88);
        assert.equal(record.values.batteryCurrent, 1.4);
        assert.equal(record.values.yieldToday, 0.03);
        assert.equal(record.values.pvPower, 19);
        assert.equal(record.values.loadCurrent, 0);
    });

    it('battery monitor (SmartShunt 500A/50mV)', () => {
        const { adv, record } = decodeAdvertisement(
            '100289a302b040af925d09a4d89aa0128bdef48c6298a9',
            'aff4d0995b7d1e176c0c33ecb9e70dcd',
        );
        assert.equal(productName(adv.productId), 'SmartShunt 500A/50mV');
        assert.equal(record.kind, 'batteryMonitor');
        assert.equal(record.values.auxMode, 3);
        assert.equal(record.values.consumedAh, -50);
        assert.equal(record.values.current, 0);
        assert.equal(record.values.remainingTime, null);
        assert.equal(record.values.soc, 50);
        assert.equal(record.values.voltage, 12.53);
        assert.equal(record.values.alarm, 0);
        assert.equal(record.values.alarmText, '');
        assert.equal(record.values.temperature, undefined);
    });

    it('Smart Battery Sense', () => {
        const { adv, record } = decodeAdvertisement(
            '1000a4a3025f150d8dcbff517f30eb65e76b22a04ac4e1',
            '0da694539597f9cf6c613cde60d7bf05',
        );
        assert.equal(productName(adv.productId), 'Smart Battery Sense');
        assert.equal(record.kind, 'batterySense');
        assert.deepEqual(record.values, { voltage: 12.22, temperature: 22.5 });
    });

    it('DC energy meter (SmartShunt as DC/DC charger meter)', () => {
        const { record } = decodeAdvertisement(
            '100289a30d787fafde83ccec982199fd815286',
            'aff4d0995b7d1e176c0c33ecb9e70dcd',
        );
        assert.equal(record.kind, 'dcEnergyMeter');
        assert.equal(record.values.meterType, -3);
        assert.equal(record.values.auxMode, 0);
        assert.equal(record.values.current, 0);
        assert.equal(record.values.voltage, 12.52);
        assert.equal(record.values.starterVoltage, -0.01);
        assert.equal(record.values.alarm, 0);
    });

    it('DC/DC converter (Orion Smart 12/12-18)', () => {
        const { adv, record } = decodeAdvertisement(
            '1000c0a304121d64ca8d442b90bbdf6a8cba',
            '64ba49f1a8562e45197a8e1fe50d7658',
        );
        assert.equal(productName(adv.productId), 'Orion Smart 12V/12V-18A DC-DC Converter');
        assert.equal(record.values.chargeState, 0);
        assert.equal(record.values.chargerError, 0);
        assert.equal(record.values.inputVoltage, 13.15);
        assert.equal(record.values.outputVoltage, null);
        assert.equal(record.values.offReason, 0x80);
        assert.equal(record.values.offReasonText, 'Engine shutdown detection');
    });

    it('AC charger (Blue Smart IP22 12/30)', () => {
        const { adv, record } = decodeAdvertisement(
            '100030a308f926c1b5170a0d2280335bf12d5ed083',
            'c129cf8f75c3fe5a1655b481e205fb7d',
        );
        assert.equal(productName(adv.productId), 'Blue Smart IP22 Charger 12/30 (1)');
        assert.equal(record.values.chargeState, 6); // storage
        assert.equal(record.values.chargerError, 0);
        assert.equal(record.values.output1Voltage, 13.49);
        assert.equal(record.values.output1Current, 0.4);
        assert.equal(record.values.output2Current, null);
        assert.equal(record.values.acCurrent, null);
        assert.equal(record.values.temperature, 21);
    });

    it('Multi RS', () => {
        const { adv, record } = decodeAdvertisement(
            '100043a40bf4e434af0e46c3b8eb68e08e616993f70c',
            '346c410e8c824dd723c0f5b13b9eabc8',
        );
        assert.equal(productName(adv.productId), 'Multi RS Solar 48V/6000VA/100A');
        assert.equal(record.values.deviceState, 9); // inverting
        assert.equal(record.values.chargerError, 0);
        assert.equal(record.values.batteryCurrent, -12.8);
        assert.equal(record.values.batteryVoltage, 51.71);
        assert.equal(record.values.acInState, 2); // not connected
        assert.equal(record.values.acInPower, 0);
        assert.equal(record.values.acOutPower, 722);
        assert.equal(record.values.pvPower, 0);
        assert.equal(record.values.yieldToday, 5.32);
    });

    it('VE.Bus (MultiPlus-II) charging and inverting', () => {
        const key = 'da3f5fa2860cb1cf86ba7a6d1d16b9dd';
        let { adv, record } = decodeAdvertisement('100380270c1252dad26f0b8eb39162074d140df410', key);
        assert.equal(productName(adv.productId), 'MultiPlus-II 12/3000/120-50 2x120V');
        assert.deepEqual(record.values, {
            deviceState: 5, // float
            vebusError: 0,
            batteryCurrent: 23.2,
            batteryVoltage: 14.45,
            acInState: 0,
            acInPower: 1459,
            acOutPower: 1046,
            alarmLevel: 0,
            batteryTemperature: 32,
            soc: null,
        });
        ({ record } = decodeAdvertisement('100380270ce1b2dabd34912a6ecec963899227a220', key));
        assert.equal(record.values.deviceState, 9); // inverting
        assert.equal(record.values.batteryCurrent, -5.9);
        assert.equal(record.values.batteryVoltage, 12.43);
        assert.equal(record.values.acInState, 2);
        assert.equal(record.values.acOutPower, 45);
        assert.equal(record.values.batteryTemperature, 30);
    });

    it('Smart BatteryProtect', () => {
        const { record } = decodeAdvertisement(
            '1080b0a3093523fadedea38b1af8bcbde91ca8b6dbb60e',
            'fac570d66380b797a5b7543758be00e4',
        );
        assert.equal(record.values.deviceState, 249); // active
        assert.equal(record.values.outputState, 1); // on
        assert.equal(record.values.chargerError, 0);
        assert.equal(record.values.alarm, 0);
        assert.equal(record.values.warning, 0);
        assert.equal(record.values.inputVoltage, 13.07);
        assert.equal(record.values.outputVoltage, 13.07);
        assert.equal(record.values.offReason, 0);
    });
});

describe('Victron records from decrypted data', () => {
    it('solar charger: MPPT 100 without load output', () => {
        const v = decodeDecrypted(0x01, '0300fb09650032000901ffff31bc45ad');
        assert.equal(v.chargeState, 3);
        assert.equal(v.batteryCurrent, 10.1);
        assert.equal(v.batteryVoltage, 25.55);
        assert.equal(v.pvPower, 265);
        assert.equal(v.yieldToday, 0.5);
        assert.equal(v.loadCurrent, null);
    });

    it('battery monitor: aux input modes', () => {
        assert.equal(decodeDecrypted(0x02, 'ffffe6040000feff010000000080fe0c').midpointVoltage, 655.34);
        assert.equal(decodeDecrypted(0x02, 'ffffe6040000feff000000000080feac').starterVoltage, -0.02);
        // 0xFFFF in temperature mode means "not available"
        assert.equal(decodeDecrypted(0x02, 'ffffe6040000ffff020000000080fede').temperature, null);
        // 0x7354 = 295.24 K
        assert.equal(decodeDecrypted(0x02, 'ffffe60400005473020000000080fede').temperature, 22.09);
    });

    it('battery monitor: values of the former aux input mode become null', () => {
        const values = { voltage: 12.8, auxMode: 0, starterVoltage: 12.6 };
        assert.deepEqual(fillMissing(values, new Set(['voltage', 'auxMode', 'temperature'])), {
            ...values,
            temperature: null,
        });
        assert.deepEqual(fillMissing(values, new Set()), values, 'no state for a value the device never sent');
    });

    it('battery monitor: alarm reasons as text', () => {
        const v = decodeDecrypted(0x02, 'ffffe6040500ffff030000000080fede');
        assert.equal(v.alarm, 5);
        assert.equal(v.alarmText, 'Low voltage, Low SoC');
    });

    it('Lynx Smart BMS', () => {
        const v = decodeDecrypted(0x0a, '0040388b0afaff951555148ccf0200ffb3eaf174d6fc7a4854b8ec008609e9ca');
        assert.equal(v.errorFlags, 0);
        assert.equal(v.remainingTime, 14400);
        assert.equal(v.voltage, 26.99);
        assert.equal(v.current, -0.6);
        assert.equal(v.ioStatus, 5525);
        assert.equal(v.alarmFlags, 5205);
        assert.equal(v.soc, 99.5);
        assert.equal(v.consumedAh, 4.4);
        assert.equal(v.batteryTemperature, null);
    });

    it('smart lithium battery', () => {
        const v = decodeDecrypted(0x05, '000000060000c7e3f1f8ffffff2c35b5fab478010fd249d2ae5f6956e1f8a965');
        assert.equal(v.bmsFlags, 100663296);
        assert.equal(v.errorFlags, 0);
        assert.deepEqual(
            [1, 2, 3, 4, 5, 6, 7, 8].map(i => v[`cell${i}Voltage`]),
            [3.31, 3.31, 3.31, 3.31, null, null, null, null],
        );
        assert.equal(v.batteryVoltage, 13.24);
        assert.equal(v.balancerStatus, 3);
        assert.equal(v.batteryTemperature, 13);
    });

    it('unsupported record types', () => {
        assert.equal(decodeRecord(0x06, 0, Buffer.alloc(16)), null);
    });
});
