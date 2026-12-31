const path = require('node:path');
const assert = require('node:assert/strict');
const { tests } = require('@iobroker/testing');

const SOLAR = 'aa:bb:cc:dd:ee:01';
const SHUNT = 'aa:bb:cc:dd:ee:02';

// Start the adapter in a fresh js-controller and check that it runs.
// See https://github.com/ioBroker/testing for options.
tests.integration(path.join(__dirname, '..'), {
    defineAdditionalTests({ suite }) {
        // Two configured devices, received through a ble-gateway that is not installed:
        // the adapter waits for it, so no Bluetooth is needed here.
        suite('Device manager', getHarness => {
            let harness;

            const request = (command, message) =>
                new Promise((resolve, reject) => {
                    const timer = setTimeout(() => reject(new Error(`No answer to ${command}`)), 10000);
                    harness.sendTo('victron-ble.0', command, message, answer => {
                        clearTimeout(timer);
                        resolve(answer);
                    });
                });

            before(async function () {
                this.timeout(60000);
                harness = getHarness();
                await harness.changeAdapterConfig('victron-ble', {
                    native: {
                        source: 'gateway',
                        gatewayInstance: 'ble-gateway.0',
                        updateInterval: 5,
                        devices: [
                            { enabled: true, name: 'Roof', mac: SOLAR, key: 'adeccb947395801a4dd45a2eaa44bf17' },
                            { enabled: true, name: 'Shunt', mac: SHUNT.toUpperCase(), key: '' },
                        ],
                    },
                });
                await harness.startAdapterAndWait();
                // The adapter is alive before it created its objects: wait for the last one
                let device;
                for (let i = 0; i < 50 && !device; i++) {
                    await new Promise(resolve => setTimeout(resolve, 200));
                    if (await harness.objects.getObjectAsync('victron-ble.0.aabbccddee02.deviceType')) {
                        device = await harness.objects.getObjectAsync('victron-ble.0.aabbccddee01');
                    }
                }
                assert.ok(device, 'device objects created');
                // As if the solar charger had sent its first record
                device.native = { ...device.native, productId: 0xa042, recordType: 0x01 };
                await harness.objects.setObjectAsync(device._id, device);
                for (const [id, unit] of [
                    ['pvPower', 'W'],
                    ['batteryVoltage', 'V'],
                ]) {
                    await harness.objects.setObjectAsync(`victron-ble.0.aabbccddee01.${id}`, {
                        type: 'state',
                        common: { name: id, type: 'number', role: 'value', read: true, write: false, unit },
                        native: {},
                    });
                }
            });

            it('created the device objects', async () => {
                const solar = await harness.objects.getObjectAsync('victron-ble.0.aabbccddee01');
                assert.equal(solar?.type, 'device');
                assert.equal(solar.common.name, 'Roof');
                const reachable = await harness.objects.getObjectAsync('victron-ble.0.aabbccddee02.reachable');
                assert.equal(reachable?.common.role, 'indicator.reachable');
                const unreachable = await harness.objects.getObjectAsync('victron-ble.0.aabbccddee02.unreachable');
                assert.equal(unreachable?.common.role, 'indicator.maintenance.unreach');
            });

            it('encrypted the plain-text key of the settings', async () => {
                const instance = await harness.objects.getObjectAsync('system.adapter.victron-ble.0');
                assert.deepEqual(instance.encryptedNative, ['devices.key']);
                assert.match(instance.native.devices[0].key, /^\$\/aes-192-cbc:/);
                assert.equal(instance.native.devices[1].key, '');
            });

            it('answers dm:instanceInfo', async () => {
                const info = await request('dm:instanceInfo', null);
                assert.equal(info.apiVersion, 'v3');
                assert.deepEqual(
                    info.actions.map(a => a.id),
                    ['search'],
                );
            });

            it('lists the configured devices with their values', async () => {
                const { add, total } = await request('dm:loadDevices', null);
                assert.equal(total, 2);
                assert.deepEqual(
                    add.map(d => d.id),
                    [SOLAR, SHUNT],
                );
                const solar = add[0];
                assert.equal(solar.name, 'Roof');
                assert.equal(solar.manufacturer, 'Victron Energy');
                assert.deepEqual(solar.model, { stateId: 'victron-ble.0.aabbccddee01.model' });
                assert.equal(solar.status.connection.stateId, 'victron-ble.0.aabbccddee01.reachable');
                assert.deepEqual(
                    solar.indicators.map(i => [i.id, i.value.stateId, i.unit]),
                    [
                        ['pv', 'victron-ble.0.aabbccddee01.pvPower', 'W'],
                        ['voltage', 'victron-ble.0.aabbccddee01.batteryVoltage', 'V'],
                    ],
                );
                assert.deepEqual(
                    solar.actions.map(a => a.id),
                    ['enable/disable', 'edit', 'delete'],
                );
                assert.notEqual(solar.icon, add[1].icon, 'the solar charger has its own icon');
                assert.deepEqual(add[1].indicators, []);
            });

            it('shows the details of a device', async () => {
                const details = await request('dm:deviceDetails', SOLAR);
                const items = details.schema.items;
                assert.equal(items.pvPower.oid, 'victron-ble.0.aabbccddee01.pvPower');
                assert.equal(items._mac.data, SOLAR);
                assert.equal(items._key.data.en, 'set');

                const shunt = await request('dm:deviceDetails', SHUNT);
                assert.ok(shunt.schema.items._none, 'no values yet');
                assert.equal(shunt.schema.items._key.data.en, 'missing');
            });
        });
    },
});
