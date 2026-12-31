import type { DeviceConfig } from './config';
/** `encrypt()` and `decrypt()` of the adapter, with the secret of the system */
export interface KeyCipher {
    encrypt(value: string): string;
    decrypt(value: string): string;
}
/**
 * The key as the user entered it.
 *
 * @param stored key in the instance object: encrypted, or plain text
 * @param cipher encryption of the adapter
 */
export declare function readKey(stored: unknown, cipher: KeyCipher): string;
/**
 * The key as it is stored in the instance object.
 *
 * @param key key as the user entered it
 * @param cipher encryption of the adapter
 */
export declare function storeKey(key: string, cipher: KeyCipher): string;
/**
 * The device table with readable keys.
 *
 * @param stored `native.devices` of the instance object
 * @param cipher encryption of the adapter
 */
export declare function readDeviceTable(stored: DeviceConfig[], cipher: KeyCipher): DeviceConfig[];
/**
 * The device table as it is stored in the instance object.
 *
 * @param devices device table with readable keys
 * @param cipher encryption of the adapter
 */
export declare function storeDeviceTable(devices: DeviceConfig[], cipher: KeyCipher): DeviceConfig[];
/**
 * True if a key in the table is stored as plain text, but can be encrypted.
 *
 * @param stored `native.devices` of the instance object
 * @param cipher encryption of the adapter
 */
export declare function hasPlainKeys(stored: DeviceConfig[], cipher: KeyCipher): boolean;
