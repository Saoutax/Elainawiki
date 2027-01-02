import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sha256Of = (text: string) => `sha256-${createHash('sha256').update(text).digest('base64')}`;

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
            removeItem(key: string) {
                items.delete(key);
            }
        },
    );
    await import('../../src/gadgets/LibCachedCode/index');
    return { api: window.libCachedCode, fetch, items };
};

beforeEach(() => vi.resetModules());
afterEach(() => vi.unstubAllGlobals());

describe('libCachedCode', () => {
    it('uses the same key for reads and writes and deduplicates concurrent in-flight fetches', async () => {
        const { api, fetch } = await setup();
        const [first, second] = await Promise.all([
            api.getCachedCode('/source'),
            api.getCachedCode('/source'),
        ]);
        expect(first).toBe('code');
        expect(second).toBe('code');
        expect(await api.getCachedCode('/source')).toBe('code');
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('rejects failed downloads and does not cache them', async () => {
        const { api, fetch, items } = await setup();
        fetch.mockResolvedValueOnce(new Response('missing', { status: 404 }));
        await expect(api.getCachedCode('/source')).rejects.toThrow('404');
        expect(items.size).toBe(0);
    });

    it('uses application/javascript Blob MIME and revokes injected script URLs on error', async () => {
        const { api } = await setup(true);
        const script = new EventTarget();
        vi.stubGlobal('document', {
            createElement: () => script,
            head: { append: () => script.dispatchEvent(new Event('error')) },
        });
        const capturedBlobs: Blob[] = [];
        const revoke = vi.fn<(url: string) => void>();
        vi.stubGlobal('URL', {
            createObjectURL: (blob: Blob) => {
                capturedBlobs.push(blob);
                return 'blob:own';
            },
            revokeObjectURL: revoke,
        });
        expect(await api.getCachedCodeUrl('/outside')).toBe('blob:own');
        expect(capturedBlobs[0]?.type).toBe('application/javascript; charset=utf-8');
        expect(revoke).not.toHaveBeenCalled();
        await expect(api.injectCachedCode('/source', 'script')).rejects.toThrow('Failed to load');
        expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:own');
    });

    it('verifies SHA-256 integrity on cache hits and network responses and evicts tampered cache', async () => {
        const { api, fetch, items } = await setup();
        const validIntegrity = sha256Of('code');
        items.set('/verified', { code: 'tampered()' });

        expect(await api.getCachedCode('/verified', { integrity: validIntegrity })).toBe('code');
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(items.get('/verified')).toEqual({ code: 'code' });

        await expect(
            api.getCachedCode('/mismatch', { integrity: sha256Of('other') }),
        ).rejects.toThrow('Integrity check failed');
        expect(items.has('/mismatch')).toBe(false);
    });

    it('rejects unsupported injection types instead of silently succeeding', async () => {
        const { api } = await setup();
        await expect(api.injectCachedCode('/source', 'unknown')).rejects.toThrow(
            'Unsupported cached code type',
        );
    });
});
