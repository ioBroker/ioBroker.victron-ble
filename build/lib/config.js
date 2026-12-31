"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateIntervalMs = updateIntervalMs;
const DEFAULT_UPDATE_INTERVAL_S = 5;
const MAX_UPDATE_INTERVAL_S = 3600;
/**
 * The update interval of the settings in ms, within the limits of the settings page (1 to 3600 s).
 *
 * @param value update interval in seconds; the default (5 s) is used if it is not valid
 */
function updateIntervalMs(value) {
    const seconds = Number(value);
    const valid = Number.isFinite(seconds) && seconds >= 1 ? seconds : DEFAULT_UPDATE_INTERVAL_S;
    return Math.round(Math.min(valid, MAX_UPDATE_INTERVAL_S) * 1000);
}
//# sourceMappingURL=config.js.map