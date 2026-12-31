// Loads build/main.js without js-controller: "@iobroker/adapter-core" is replaced by an adapter class that keeps its
// objects and states in memory, with the methods this adapter uses.
const { EventEmitter } = require('node:events');
const Module = require('node:module');

const clone = value => (value === undefined ? undefined : structuredClone(value));

/** Merge like extendObject() of js-controller */
function extend(target, source) {
    for (const [key, value] of Object.entries(source)) {
        if (value && typeof value === 'object' && !Array.isArray(value)) {
            target[key] = extend(target[key] && typeof target[key] === 'object' ? target[key] : {}, value);
        } else if (value !== undefined) {
            target[key] = clone(value);
        }
    }
    return target;
}

class FakeAdapter extends EventEmitter {
    constructor(options) {
        super();
        this.name = options.name;
        this.namespace = `${options.name}.0`;
        this.objects = options.objects || new Map();
        this.states = options.states || new Map();
        const instance = this.objects.get(`system.adapter.${this.namespace}`);
        this.config = clone(instance?.native) || {};
        this.logged = [];
        this.log = Object.fromEntries(
            ['silly', 'debug', 'info', 'warn', 'error'].map(level => [
                level,
                text => this.logged.push({ level, text }),
            ]),
        );
        /** Every write of a state: [id, value] */
        this.writes = [];
        for (const event of ['ready', 'message', 'stateChange', 'unload']) {
            if (options[event]) {
                this.on(event, options[event]);
            }
        }
    }

    full(id) {
        return id.startsWith(`${this.namespace}.`) ? id : `${this.namespace}.${id}`;
    }

    texts(level) {
        return this.logged.filter(entry => entry.level === level).map(entry => entry.text);
    }

    encrypt(value) {
        return `$/aes-192-cbc:00:${Buffer.from(value).toString('hex')}`;
    }

    decrypt(value) {
        return value.startsWith('$/aes-192-cbc:') ? Buffer.from(value.split(':')[2], 'hex').toString() : `?${value}`;
    }

    // Timers are not run: the tests call what they start
    setTimeout() {
        return {};
    }

    clearTimeout() {}

    setInterval() {
        return {};
    }

    clearInterval() {}

    async getForeignObjectAsync(id) {
        return clone(this.objects.get(id)) ?? null;
    }

    async setForeignObjectAsync(id, obj) {
        this.objects.set(id, { ...clone(obj), _id: id });
    }

    async getObjectAsync(id) {
        return this.getForeignObjectAsync(this.full(id));
    }

    async setObjectAsync(id, obj) {
        await this.setForeignObjectAsync(this.full(id), obj);
    }

    async setObjectNotExistsAsync(id, obj) {
        if (!this.objects.has(this.full(id))) {
            await this.setObjectAsync(id, obj);
        }
    }

    async extendObjectAsync(id, obj, options) {
        const old = this.objects.get(this.full(id));
        const update = clone(obj);
        for (const attr of (old && options?.preserve?.common) || []) {
            if (old.common?.[attr] !== undefined) {
                delete update.common?.[attr];
            }
        }
        this.objects.set(this.full(id), { ...extend(clone(old) || {}, update), _id: this.full(id) });
    }

    async delObjectAsync(id) {
        for (const key of [...this.objects.keys()]) {
            if (key === this.full(id) || key.startsWith(`${this.full(id)}.`)) {
                this.objects.delete(key);
                this.states.delete(key);
            }
        }
    }

    async getDevicesAsync() {
        return [...this.objects.values()]
            .filter(obj => obj.type === 'device' && obj._id.startsWith(`${this.namespace}.`))
            .map(clone);
    }

    async getObjectViewAsync(design, type, { startkey, endkey }) {
        return {
            rows: [...this.objects.values()]
                .filter(obj => obj.type === type && obj._id >= startkey && obj._id <= endkey)
                .map(obj => ({ id: obj._id, value: clone(obj) })),
        };
    }

    async getStateAsync(id) {
        return clone(this.states.get(this.full(id))) ?? null;
    }

    async setStateAsync(id, val, ack) {
        this.states.set(this.full(id), { val, ack });
        this.writes.push([id, val]);
    }

    async setStateChangedAsync(id, val, ack) {
        if (this.states.get(this.full(id))?.val !== val) {
            await this.setStateAsync(id, val, ack);
        }
    }
}

/** The function build/main.js exports for the compact mode: creates an adapter */
exports.loadAdapter = function loadAdapter() {
    const load = Module._load;
    Module._load = function (request, ...args) {
        return request === '@iobroker/adapter-core'
            ? { Adapter: FakeAdapter, EXIT_CODES: { START_IMMEDIATELY_AFTER_STOP: 156 } }
            : load.call(this, request, ...args);
    };
    try {
        return require('../../build/main');
    } finally {
        Module._load = load;
    }
};
