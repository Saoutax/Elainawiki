import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const setup = async () => {
    const entries = new Map<string, string>();
    vi.stubGlobal('window', {});
    vi.stubGlobal('localStorage', {
        getItem: (key: string) => entries.get(key) ?? null,
        setItem: (key: string, value: string) => entries.set(key, value),
        removeItem: (key: string) => entries.delete(key),
    });
    vi.stubGlobal('moment', () => ({
        add: (amount: number, unit: string) => ({
            valueOf: () => Date.now() + amount * (unit === 'seconds' ? 1000 : 1),
        }),
    }));
    await import('../src/gadgets/LocalObjectStorage/index');
    return { Storage: window.LocalObjectStorage, entries };
};

beforeEach(() => vi.resetModules());
afterEach(() => {
    vi.useRealTimers();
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

    it('honors item-specific expiry without a default expiry', async () => {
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
});
