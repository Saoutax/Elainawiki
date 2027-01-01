import { expect, it, vi } from 'vitest';

it('queues the official registry mirror before loading InPageEdit NEXT', async () => {
    const existing = vi.fn<() => void>();

    const setDefaults = vi.fn<(scope: string, defaults: { registryMirror: string }) => void>();
    const modules: Array<(context: { preferences: { setDefaults: typeof setDefaults } }) => void> =
        [existing];
    const append = vi.fn<(script: HTMLScriptElement) => void>(() => {
        expect(modules).toHaveLength(2);
        expect(modules[0]).toBe(existing);
        modules[1]?.({ preferences: { setDefaults } });
    });
    vi.stubGlobal('window', { __IPE_MODULES__: modules });
    vi.stubGlobal('document', { body: { append }, createElement: (tag: string) => ({ tag }) });
    try {
        await import('../../src/gadgets/InPageEditNEXT/index');
        expect(append).toHaveBeenCalledWith({
            tag: 'script',
            type: 'module',
            src: 'https://cdn.jsdelivr.net/npm/@inpageedit/core/dist/index.js',
        });
        expect(setDefaults).toHaveBeenCalledWith('market', {
            registryMirror:
                'https://cdn.jsdelivr.net/gh/inpageedit/plugin-registry@dist/registry.v2.json',
        });
    } finally {
        vi.unstubAllGlobals();
    }
});
