// The own-controller source hands each advertisement only to the subscriptions
// whose manufacturer and MAC filter match. Tested without a controller: the
// subscriptions are set directly and dispatch() is called like noble would.
const assert = require('node:assert/strict');
const { DirectSource } = require('../../build/lib/source');

const VICTRON = 0x02e1;
const SOLAR = 'aa:bb:cc:dd:ee:01';
const SHUNT = 'aa:bb:cc:dd:ee:02';

function fakeAdapter() {
    const noop = () => undefined;
    return {
        log: { info: noop, warn: noop, error: noop, debug: noop },
        setTimeout: noop,
        clearTimeout: noop,
        setInterval: noop,
        clearInterval: noop,
    };
}

function advertisement(address, companyId) {
    const md = Buffer.alloc(10);
    md.writeUInt16LE(companyId, 0);
    md[2] = 0x10;
    return { address, addressType: 'public', rssi: -70, localName: 'SmartSolar', manufacturerData: md };
}

function sourceWith(subscriptions) {
    const source = new DirectSource(
        fakeAdapter(),
        '',
        () => undefined,
        () => undefined,
    );
    const received = {};
    for (const [id, filter] of Object.entries(subscriptions)) {
        received[id] = [];
        source.subscriptions.set(id, {
            manufacturerId: filter.manufacturerId,
            macs: filter.macs ? new Set(filter.macs) : null,
            handler: packet => received[id].push(packet),
        });
    }
    return { source, received };
}

describe('DirectSource', () => {
    it('passes only the configured devices of the manufacturer', () => {
        const { source, received } = sourceWith({ victron: { manufacturerId: VICTRON, macs: [SOLAR] } });
        source.dispatch(advertisement(SOLAR, VICTRON));
        source.dispatch(advertisement(SHUNT, VICTRON));
        source.dispatch(advertisement(SOLAR, 0x004c));
        assert.equal(received.victron.length, 1);
        const packet = received.victron[0];
        assert.equal(packet.address, SOLAR);
        assert.equal(packet.rssi, -70);
        assert.equal(packet.localName, 'SmartSolar');
        assert.equal(packet.manufacturerData.readUInt16LE(0), VICTRON);
        assert.equal(typeof packet.ts, 'number');
    });

    it('passes all devices of the manufacturer to a subscription without MACs', () => {
        const { source, received } = sourceWith({
            victron: { manufacturerId: VICTRON, macs: [SOLAR] },
            discover: { manufacturerId: VICTRON },
        });
        source.dispatch(advertisement(SOLAR, VICTRON));
        source.dispatch(advertisement(SHUNT, VICTRON));
        assert.equal(received.victron.length, 1);
        assert.deepEqual(
            received.discover.map(p => p.address),
            [SOLAR, SHUNT],
        );
    });

    it('ignores advertisements without manufacturer data', () => {
        const { source, received } = sourceWith({ discover: { manufacturerId: VICTRON } });
        source.dispatch({ address: SOLAR, addressType: 'public', rssi: -60 });
        source.dispatch({ address: SOLAR, addressType: 'public', rssi: -60, manufacturerData: Buffer.from([0xe1]) });
        assert.equal(received.discover.length, 0);
    });
});
