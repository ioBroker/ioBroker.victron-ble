/** What the cleanup needs from the adapter */
interface CleanupAdapter {
    namespace: string;
    log: {
        info(message: string): void;
        warn(message: string): void;
    };
    getObjectViewAsync(design: 'system', search: 'state', params: {
        startkey: string;
        endkey: string;
    }): Promise<{
        rows: {
            id: string;
            value: unknown;
        }[];
    }>;
    delObjectAsync(id: string, options: {
        recursive: boolean;
    }): Promise<unknown>;
}
/**
 * Delete a device with everything below it, unless one of its states has custom settings.
 *
 * @param adapter the adapter instance
 * @param id object id of the device below the instance
 * @returns true if the objects were deleted
 */
export declare function removeDeviceObjects(adapter: CleanupAdapter, id: string): Promise<boolean>;
export {};
