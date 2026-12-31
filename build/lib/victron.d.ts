export declare const VICTRON_MANUFACTURER_ID = 737;
export declare const RecordType: {
    readonly SolarCharger: 1;
    readonly BatteryMonitor: 2;
    readonly Inverter: 3;
    readonly DcDcConverter: 4;
    readonly SmartLithium: 5;
    readonly InverterRs: 6;
    readonly AcCharger: 8;
    readonly SmartBatteryProtect: 9;
    readonly LynxSmartBms: 10;
    readonly MultiRs: 11;
    readonly VeBus: 12;
    readonly DcEnergyMeter: 13;
    readonly OrionXs: 15;
};
export interface VictronAdvertisement {
    productId: number;
    recordType: number;
    nonce: number;
    keyCheck: number;
    encrypted: Buffer;
}
export type VictronValue = number | string | null;
export interface VictronRecord {
    /** Kind of record, e.g. "solarCharger" (selects the states). */
    kind: string;
    values: Record<string, VictronValue>;
}
/** Product name for a product id, or a generic name. */
export declare function productName(productId: number): string;
/** Name of a record type, e.g. "Solar charger". */
export declare function recordTypeName(recordType: number): string;
/** Normalize a MAC to "aa:bb:cc:dd:ee:ff", or return '' if it is none. */
export declare function normalizeMac(mac: unknown): string;
/** Normalize an encryption key to 32 lowercase hex digits, or return '' if it is none. */
export declare function normalizeKey(key: unknown): string;
/**
 * Split the manufacturer data of a Victron advertisement. Accepts the data
 * with or without the leading company id. Returns null for other
 * advertisements (other manufacturers, other Victron frames, too short).
 */
export declare function parseAdvertisement(manufacturerData: Buffer | undefined | null): VictronAdvertisement | null;
/** Decrypt the record. Returns null if the key does not belong to the device. */
export declare function decryptRecord(adv: VictronAdvertisement, key: Buffer): Buffer | null;
export declare const OPERATION_MODES: Record<number, string>;
export declare const CHARGER_ERRORS: Record<number, string>;
export declare const AUX_MODES: Record<number, string>;
export declare const AC_IN_STATES: Record<number, string>;
export declare const ALARM_LEVELS: Record<number, string>;
export declare const OUTPUT_STATES: Record<number, string>;
export declare const BALANCER_STATES: Record<number, string>;
export declare const METER_TYPES: Record<number, string>;
/** Decode a decrypted record. Returns null for record types not supported (yet). */
export declare function decodeRecord(recordType: number, productId: number, decrypted: Buffer): VictronRecord | null;
/**
 * A record without the values that depend on the settings of the device, e.g. `temperature` after the aux input was
 * switched to the starter battery: set them to null, so their states do not keep the last value for ever.
 *
 * @param values values of the record
 * @param known values the device has a state for
 */
export declare function fillMissing(values: Record<string, VictronValue>, known: ReadonlySet<string>): Record<string, VictronValue>;
export interface ValueDefinition {
    name: string;
    type: 'number' | 'string';
    role: string;
    unit?: string;
    states?: Record<number, string>;
}
/** Name, type, role and unit of every value a record can carry. */
export declare const VALUE_DEFINITIONS: Record<string, ValueDefinition>;
