import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
});

it('selects Malaysian Chinese and falls back to Simplified Chinese', async () => {
    vi.stubGlobal('window', {});
    vi.stubGlobal('mw', {
        log: { deprecate: () => undefined },
        config: { get: () => ({ wgNamespaceNumber: 0, wgNamespaceIds: {} }) },
    });
    await import('../../src/gadgets/SiteLib/index');
    expect(
        window.wgUXS(
            'zh-my',
            'simplified',
            'traditional',
            undefined,
            undefined,
            undefined,
            undefined,
            'generic',
            undefined,
            'malaysian',
        ),
    ).toBe('malaysian');
    expect(
        window.wgUXS(
            'zh-my',
            'simplified',
            'traditional',
            undefined,
            undefined,
            undefined,
            undefined,
            'generic',
        ),
    ).toBe('simplified');
});
