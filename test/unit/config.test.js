// Keys and limits of the settings
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { updateIntervalMs } = require('../../build/lib/config');
const { hasPlainKeys, readDeviceTable, readKey, storeDeviceTable } = require('../../build/lib/device-keys');

const KEY = 'adeccb947395801a4dd45a2eaa44bf17';

/** encrypt() and decrypt() like js-controller: AES with a secret of 48 hex digits, else the old XOR */
function cipherWith(secret) {
    const aes = /^[0-9a-f]{48}$/.test(secret);
    const xor = value =>
        [...value].map((c, i) => String.fromCharCode(secret.charCodeAt(i % secret.length) ^ c.charCodeAt(0))).join('');
    return {
        encrypt(value) {
            if (!aes) {
                return xor(value);
            }
            const iv = crypto.randomBytes(16);
            const cipher = crypto.createCipheriv('aes-192-cbc', Buffer.from(secret, 'hex'), iv);
            return `$/aes-192-cbc:${iv.toString('hex')}:${cipher.update(value, 'utf8', 'hex')}${cipher.final('hex')}`;
        },
        decrypt(value) {
            if (!aes || !value.startsWith('$/aes-192-cbc:')) {
                return xor(value);
            }
            const [, iv, data] = value.split(':');
            const decipher = crypto.createDecipheriv('aes-192-cbc', Buffer.from(secret, 'hex'), Buffer.from(iv, 'hex'));
            return decipher.update(data, 'hex', 'utf8') + decipher.final('utf8');
        },
    };
}

describe('Keys of the devices', () => {
    const cipher = cipherWith('0123456789abcdef'.repeat(3));

    it('converts plain-text keys once', () => {
        const old = [
            { enabled: true, name: 'Roof', mac: 'aa:bb:cc:dd:ee:01', key: KEY },
            { name: 'New', key: '' },
        ];
        assert.equal(hasPlainKeys(old, cipher), true);
        const devices = readDeviceTable(old, cipher);
        assert.deepEqual(devices, old, 'plain-text keys are read as they are');

        const stored = storeDeviceTable(devices, cipher);
        assert.match(stored[0].key, /^\$\/aes-192-cbc:/);
        assert.equal(stored[0].name, 'Roof');
        assert.equal(stored[1].key, '');
        assert.equal(
            hasPlainKeys(stored, cipher),
            false,
            'no second conversion, which would restart the instance again',
        );
        assert.deepEqual(readDeviceTable(stored, cipher), old);
        assert.equal(old[0].key, KEY, 'the table itself is not changed');
    });

    it('converts keys in other notations and texts that are no key', () => {
        for (const key of ['ADECCB94 7395801A 4DD45A2E AA44BF17', 'typo']) {
            const old = [{ mac: 'aa:bb:cc:dd:ee:01', key }];
            assert.equal(hasPlainKeys(old, cipher), true);
            const stored = storeDeviceTable(readDeviceTable(old, cipher), cipher);
            assert.equal(hasPlainKeys(stored, cipher), false);
            assert.equal(readDeviceTable(stored, cipher)[0].key, key);
        }
    });

    it('keeps a key encrypted with another secret', () => {
        const foreign = [{ key: cipherWith('fedcba9876543210'.repeat(3)).encrypt(KEY) }];
        const devices = readDeviceTable(foreign, cipher);
        assert.equal(hasPlainKeys(foreign, cipher), false);
        assert.deepEqual(storeDeviceTable(devices, cipher), foreign, 'it is not encrypted a second time');
    });

    it('keeps a key encrypted with another secret, also if the decryption does not fail', () => {
        const other = cipherWith('fedcba9876543210'.repeat(3));
        // The padding is valid by chance one of 256 times
        let stored;
        let garbage;
        for (let i = 0; i < 20_000 && garbage === undefined; i++) {
            stored = other.encrypt(KEY);
            try {
                garbage = cipher.decrypt(stored);
            } catch {
                // the usual case
            }
        }
        assert.notEqual(garbage, undefined, 'no such key found');
        assert.notEqual(garbage, KEY);
        assert.equal(readKey(stored, cipher), stored);
        assert.deepEqual(storeDeviceTable(readDeviceTable([{ key: stored }], cipher), cipher), [{ key: stored }]);
    });

    it('works with an old secret, which encrypts without a marker', () => {
        const old = cipherWith('Zgfr56gFe87jJOM');
        assert.equal(readKey(KEY, old), KEY);
        assert.equal(readKey(old.encrypt(KEY), old), KEY);
        assert.equal(hasPlainKeys([{ key: KEY }, { key: 'typo' }, { key: old.encrypt(KEY) }], old), false);
        assert.deepEqual(storeDeviceTable([{ key: KEY }], old), [{ key: KEY }]);
    });

    it('accepts incomplete rows', () => {
        const rows = [null, {}, { key: null }, { key: undefined }];
        assert.equal(hasPlainKeys(rows, cipher), false);
        assert.deepEqual(storeDeviceTable(readDeviceTable(rows, cipher), cipher), rows);
    });
});

describe('Update interval', () => {
    it('is limited to 1 to 3600 s', () => {
        assert.equal(updateIntervalMs(5), 5000);
        assert.equal(updateIntervalMs('2.5'), 2500);
        assert.equal(updateIntervalMs(3600), 3_600_000);
        assert.equal(updateIntervalMs(10_000_000), 3_600_000);
    });

    it('is 5 s if it is not valid', () => {
        for (const value of [undefined, null, '', 'abc', 0, -1, NaN, Infinity]) {
            assert.equal(updateIntervalMs(value), 5000);
        }
    });
});
