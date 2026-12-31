// The adapter itself, with the objects and states in memory (see test/lib/fake-adapter.js)
const assert = require('node:assert/strict');
const { loadAdapter } = require('../lib/fake-adapter');

const createAdapter = loadAdapter();

const INSTANCE = 'system.adapter.victron-ble.0';
const KEY = 'aff4d0995b7d1e176c0c33ecb9e70dcd';
const SHUNT = { enabled: true, name: 'Shunt', mac: 'aa:bb:cc:dd:ee:02', key: KEY };
const ID = 'aabbccddee02';
// SmartShunt without an aux input, so without temperature and starterVoltage (see victron.test.js)
const RECORD = Buffer.from('100289a302b040af925d09a4d89aa0128bdef48c6298a9', 'hex');

describe('Adapter', () => {
    let objects;
    let states;
    let adapter;
    let subscription;

    /** Start the instance with these devices; objects and states stay from one start to the next */
    async function start(devices) {
        if (devices) {
            objects.set(INSTANCE, { _id: INSTANCE, type: 'instance', native: { updateInterval: 5, devices } });
        }
        adapter = createAdapter({ objects, states });
        adapter.config.source = 'gateway';
        // like js-controller 7.2.4, which decrypts the keys itself and turns plain text into garbage
        for (const device of adapter.config.devices) {
            device.key = adapter.decrypt(device.key);
        }
        adapter.sendTo = (_instance, _command, _message, callback) => callback({ ok: true });
        adapter.subscribeForeignStatesAsync = async () => undefined;
        adapter.unsubscribeForeignStatesAsync = async () => undefined;
        adapter.getForeignStateAsync = async () => ({ val: true, ack: true });
        await adapter.onReady();
        subscription = adapter.onPacket.bind(adapter);
    }

    const packet = (data = RECORD) => ({
        address: SHUNT.mac,
        rssi: -70,
        ts: Date.now(),
        manufacturerData: Buffer.concat([Buffer.from([0xe1, 0x02]), data]),
    });

    const flush = () => adapter.flush(adapter.devices.get(SHUNT.mac), Date.now());
    const value = id => states.get(`victron-ble.0.${ID}.${id}`)?.val;
    const object = id => objects.get(`victron-ble.0.${id}`);

    beforeEach(() => {
        objects = new Map();
        states = new Map();
    });

    it('encrypts plain-text keys once and uses them', async () => {
        await start([SHUNT]);
        const stored = objects.get(INSTANCE).native.devices[0].key;
        assert.match(stored, /^\$\/aes-192-cbc:/);
        assert.equal(adapter.config.devices[0].key, KEY);
        assert.equal(adapter.devices.get(SHUNT.mac).key.toString('hex'), KEY);

        await start();
        assert.equal(objects.get(INSTANCE).native.devices[0].key, stored, 'not converted again');
        assert.equal(adapter.devices.get(SHUNT.mac).key.toString('hex'), KEY);
        assert.deepEqual(adapter.texts('warn'), []);
    });

    it('saves changes of the device manager with encrypted keys', async () => {
        await start([SHUNT]);
        adapter.setTimeout = callback => callback();
        adapter.setForeignObject = (id, obj) => objects.set(id, obj);
        await adapter.updateDevices(list => list.map(d => ({ ...d, name: 'Battery' })));
        assert.equal(adapter.config.devices[0].key, KEY, 'the device manager still sees the key');
        const [device] = objects.get(INSTANCE).native.devices;
        assert.equal(device.name, 'Battery');
        assert.equal(adapter.decrypt(device.key), KEY);
    });

    it('writes reachable and unreachable', async () => {
        await start([SHUNT]);
        assert.equal(object(`${ID}.unreachable`).common.role, 'indicator.maintenance.unreach');
        subscription(packet());
        await flush();
        assert.equal(value('reachable'), true);
        assert.equal(value('unreachable'), false);
        assert.equal(typeof value('voltage'), 'number');
        await adapter.flush(adapter.devices.get(SHUNT.mac), Date.now() + 120_000);
        assert.equal(value('reachable'), false);
        assert.equal(value('unreachable'), true);
    });

    it('keeps the objects of a disabled device and marks it as not received', async () => {
        await start([SHUNT]);
        subscription(packet());
        await flush();
        await start([{ ...SHUNT, enabled: false }]);
        assert.ok(object(ID));
        assert.ok(object(`${ID}.voltage`));
        assert.equal(value('reachable'), false);
        assert.equal(value('unreachable'), true);
    });

    it('deletes the objects of a deleted device, but not custom settings', async () => {
        await start([SHUNT]);
        object(`${ID}.reachable`).common.custom = { 'history.0': { enabled: true } };
        await start([]);
        assert.ok(object(ID));
        assert.equal(adapter.texts('warn').length, 1);
        assert.equal(value('unreachable'), true);

        delete object(`${ID}.reachable`).common.custom;
        await start([]);
        assert.deepEqual(
            [...objects.keys()].filter(id => id.startsWith('victron-ble.0.')),
            [],
        );
    });

    it('keeps a state name of the user, but updates the role', async () => {
        await start([SHUNT]);
        object(`${ID}.rssi`).common.name = 'My name';
        object(`${ID}.rssi`).common.role = 'value';
        await start();
        assert.equal(object(`${ID}.rssi`).common.name, 'My name');
        assert.equal(object(`${ID}.rssi`).common.role, 'value.rssi');
    });

    it('sets a value the device no longer sends to null', async () => {
        await start([SHUNT]);
        await adapter.setObjectAsync(`${ID}.temperature`, { type: 'state', common: { name: 'T' }, native: {} });
        await adapter.setStateAsync(`${ID}.temperature`, 21, true);
        await start();
        subscription(packet());
        await flush();
        assert.equal(value('temperature'), null);
        assert.equal(object(`${ID}.starterVoltage`), undefined, 'no state for a value that was never sent');
    });

    it('does not lose values received while the states are written', async () => {
        await start([SHUNT]);
        const device = adapter.devices.get(SHUNT.mac);
        subscription(packet());
        const extendObject = adapter.extendObjectAsync.bind(adapter);
        adapter.extendObjectAsync = async (...args) => {
            adapter.extendObjectAsync = extendObject;
            device.pending = { ...device.pending, voltage: 99 };
            return extendObject(...args);
        };
        await flush();
        assert.notEqual(value('voltage'), 99);
        await flush();
        assert.equal(value('voltage'), 99);
    });

    it('tries again if the source cannot be opened', async () => {
        await start([SHUNT]);
        const timers = [];
        adapter.setTimeout = callback => timers.push(callback);
        let fail = true;
        adapter.source = {
            describe: () => 'test',
            subscribe: async () => {
                if (fail) {
                    throw new Error('no controller');
                }
            },
            stop: async () => undefined,
        };
        adapter.logged = [];
        await adapter.startReceiving();
        assert.match(adapter.texts('error')[0], /no controller/);
        await adapter.startReceiving(true);
        assert.equal(adapter.texts('error').length, 1, 'logged once');
        assert.equal(timers.length, 2);
        fail = false;
        await adapter.startReceiving(true);
        assert.equal(timers.length, 2);
        assert.match(adapter.texts('info')[0], /^Listening for 1/);
    });
});
