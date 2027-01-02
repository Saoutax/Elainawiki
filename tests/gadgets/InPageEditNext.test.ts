import { expect, it, vi } from 'vitest';

it('disables analytics and queues the official registry mirror before loading pinned InPageEdit NEXT with SRI', async () => {
    const existing = vi.fn<() => void>();

    const setDefaults = vi.fn<(scope: string, defaults: { registryMirror: string }) => void>();
    const lock = vi.fn<(scope: string, values: { analytics: boolean }) => void>();
    const preferences = { lock, setDefaults };
    const modules: Array<(context: { preferences: typeof preferences }) => void> = [existing];
    const append = vi.fn<(script: HTMLScriptElement) => void>(() => {
        expect(modules).toHaveLength(2);
        expect(modules[0]).toBe(existing);
        modules[1]?.({ preferences });
        expect(lock).toHaveBeenCalledWith('loader', { analytics: false });
    });
    vi.stubGlobal('window', { __IPE_MODULES__: modules });
    vi.stubGlobal('document', { head: { append }, createElement: (tag: string) => ({ tag }) });
    try {
        await import('../../src/gadgets/InPageEditNext/index');
        expect(append).toHaveBeenCalledWith({
            tag: 'script',
            type: 'module',
            src: 'https://cdn.jsdelivr.net/npm/@inpageedit/core@1.1.3/dist/index.js',
            integrity: 'sha384-B1/Olp7y5fe4LtmrPt+RhRnpeIPpRYnBubKuO5q17qha4VAgMIOQLVuWzWVNw7sj',
            crossOrigin: 'anonymous',
        });
        expect(setDefaults).toHaveBeenCalledWith('market', {
            registryMirror:
                'https://cdn.jsdelivr.net/gh/inpageedit/plugin-registry@dist/registry.v2.json',
        });
    } finally {
        vi.unstubAllGlobals();
    }
});
