declare global {
    interface Window {
        LocalObjectStorage: typeof LocalObjectStorage;
    }
}
const roundCalendarAmount = (value: number) => Math.sign(value) * Math.round(Math.abs(value));

// Preserve local calendar days and months while using elapsed time for sub-day units.
const calculateExpiry = ([amount, unit]: [number, string]): number => {
    if (typeof amount !== 'number' || !Number.isFinite(amount)) {
        throw new RangeError(`LocalObjectStorage can't accept non-finite expiry amount: ${amount}`);
    }
    if (typeof unit !== 'string') {
        throw new TypeError(`LocalObjectStorage can't accept invalid expiry unit: ${String(unit)}`);
    }
    const now = new Date();
    const aliases: Record<string, string> = {
        ms: 'millisecond',
        s: 'second',
        m: 'minute',
        h: 'hour',
        d: 'day',
        w: 'week',
        M: 'month',
        Q: 'quarter',
        y: 'year',
    };
    const normalized = aliases[unit] ?? unit.toLowerCase().replace(/s$/, '');
    switch (normalized) {
        case 'millisecond':
            return new Date(now.getTime() + amount).getTime();
        case 'second':
            return new Date(now.getTime() + amount * 1000).getTime();
        case 'minute':
            return new Date(now.getTime() + amount * 60000).getTime();
        case 'hour':
            return new Date(now.getTime() + amount * 3600000).getTime();
        case 'day':
        case 'week':
            now.setDate(
                now.getDate() + roundCalendarAmount(amount * (normalized === 'week' ? 7 : 1)),
            );
            break;
        case 'month':
        case 'quarter':
        case 'year': {
            const day = now.getDate();
            const months = roundCalendarAmount(
                amount * (normalized === 'year' ? 12 : normalized === 'quarter' ? 3 : 1),
            );
            const month = now.getMonth() + months;
            const lastDay = new Date(now.getFullYear(), month + 1, 0).getDate();
            now.setMonth(month, Math.min(day, lastDay));
            break;
        }
        default:
            throw new RangeError(`LocalObjectStorage can't accept unknown expiry unit "${unit}".`);
    }
    return now.getTime();
};
interface Transformer {
    type: string;
    match: (value: unknown) => boolean;
    encode: (value: unknown) => string;
    decode: (value: string) => unknown;
}

const builtinTransformers: Transformer[] = [
    {
        type: 'undefined',
        match: t => typeof t === 'undefined',
        encode: () => 'undefined',
        decode: () => undefined,
    },
    {
        type: 'bigint',
        match: t => typeof t === 'bigint',
        encode: b => String(b),
        decode: b => {
            const bigIntFn: unknown = Reflect.get(window, 'BigInt');
            if (typeof bigIntFn !== 'function') {
                throw new Error('BigInt is not supported in this environment');
            }
            return bigIntFn(b);
        },
    },
    {
        type: 'date',
        match: t => t instanceof Date,
        encode: d => (d instanceof Date ? d.toISOString() : ''),
        decode: d => new Date(d),
    },
    {
        type: 'set',
        match: t => t instanceof Set,
        encode: s => (s instanceof Set ? JSON.stringify([...s.values()]) : '[]'),
        decode: s => new Set(JSON.parse(s)),
    },
    {
        type: 'map',
        match: t => t instanceof Map,
        encode: m => (m instanceof Map ? JSON.stringify([...m.entries()]) : '[]'),
        decode: m => new Map(JSON.parse(m)),
    },
    {
        type: 'regexp',
        match: t => t instanceof RegExp,
        encode: r => String(r),
        decode: r => {
            const separator = r.lastIndexOf('/');
            return new RegExp(r.slice(1, separator), r.slice(separator + 1));
        },
    },
];
const externalTransformers: Transformer[] = [];

class LocalObjectStorage {
    static readonly #EXPIRES_PREFIX = '__EXPIRES__';
    readonly #keyPrefix: string;
    readonly #expires?: [number, string];

    static plugins: {
        transformers: {
            readonly list: Transformer[];
            add: (transformer: Transformer) => boolean;
        };
    } = {
        transformers: {
            get list(): Transformer[] {
                return externalTransformers.map(tf => Object.assign(Object.create(null), tf));
            },
            add: ({ type, match, decode, encode }: Transformer): boolean => {
                if (type.includes('|')) {
                    console.error(
                        `LocalObjectStorage can't accept type name "${type}" including "|", skip...`,
                    );
                    return false;
                }
                if (['JSON'].includes(type)) {
                    console.error(
                        `LocalObjectStorage can't accept type name "${type}" from custom transformers, skip...`,
                    );
                    return false;
                }
                if (
                    [...builtinTransformers, ...LocalObjectStorage.plugins.transformers.list].some(
                        ({ type: eType }) => eType === type,
                    )
                ) {
                    console.error(
                        `LocalObjectStorage can't accept duplicated type name "${type}" from custom transformers, skip...`,
                    );
                    return false;
                }
                if (
                    typeof match !== 'function' ||
                    typeof decode !== 'function' ||
                    typeof encode !== 'function'
                ) {
                    console.error(
                        `LocalObjectStorage can't accept broken transformer [ type: "${type}", match: ${typeof match}, decode: ${typeof decode}, encode: ${typeof encode} ], skip...`,
                    );
                    return false;
                }
                externalTransformers.push({ type, match, decode, encode });
                return true;
            },
        },
    };
    constructor(prefix = '', { expires }: { expires?: [number, string] } = {}) {
        if (prefix === 'default') {
            throw new Error(`LocalObjectStorage can't accept prefix "${prefix}".`);
        }
        if (prefix.includes('/')) {
            throw new Error(`LocalObjectStorage can't accept prefix "${prefix}" including "/".`);
        }
        this.#keyPrefix = `AnnTool-localObjectStorage/${prefix?.length > 0 ? `${prefix}/` : 'default/'}`;
        if (expires !== undefined) {
            if (!Array.isArray(expires) || expires.length !== 2) {
                throw new Error("LocalObjectStorage can't accept invalid expires option.");
            }
            // Validate expiry syntax eagerly so broken units/amounts fail fast.
            calculateExpiry(expires);
            this.#expires = expires;
        }
    }
    get _keyPrefix() {
        return this.#keyPrefix;
    }
    readonly #calcExpiresAtPrefix = (expires?: [number, string]): string => {
        const duration = expires ?? this.#expires;
        if (!duration) {
            return '';
        }
        return `${LocalObjectStorage.#EXPIRES_PREFIX}${calculateExpiry(duration)}|`;
    };
    readonly #getAllKeys = (): string[] => {
        try {
            return Object.keys(localStorage).filter(key => key.startsWith(this.#keyPrefix));
        } catch {
            return [];
        }
    };
    getAllKeys() {
        return this.#getAllKeys().map(n => n.slice(this.#keyPrefix.length));
    }
    get length() {
        return this.#getAllKeys().length;
    }
    getItem(key: string, fallback?: unknown): unknown {
        let value: string | null;
        try {
            value = localStorage.getItem(`${this.#keyPrefix}${key}`);
        } catch {
            return fallback ?? null;
        }
        if (value === null) {
            return fallback ?? value;
        }
        if (value.startsWith(LocalObjectStorage.#EXPIRES_PREFIX)) {
            const separatorIndex = value.indexOf('|');
            if (separatorIndex === -1) {
                this.removeItem(key);
                return fallback ?? null;
            }
            try {
                const rawExpiry = value.slice(
                    LocalObjectStorage.#EXPIRES_PREFIX.length,
                    separatorIndex,
                );
                const expiresAt = rawExpiry.length > 0 ? Number(rawExpiry) : Number.NaN;
                if (!Number.isFinite(expiresAt)) {
                    console.error(
                        `LocalObjectStorage can't parse expires prefix of key ${key}, removing item...`,
                    );
                    this.removeItem(key);
                    return fallback ?? null;
                }
                const maxExpiresAt = this.#expires
                    ? calculateExpiry(this.#expires)
                    : Number.MAX_SAFE_INTEGER;
                if (Date.now() >= expiresAt) {
                    console.info(`LocalObjectStorage key "${key}" is expired, removing item...`);
                    this.removeItem(key);
                    return fallback ?? null;
                }
                if (expiresAt > maxExpiresAt) {
                    console.warn(
                        `LocalObjectStorage key "${key}" exceeds max expires, removing item...`,
                    );
                    this.removeItem(key);
                    return fallback ?? null;
                }
                value = value.slice(separatorIndex + 1);
            } catch (error) {
                console.error(
                    `LocalObjectStorage can't parse expires prefix of key ${key}, removing item...`,
                    error,
                );
                this.removeItem(key);
                return fallback ?? null;
            }
        } else if (this.#expires) {
            console.warn(
                `LocalObjectStorage key ${key} is missing expires prefix but the instance has expires option, removing item...`,
            );
            this.removeItem(key);
            return fallback ?? null;
        }
        for (const { type, decode } of builtinTransformers.concat(
            LocalObjectStorage.plugins.transformers.list,
        )) {
            if (type.includes('|')) {
                console.error(
                    `LocalObjectStorage can't accept type name ${type} including "|", skip...`,
                );
                continue;
            }
            if (type === 'JSON') {
                console.error(
                    `LocalObjectStorage can't accept type name ${type} from custom transformers, skip...`,
                );
                continue;
            }
            if (value.startsWith(`${type}|`)) {
                try {
                    return decode(value.slice(type.length + 1));
                } catch {
                    console.error(
                        `LocalObjectStorage can't transform value of key ${key} to type ${type} and skip...`,
                    );
                    return fallback;
                }
            }
        }
        try {
            const payload = value.startsWith('JSON|') ? value.slice(5) : value;
            return JSON.parse(payload);
        } catch (error) {
            console.error(
                `LocalObjectStorage can't transform value of key ${key} to JSON and return fallback...`,
                error,
            );
            return fallback;
        }
    }
    setItem(key: string, value: unknown, { expires }: { expires?: [number, string] } = {}): void {
        const expiresPrefix = this.#calcExpiresAtPrefix(expires);
        for (const { type, match, encode } of builtinTransformers.concat(
            LocalObjectStorage.plugins.transformers.list,
        )) {
            if (type.includes('|')) {
                console.error(
                    `LocalObjectStorage can't accept type name ${type} including "|", skip...`,
                );
                continue;
            }
            if (type === 'JSON') {
                console.error(`LocalObjectStorage can't accept type name ${type}, skip...`);
                continue;
            }
            if (match(value)) {
                try {
                    localStorage.setItem(
                        `${this.#keyPrefix}${key}`,
                        `${expiresPrefix}${type}|${encode(value)}`,
                    );
                } catch (error) {
                    console.error(
                        `LocalObjectStorage can't transform value of key ${key} from type ${type} and skip...`,
                        error,
                    );
                }
                return;
            }
        }
        try {
            localStorage.setItem(
                `${this.#keyPrefix}${key}`,
                `${expiresPrefix}JSON|${JSON.stringify(value)}`,
            );
        } catch (error) {
            console.error(
                `LocalObjectStorage can't transform value of key ${key} from JSON and skip...`,
                error,
            );
        }
    }
    removeItem(key: string): void {
        try {
            localStorage.removeItem(`${this.#keyPrefix}${key}`);
        } catch {
            // Ignore storage errors in restricted environments.
        }
    }
    clear(): void {
        this.#getAllKeys().forEach(key => {
            try {
                localStorage.removeItem(key);
            } catch {
                // Ignore storage errors in restricted environments.
            }
        });
    }
    key(index: number): string | undefined {
        return this.getAllKeys()[index];
    }
}

(() => {
    window.LocalObjectStorage = LocalObjectStorage;
})();
