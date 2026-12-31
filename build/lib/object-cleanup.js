"use strict";
// Deletes the objects of a device that is no longer configured - but never settings the user made on them: the
// history, SQL, InfluxDB, ... settings of a state are in its `common.custom` and would be lost with it.
Object.defineProperty(exports, "__esModule", { value: true });
exports.removeDeviceObjects = removeDeviceObjects;
function hasCustom(obj) {
    const custom = obj?.common?.custom;
    // admin sets the entry of an instance to null when the user removes its settings
    return !!custom && typeof custom === 'object' && Object.values(custom).some(settings => !!settings);
}
/**
 * Delete a device with everything below it, unless one of its states has custom settings.
 *
 * @param adapter the adapter instance
 * @param id object id of the device below the instance
 * @returns true if the objects were deleted
 */
async function removeDeviceObjects(adapter, id) {
    const prefix = `${adapter.namespace}.${id}.`;
    try {
        const states = await adapter.getObjectViewAsync('system', 'state', {
            startkey: prefix,
            endkey: `${prefix}\u9999`,
        });
        const used = states.rows.filter(row => hasCustom(row.value)).map(row => row.id.slice(prefix.length));
        if (used.length) {
            adapter.log.warn(`${id} is no longer configured, but its objects are kept: ${used.join(', ')} ` +
                'have custom settings (e.g. history). Remove these settings or delete the objects by hand');
            return false;
        }
        adapter.log.info(`Removing objects of ${id} (no longer configured)`);
        await adapter.delObjectAsync(id, { recursive: true });
        return true;
    }
    catch (e) {
        adapter.log.warn(`Cannot remove objects of ${id}: ${e instanceof Error ? e.message : String(e)}`);
        return false;
    }
}
//# sourceMappingURL=object-cleanup.js.map