"use strict";
// The encryption keys of the devices in the instance object.
//
// `devices.key` is listed in `encryptedNative` and `protectedNative`: admin encrypts the key of every row of the
// device table when it saves the settings and decrypts it when it shows them (the needed admin 8.3.10 does so), and
// other adapters do not see the keys (js-controller 7.0.7).
//
// `this.config` does not offer the keys reliably though. js-controller decrypts a path into a table on start only from
// 7.2.4 on, and it takes a value without the AES marker for the old XOR encryption: a key that is still stored as
// plain text (up to 0.1.3) becomes garbage. So the adapter reads the stored table and decrypts the keys itself.
Object.defineProperty(exports, "__esModule", { value: true });
exports.readKey = readKey;
exports.storeKey = storeKey;
exports.readDeviceTable = readDeviceTable;
exports.storeDeviceTable = storeDeviceTable;
exports.hasPlainKeys = hasPlainKeys;
const victron_1 = require("./victron");
/** What `encrypt()` of js-controller and admin put in front of a value */
const ENCRYPTED_PREFIX = '$/aes-192-cbc:';
/**
 * Characters that nobody enters as a key. With the secret of another system the decryption usually fails, but one of
 * 256 times the padding is valid by chance and the result is random bytes.
 */
const GARBAGE = /[\p{Cc}\uFFFD]/u;
/**
 * The key as the user entered it.
 *
 * @param stored key in the instance object: encrypted, or plain text
 * @param cipher encryption of the adapter
 */
function readKey(stored, cipher) {
    if (typeof stored !== 'string' || !stored) {
        return '';
    }
    if (stored.startsWith(ENCRYPTED_PREFIX)) {
        // Encrypted with the secret of another system: keep it, it is reported as an invalid key
        try {
            const key = cipher.decrypt(stored);
            return GARBAGE.test(key) ? stored : key;
        }
        catch {
            return stored;
        }
    }
    if ((0, victron_1.normalizeKey)(stored)) {
        return stored;
    }
    // A system with an old, short secret encrypts without a marker
    const decrypted = cipher.decrypt(stored);
    return (0, victron_1.normalizeKey)(decrypted) ? decrypted : stored;
}
/**
 * The key as it is stored in the instance object.
 *
 * @param key key as the user entered it
 * @param cipher encryption of the adapter
 */
function storeKey(key, cipher) {
    if (!key || key.startsWith(ENCRYPTED_PREFIX)) {
        return key;
    }
    const encrypted = cipher.encrypt(key);
    // Without the marker (old, short secret of the system) admin would show the encrypted key as it is
    return encrypted.startsWith(ENCRYPTED_PREFIX) ? encrypted : key;
}
/**
 * The device table with readable keys.
 *
 * @param stored `native.devices` of the instance object
 * @param cipher encryption of the adapter
 */
function readDeviceTable(stored, cipher) {
    return stored.map(d => (d?.key ? { ...d, key: readKey(d.key, cipher) } : d));
}
/**
 * The device table as it is stored in the instance object.
 *
 * @param devices device table with readable keys
 * @param cipher encryption of the adapter
 */
function storeDeviceTable(devices, cipher) {
    return devices.map(d => (d?.key ? { ...d, key: storeKey(d.key, cipher) } : d));
}
/**
 * True if a key in the table is stored as plain text, but can be encrypted.
 *
 * @param stored `native.devices` of the instance object
 * @param cipher encryption of the adapter
 */
function hasPlainKeys(stored, cipher) {
    return stored.some(d => {
        const key = readKey(d?.key, cipher);
        return key !== '' && !d.key.startsWith(ENCRYPTED_PREFIX) && storeKey(key, cipher) !== key;
    });
}
//# sourceMappingURL=device-keys.js.map