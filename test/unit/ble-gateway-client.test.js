// The gateway is watched by its `alive` state: only its own reports count, not commands
const assert = require('node:assert/strict');
const { BleGatewayClient } = require('../../build/lib/ble-gateway-client');

const ALIVE = 'system.adapter.ble-gateway.0.alive';

describe('BleGatewayClient', () => {
    let client;

    beforeEach(async () => {
        const noop = () => undefined;
        client = new BleGatewayClient(
            {
                log: { info: noop, warn: noop, error: noop, debug: noop },
                setTimeout: noop,
                clearTimeout: noop,
                sendTo: (_instance, _command, _message, callback) => callback({ ok: true }),
                subscribeForeignStatesAsync: () => Promise.resolve(),
                getForeignStateAsync: () => Promise.resolve({ val: true, ack: true }),
            },
            'ble-gateway.0',
        );
        await client.subscribe('test', { manufacturerId: 1 }, noop);
        assert.equal(client.isGatewayAlive(), true);
    });

    it('ignores a command to stop the gateway', () => {
        client.handleStateChange(ALIVE, { val: false, ack: false });
        assert.equal(client.isGatewayAlive(), true);
    });

    it('notices that the gateway stopped and started', () => {
        client.handleStateChange(ALIVE, { val: false, ack: true });
        assert.equal(client.isGatewayAlive(), false);
        client.handleStateChange(ALIVE, { val: true, ack: false });
        assert.equal(client.isGatewayAlive(), false);
        client.handleStateChange(ALIVE, { val: true, ack: true });
        assert.equal(client.isGatewayAlive(), true);
    });

    it('notices an expired alive state', () => {
        client.handleStateChange(ALIVE, null);
        assert.equal(client.isGatewayAlive(), false);
    });
});
