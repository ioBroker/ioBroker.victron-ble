// Objects of deleted devices: removed only if the user made no settings on them
const assert = require('node:assert/strict');
const { removeDeviceObjects } = require('../../build/lib/object-cleanup');

function fakeAdapter(states, error) {
    const calls = { info: [], warn: [], deleted: [] };
    return {
        calls,
        namespace: 'test.0',
        log: { info: m => calls.info.push(m), warn: m => calls.warn.push(m) },
        getObjectViewAsync: (design, search, { startkey, endkey }) =>
            error
                ? Promise.reject(error)
                : Promise.resolve({
                      rows: Object.entries(states)
                          .filter(([id]) => id >= startkey && id <= endkey)
                          .map(([id, custom]) => ({ id, value: { _id: id, common: { name: id, custom } } })),
                  }),
        delObjectAsync: (id, options) => {
            calls.deleted.push([id, options]);
            return Promise.resolve();
        },
    };
}

describe('removeDeviceObjects', () => {
    it('deletes a device without custom settings', async () => {
        const adapter = fakeAdapter({
            'test.0.dev1.voltage': undefined,
            'test.0.dev1.current': {},
            'test.0.dev1.soc': { 'history.0': null },
            // not below the device
            'test.0.dev10.voltage': { 'history.0': { enabled: true } },
        });
        assert.equal(await removeDeviceObjects(adapter, 'dev1'), true);
        assert.deepEqual(adapter.calls.deleted, [['dev1', { recursive: true }]]);
        assert.equal(adapter.calls.warn.length, 0);
    });

    it('keeps a device with custom settings and warns', async () => {
        const adapter = fakeAdapter({
            'test.0.dev1.voltage': { 'history.0': { enabled: true } },
            'test.0.dev1.current': undefined,
        });
        assert.equal(await removeDeviceObjects(adapter, 'dev1'), false);
        assert.deepEqual(adapter.calls.deleted, []);
        assert.equal(adapter.calls.warn.length, 1);
        assert.match(adapter.calls.warn[0], /dev1 .*kept.*voltage/);
        assert.doesNotMatch(adapter.calls.warn[0], /current/);
    });

    it('deletes nothing if the states cannot be read', async () => {
        const adapter = fakeAdapter({}, new Error('no connection'));
        assert.equal(await removeDeviceObjects(adapter, 'dev1'), false);
        assert.deepEqual(adapter.calls.deleted, []);
        assert.match(adapter.calls.warn[0], /no connection/);
    });
});
