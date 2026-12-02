import { DeviceManagement, type DeviceDetails, type DeviceLoadContext, type InstanceDetails } from '@iobroker/dm-utils';
import type { AdapterInstance } from '@iobroker/adapter-core';
import type { DeviceConfig, DiscoveredDevice, VictronBleConfig } from './config';
/** What the device manager needs from the adapter */
export interface VictronBleApi extends AdapterInstance {
    config: VictronBleConfig;
    /** Object id of a device below the instance: the MAC without colons */
    deviceObjectId(mac: string): string;
    /** Listen for all Victron devices for a while */
    scanDevices(durationMs?: number): Promise<DiscoveredDevice[]>;
    /** Change the device table and save it (the instance restarts) */
    updateDevices(mutate: (devices: DeviceConfig[]) => DeviceConfig[]): Promise<void>;
}
export declare class VictronDeviceManagement extends DeviceManagement<VictronBleApi> {
    private full;
    private getDevices;
    private findDevice;
    /** Names of the states each device has, by object id of the device */
    private existingStates;
    /** Record type each device sent last, kept in the native part of the device object */
    private recordTypes;
    protected getInstanceInfo(): InstanceDetails;
    protected loadDevices(context: DeviceLoadContext<string>): Promise<void>;
    protected getDeviceDetails(id: string): Promise<DeviceDetails<string> | null | {
        error: string;
    }>;
    private getIndicators;
    private buildDeviceInfo;
    private stateItem;
    private staticItem;
    private header;
    private getDetails;
    private onSearch;
    private onEdit;
}
