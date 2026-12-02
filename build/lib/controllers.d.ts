import type { AdapterTimers } from './timers';
export interface HciAdapterInfo {
    value: number | string;
    label: string;
}
export interface HciAdapterEntry {
    id: number;
    address: string;
}
export declare function readHciAdapters(timers: AdapterTimers): Promise<HciAdapterEntry[]>;
export declare function resolveHciId(timers: AdapterTimers, value: number | string | undefined): Promise<number>;
export declare function listHciAdapters(timers: AdapterTimers): Promise<HciAdapterInfo[]>;
