import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const denyStorageAccess = () => {
    throw new DOMException('Blocked', 'SecurityError');
};

const setup = async (throwOnAccess = false) => {
    const entries = new Map<string, string>();
    vi.stubGlobal('window', {});
    if (throwOnAccess) {
        vi.stubGlobal(
            'localStorage',
            new Proxy(
                {},
                {
                    get: () => denyStorageAccess,
                    ownKeys: denyStorageAccess,
                },
            ),
        );
    } else {
        const storage = new Proxy(
            {
                getItem: (key: string) => entries.get(key) ?? null,
                setItem: (key: string, value: string) => entries.set(key, value),
                removeItem: (key: string) => entries.delete(key),
            },
            {
                ownKeys: () => Array.from(entries.keys()),
                getOwnPropertyDescriptor: (_, prop) =>
                    typeof prop === 'string' && entries.has(prop)
                        ? { enumerable: true, configurable: true, value: entries.get(prop) }
                        : undefined,
            },
        );
        vi.stubGlobal('localStorage', storage);
    }
    await import('../../src/gadgets/LocalObjectStorage/index');
    return { Storage: window.LocalObjectStorage, entries };
};

beforeEach(() => vi.resetModules());
afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe('LocalObjectStorage', () => {
    it.each([/foo/gi, /a\/b/u, /abc/, /(?:)/m])(
        'round-trips regular expression %s',
        async regexp => {
            const { Storage } = await setup();
            const storage = new Storage('test');
            storage.setItem('regexp', regexp);
            expect(storage.getItem('regexp')).toEqual(regexp);
        },
    );

    it.each([
        [1, 'milliseconds', 1],
        [1, 's', 1000],
        [1, 'minutes', 60000],
        [1, 'h', 3600000],
        [1, 'days', 86400000],
        [1, 'w', 604800000],
    ] as const)('stores an expiry after %d %s', async (amount, unit, milliseconds) => {
        vi.useFakeTimers();
        const now = new Date(2026, 0, 15, 12, 0, 0);
        vi.setSystemTime(now);
        const { Storage, entries } = await setup();
        const storage = new Storage('test');
        storage.setItem('key', 'value', { expires: [amount, unit] });
        expect([...entries.values()][0]).toBe(
            `__EXPIRES__${now.getTime() + milliseconds}|JSON|"value"`,
        );
    });

    it.each([
        [1, 'M', new Date(2024, 0, 31, 12), new Date(2024, 1, 29, 12)],
        [1, 'year', new Date(2024, 1, 29, 12), new Date(2025, 1, 28, 12)],
        [1, 'quarter', new Date(2025, 0, 31, 12), new Date(2025, 3, 30, 12)],
        [-1, 'month', new Date(2025, 2, 31, 12), new Date(2025, 1, 28, 12)],
    ] as const)('clamps %d %s to the last valid calendar day', async (amount, unit, now, end) => {
        vi.useFakeTimers();
        vi.setSystemTime(now);
        const { Storage, entries } = await setup();
        const storage = new Storage('test');
        storage.setItem('key', 'value', { expires: [amount, unit] });
        expect([...entries.values()]).toEqual([`__EXPIRES__${end.getTime()}|JSON|"value"`]);
    });

    it('distinguishes a calendar day from 24 elapsed hours across a daylight-saving transition', async () => {
        vi.useFakeTimers();
        const start = new Date(2026, 2, 7, 12);
        vi.setSystemTime(start);
        const { Storage, entries } = await setup();
        const storage = new Storage('test');
        storage.setItem('day', 'value', { expires: [1, 'day'] });
        storage.setItem('hours', 'value', { expires: [24, 'hours'] });
        expect([...entries.values()]).toEqual([
            `__EXPIRES__${new Date(2026, 2, 8, 12).getTime()}|JSON|"value"`,
            `__EXPIRES__${start.getTime() + 86400000}|JSON|"value"`,
        ]);
    });

    it('removes cached data when its stored expiry exceeds the configured maximum', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        vi.useFakeTimers();
        const { Storage } = await setup();
        const original = new Storage('test', { expires: [30, 'days'] });
        original.setItem('key', 'cached');
        const shorter = new Storage('test', { expires: [1, 'day'] });
        expect(shorter.getItem('key')).toBeNull();
    });

    it('honors item-specific expiry without a default expiry', async () => {
        vi.spyOn(console, 'info').mockImplementation(() => undefined);
        vi.useFakeTimers();
        const { Storage, entries } = await setup();
        const storage = new Storage('test');
        storage.setItem('temporary', 'value', { expires: [1, 'seconds'] });
        storage.setItem('permanent', 'value');
        expect(storage.getItem('temporary')).toBe('value');
        vi.advanceTimersByTime(1000);
        expect(storage.getItem('temporary')).toBeNull();
        expect(storage.getItem('permanent')).toBe('value');
        expect(entries.size).toBe(1);
    });

    it('honors a shorter item-specific expiry over the default', async () => {
        vi.spyOn(console, 'info').mockImplementation(() => undefined);
        vi.useFakeTimers();
        const { Storage } = await setup();
        const storage = new Storage('test', { expires: [2, 'seconds'] });
        storage.setItem('temporary', 'value', { expires: [1, 'seconds'] });
        storage.setItem('default', 'value');
        vi.advanceTimersByTime(1000);
        expect(storage.getItem('temporary')).toBeNull();
        expect(storage.getItem('default')).toBe('value');
        vi.advanceTimersByTime(1000);
        expect(storage.getItem('default')).toBeNull();
    });

    it('handles SecurityError gracefully in restricted storage environments', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const { Storage } = await setup(true);
        const storage = new Storage('test');
        expect(storage.getItem('k', 'default')).toBe('default');
        expect(storage.getAllKeys()).toEqual([]);
        expect(storage.length).toBe(0);
        expect(storage.key(0)).toBeUndefined();
        expect(() => storage.setItem('k', 'v')).not.toThrow();
        expect(() => storage.removeItem('k')).not.toThrow();
        expect(() => storage.clear()).not.toThrow();
    });

    it('rejects NaN/unknown expiry units and removes corrupted NaN expiry entries', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const { Storage, entries } = await setup();
        expect(() => new Storage('test', { expires: [Number.NaN, 'days'] })).toThrow('non-finite');
        expect(() => new Storage('test', { expires: [1, 'fortnight'] })).toThrow('unknown expiry');

        const prefix = 'AnnTool-localObjectStorage/test/';
        const storage = new Storage('test');
        entries.set(`${prefix}corrupt`, '__EXPIRES__NaN|JSON|"stuck"');
        expect(storage.getItem('corrupt', 'fallback')).toBe('fallback');
        expect(entries.has(`${prefix}corrupt`)).toBe(false);
    });

    it('strips prefix in key(index), anchors JSON| stripping, and returns fallback on invalid JSON', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const { Storage, entries } = await setup();
        const prefix = 'AnnTool-localObjectStorage/test/';
        const storage = new Storage('test');
        storage.setItem('alpha', 'contains JSON| marker');
        const firstKey = storage.key(0);
        expect(firstKey).toBe('alpha');
        expect(storage.getItem(firstKey!)).toBe('contains JSON| marker');

        entries.set(`${prefix}raw`, '"has JSON| inside"');
        expect(storage.getItem('raw')).toBe('has JSON| inside');

        entries.set(`${prefix}bad`, 'JSON|{not-valid');
        expect(storage.getItem('bad', 'safe-fallback')).toBe('safe-fallback');
    });

    it('does not fall through to JSON storage when a typed transformer fails', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const { Storage, entries } = await setup();
        const storage = new Storage('test');
        storage.setItem('badDate', new Date(Number.NaN));
        expect(entries.size).toBe(0);
    });
});
