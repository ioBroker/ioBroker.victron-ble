import type { AdapterInstance } from '@iobroker/adapter-core';
import { BleGatewayClient } from './ble-gateway-client';
export interface SourcePacket {
    /** Lowercase MAC "aa:bb:cc:dd:ee:ff" */
    address: string;
    rssi: number;
    ts: number;
    localName?: string;
    /** Manufacturer data, company id included */
    manufacturerData?: Buffer;
}
export interface SourceFilter {
    manufacturerId: number;
    /** Only these devices (lowercase MACs); all devices of the manufacturer if left out */
    macs?: string[];
}
export type PacketHandler = (packet: SourcePacket) => void;
export interface BleSource {
    describe(): string;
    /** Register (or replace) a subscription and start receiving. */
    subscribe(id: string, filter: SourceFilter, handler: PacketHandler): Promise<void>;
    unsubscribe(id: string): Promise<void>;
    /** True while advertisements can arrive (controller powered on / gateway running). */
    isAvailable(): boolean;
    stop(): Promise<void>;
}
export declare class DirectSource implements BleSource {
    private readonly adapter;
    private readonly controller;
    private readonly onConnection;
    private readonly restartAdapter;
    private noble;
    private scanner;
    private hci;
    private opening;
    private readonly subscriptions;
    private watchdog;
    private powerLossTimer;
    private wasPoweredOn;
    private sawAdvertisement;
    private scanRestartedAt;
    private silenceWarned;
    private stopped;
    /**
     * @param adapter the adapter instance (log, timers, restart)
     * @param controller configured controller: MAC address or hciX index
     * @param onConnection called with true while the scan runs, false when it stops or the controller is lost
     * @param restartAdapter restarts the adapter process (noble cannot open a controller twice in a process)
     */
    constructor(adapter: AdapterInstance, controller: string | number | undefined, onConnection: (connected: boolean) => void, restartAdapter: (reason: string) => void);
    describe(): string;
    isAvailable(): boolean;
    subscribe(id: string, filter: SourceFilter, handler: PacketHandler): Promise<void>;
    unsubscribe(id: string): Promise<void>;
    stop(): Promise<void>;
    private open;
    private doOpen;
    private dispatch;
    private handlePowerState;
    private checkScanAlive;
    private restart;
}
export declare class GatewaySource implements BleSource {
    private readonly gateway;
    readonly client: BleGatewayClient;
    /**
     * @param adapter the adapter instance
     * @param gateway gateway instance, e.g. "ble-gateway.0"
     * @param onConnection called with true once the gateway confirmed a subscription, false when it stops
     */
    constructor(adapter: AdapterInstance, gateway: string, onConnection: (connected: boolean) => void);
    describe(): string;
    isAvailable(): boolean;
    subscribe(id: string, filter: SourceFilter, handler: PacketHandler): Promise<void>;
    unsubscribe(id: string): Promise<void>;
    stop(): Promise<void>;
}
