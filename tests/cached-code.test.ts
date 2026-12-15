import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const setup = async (broken = false) => {
    const items = new Map<string, unknown>();
    const fetch = vi.fn<() => Promise<Response>>(async () => new Response('code'));
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('window', {});
    vi.stubGlobal(
        'LocalObjectStorage',
        class {
            constructor() {
                if (broken) {
                    throw new Error('storage disabled');
                }
            }
            getItem(key: string) {
                return items.get(key);
            }
            setItem(key: string, value: unknown) {
                items.set(key, value);
            }
        },
    );
    await import('../src/gadgets/libCachedCode/Gadget-libCachedCode');
    return { api: window.libCachedCode, fetch, items };
};

beforeEach(() => vi.resetModules());
afterEach(() => vi.unstubAllGlobals());

describe('libCachedCode', () => {
    it('uses the same key for reads and writes', async () => {
        const { api, fetch } = await setup();
        expect(await api.getCachedCode('/source')).toBe('code');
        expect(await api.getCachedCode('/source')).toBe('code');
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('rejects failed downloads and does not cache them', async () => {
        const { api, fetch, items } = await setup();
        fetch.mockResolvedValueOnce(new Response('missing', { status: 404 }));
        await expect(api.getCachedCode('/source')).rejects.toThrow('404');
        expect(items.size).toBe(0);
    });

    it('loads without persistent storage and revokes only the injected script URL on error', async () => {
        const { api } = await setup(true);
        const script = new EventTarget();
        vi.stubGlobal('document', {
            createElement: () => script,
            head: { append: () => script.dispatchEvent(new Event('error')) },
        });
        const revoke = vi.fn<(url: string) => void>();
        vi.stubGlobal('URL', { createObjectURL: () => 'blob:own', revokeObjectURL: revoke });
        expect(await api.getCachedCodeUrl('/outside')).toBe('blob:own');
        expect(revoke).not.toHaveBeenCalled();
        await expect(api.injectCachedCode('/source', 'script')).rejects.toThrow('Failed to load');
        expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:own');
    });
});
