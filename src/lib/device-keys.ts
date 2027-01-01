// The encryption keys of the devices in the instance object.
//
// `devices.key` is listed in `encryptedNative` and `protectedNative`: admin encrypts the key of every row of the
// device table when it saves the settings and decrypts it when it shows them (the needed admin 8.3.10 does so), and
// other adapters do not see the keys (js-controller 7.0.7).
//
// `this.config` does not offer the keys reliably though. js-controller decrypts a path into a table on start only from
// 7.2.4 on, and it takes a value without the AES marker for the old XOR encryption: a key that is still stored as
// plain text (up to 0.1.3) becomes garbage. So the adapter reads the stored table and decrypts the keys itself.

import type { DeviceConfig } from './config';
import { normalizeKey } from './victron';

/** `encrypt()` and `decrypt()` of the adapter, with the secret of the system */
export interface KeyCipher {
    encrypt(value: string): string;
    decrypt(value: string): string;
}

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
export function readKey(stored: unknown, cipher: KeyCipher): string {
    if (typeof stored !== 'string' || !stored) {
        return '';
    }
    if (stored.startsWith(ENCRYPTED_PREFIX)) {
        // Encrypted with the secret of another system: keep it, it is reported as an invalid key
        try {
            const key = cipher.decrypt(stored);
            return GARBAGE.test(key) ? stored : key;
        } catch {
            return stored;
        }
    }
    if (normalizeKey(stored)) {
        return stored;
    }
    // A system with an old, short secret encrypts without a marker
    const decrypted = cipher.decrypt(stored);
    return normalizeKey(decrypted) ? decrypted : stored;
}

/**
 * The key as it is stored in the instance object.
 *
 * @param key key as the user entered it
 * @param cipher encryption of the adapter
 */
export function storeKey(key: string, cipher: KeyCipher): string {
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
export function readDeviceTable(stored: DeviceConfig[], cipher: KeyCipher): DeviceConfig[] {
    return stored.map(d => (d?.key ? { ...d, key: readKey(d.key, cipher) } : d));
}

/**
 * The device table as it is stored in the instance object.
 *
 * @param devices device table with readable keys
 * @param cipher encryption of the adapter
 */
export function storeDeviceTable(devices: DeviceConfig[], cipher: KeyCipher): DeviceConfig[] {
    return devices.map(d => (d?.key ? { ...d, key: storeKey(d.key, cipher) } : d));
}

/**
 * True if a key in the table is stored as plain text, but can be encrypted.
 *
 * @param stored `native.devices` of the instance object
 * @param cipher encryption of the adapter
 */
export function hasPlainKeys(stored: DeviceConfig[], cipher: KeyCipher): boolean {
    return stored.some(d => {
        const key = readKey(d?.key, cipher);
        return key !== '' && !d.key!.startsWith(ENCRYPTED_PREFIX) && storeKey(key, cipher) !== key;
    });
}
