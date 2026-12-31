/** One row of the device table in the settings */
export interface DeviceConfig {
    enabled?: boolean;
    name?: string;
    mac?: string;
    key?: string;
}

export interface VictronBleConfig {
    /** "direct": own Bluetooth controller, "gateway": via ble-gateway */
    source: 'direct' | 'gateway';
    /** Controller for "direct": MAC address or hciX index */
    hciDevice: string | number;
    gatewayInstance: string;
    updateInterval: number;
    devices: DeviceConfig[];
}

/** A Victron device found by a search */
export interface DiscoveredDevice {
    mac: string;
    localName?: string;
    productId: number;
    recordType: number;
    rssi: number;
}

const DEFAULT_UPDATE_INTERVAL_S = 5;
const MAX_UPDATE_INTERVAL_S = 3600;

/**
 * The update interval of the settings in ms, within the limits of the settings page (1 to 3600 s).
 *
 * @param value update interval in seconds; the default (5 s) is used if it is not valid
 */
export function updateIntervalMs(value: unknown): number {
    const seconds = Number(value);
    const valid = Number.isFinite(seconds) && seconds >= 1 ? seconds : DEFAULT_UPDATE_INTERVAL_S;
    return Math.round(Math.min(valid, MAX_UPDATE_INTERVAL_S) * 1000);
}
