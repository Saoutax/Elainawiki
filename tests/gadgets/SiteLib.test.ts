import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
});

const setupSiteLib = async (configOverrides: Record<string, unknown> = {}) => {
    const deprecated = new Map<string, (...args: unknown[]) => unknown>();
    const addPortletLink = vi.fn<(...args: unknown[]) => null>(() => null);
    const using = vi.fn<() => Promise<void>>(async () => undefined);
    const injectCachedCode = vi.fn<() => Promise<void>>(async () => undefined);
    const config: Record<string, unknown> = {
        wgNamespaceNumber: 8,
        wgNamespaceIds: { mediawiki: 8, mediawiki_talk: 9 },
        wgPageName: 'MediaWiki:Conversiontable/zh-tw',
        wgUserLanguage: 'zh-tw',
        wgUserVariant: 'zh-hk',
        wgServer: 'https://elaina.miraheze.org',
        wgScript: '/w/index.php',
        ...configOverrides,
    };

    vi.stubGlobal('window', {});
    vi.stubGlobal('libCachedCode', { injectCachedCode });
    vi.stubGlobal('mw', {
        log: {
            deprecate: (_obj: unknown, key: string, val: (...args: unknown[]) => unknown) => {
                deprecated.set(key, val);
            },
        },
        loader: { using },
        util: {
            addPortletLink,
            escapeRegExp: (s: string) => s.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&'),
            wikiUrlencode: (s: string) => encodeURIComponent(s),
            getParamValue: () => null,
        },
        config: {
            get: (key: string | string[]) => {
                if (Array.isArray(key)) {
                    return Object.fromEntries(key.map(k => [k, config[k]]));
                }
                return config[key];
            },
        },
    });
    await import('../../src/gadgets/SiteLib/index');
    return { deprecated, addPortletLink, using, injectCachedCode };
};

describe('SiteLib', () => {
    it('selects Malaysian Chinese and falls back to Simplified Chinese', async () => {
        await setupSiteLib();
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
        expect(window.wgULS('简', '繁')).toBe('繁');
        expect(window.wgUVS('简', '繁', undefined, '台', '港')).toBe('港');
    });

    it('always forwards universal positional arguments to mw.util.addPortletLink', async () => {
        const { deprecated, addPortletLink } = await setupSiteLib();
        const fn = deprecated.get('addPortletLink')!;
        fn('p-cactions', '/wiki/Foo', 'Foo', 'ca-foo', 'Tooltip', 'f', '#next');
        expect(addPortletLink).toHaveBeenLastCalledWith(
            'p-cactions',
            '/wiki/Foo',
            'Foo',
            'ca-foo',
            'Tooltip',
            'f',
            '#next',
        );
        fn('p-tb', { href: '#', text: 'Bar', id: 't-bar', tooltip: 'Tip' });
        expect(addPortletLink).toHaveBeenLastCalledWith(
            'p-tb',
            '#',
            'Bar',
            't-bar',
            'Tip',
            undefined,
            undefined,
        );
    });

    it('computes basePageName, talkPage, preload template, and lazily loads LibCachedCode', async () => {
        const { deprecated, using, injectCachedCode } = await setupSiteLib();
        expect(window.libPrefixNumber(7, 3)).toBe('007');
        expect(window.libGetPageNames()).toEqual({
            basePageName: 'Conversiontable/zh-tw',
            talkPage: 'mediawiki_talk:Conversiontable/zh-tw',
        });
        expect(window.wgGetEditRequestPreload()).toBe('Template:编辑请求/Conversiontable/zh-tw');
        expect(window.wgGetEditRequestPreload('Main_Page', 'Main_Page')).toBe(
            'Template:编辑请求/comment',
        );

        const ready = vi.fn<() => void>();
        await Promise.resolve(deprecated.get('importScriptCallback')!('MediaWiki:Test.js', ready));
        expect(using).toHaveBeenCalledWith('ext.gadget.LibCachedCode');
        expect(injectCachedCode).toHaveBeenCalledWith(
            'https://elaina.miraheze.org/w/index.php?title=MediaWiki%3ATest.js&action=raw&ctype=text/javascript',
            'script',
        );
        expect(ready).toHaveBeenCalledOnce();
    });
});
