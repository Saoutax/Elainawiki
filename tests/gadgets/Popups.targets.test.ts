// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { targetFor } from '../../src/gadgets/Popups/mediawiki/target';
import { defaults } from '../../src/gadgets/Popups/settings/schema';

const watch = vi.fn<() => Promise<void>>(() => Promise.resolve());
const titleOf = (name: string) => ({
    getPrefixedText: () => name,
    getMainText: () => name.replace(/^(?:Special|User|User talk):/, ''),
    getNamespaceId: () =>
        name.startsWith('Special:')
            ? -1
            : name.startsWith('User:')
              ? 2
              : name.startsWith('User talk:')
                ? 3
                : 0,
    getTalkPage: () => null,
    getSubjectPage: () => null,
});
const revision = { revid: 123, parentid: 122, timestamp: '2026-01-01T00:00:00Z', user: 'Editor' };
beforeAll(() => {
    vi.stubGlobal('mw', {
        config: {
            get: (key: string) => {
                const config: Record<string, string> = {
                    wgPageName: 'A',
                    wgScript: '/w/index.php',
                    wgArticlePath: '/wiki/$1',
                    wgVariantArticlePath: '/$2/$1',
                };
                return config[key];
            },
        },
        Title: { newFromText: titleOf },
        user: { isAnon: () => false, getRights: () => Promise.resolve([]) },
        util: { getUrl: (name: string) => `/wiki/${name}` },
        notify: () => undefined,
        Api: class {
            get = () =>
                Promise.resolve({
                    query: { usercontribs: [], pages: [{ title: 'B', revisions: [revision] }] },
                });
            postWithToken = watch;
        },
    });
});
afterAll(() => {
    vi.unstubAllGlobals();
});

describe('revision and document targets', () => {
    it.each([
        '/wiki/Special:PermanentLink/123',
        '/wiki/Special:Diff/123',
        '/w/index.php?oldid=123',
    ])('does not offer page actions until the revision resolves: %s', async href => {
        const target = targetFor(href);
        expect(target?.unresolvedRevision).toBe(true);
        if (!target) {
            throw new Error('Missing target');
        }
        const { actions } = await import('../../src/gadgets/Popups/actions/menu');
        const menu = (view?: { title: string; rows: []; info: []; revision?: number }) =>
            actions(
                target,
                defaults,
                view,
                [],
                () => undefined,
                () => undefined,
            );
        expect(menu().some(item => item.label === '监视')).toBe(false);
        expect(
            menu({ title: target.title, rows: [], info: [] }).some(item => item.label === '监视'),
        ).toBe(false);
        const command = menu({ title: 'B', rows: [], info: [], revision: 123 }).find(
            item => item.label === '监视',
        );
        await command?.run?.();
        expect(watch).toHaveBeenLastCalledWith('watch', { action: 'watch', titles: 'B' });
    });

    it('uses local footnotes only for the same document and version', () => {
        history.replaceState(null, '', '/w/index.php?title=A');
        expect(targetFor('#cite_note-1')?.kind).toBe('footnote');
        expect(targetFor('/w/index.php?title=B#cite_note-1')?.kind).toBe('page');
        expect(targetFor('/w/index.php?title=A&oldid=123#cite_note-1')?.kind).toBe('page');
    });

    it('reads revisions rather than a contribution list for history', async () => {
        const target = targetFor('/wiki/B?action=history');
        if (!target) {
            throw new Error('Missing target');
        }
        const { load } = await import('../../src/gadgets/Popups/previews/load');
        const result = await load(target, defaults, new AbortController().signal);
        expect(result.revisions).toHaveLength(1);
        expect(result.revisions?.[0]?.user).toBe('Editor');
    });

    it('accepts red links, Chinese variant URLs, CIDR contributions, and malformed hashes', () => {
        const red = targetFor('/w/index.php?title=NewPage&action=edit&redlink=1');
        expect(red?.title).toBe('NewPage');
        expect(red?.kind).toBe('page');
        expect(targetFor('/w/index.php?title=NewPage&action=edit')).toBeNull();

        const tw = targetFor('/zh-tw/%E4%BC%8A%E8%95%BE%E5%A8%9C');
        expect(tw).toMatchObject({ title: '伊蕾娜', variant: 'zh-tw', kind: 'page' });

        const hk = targetFor('/wiki/%E4%BC%8A%E8%95%BE%E5%A8%9C?variant=zh-hk');
        expect(hk).toMatchObject({ title: '伊蕾娜', variant: 'zh-hk' });

        const cidr = targetFor('/wiki/Special:Contributions/192.0.2.0/24');
        expect(cidr).toMatchObject({ kind: 'contribs', user: '192.0.2.0/24' });

        const hash = targetFor('/wiki/Page#100%_done');
        expect(hash).toMatchObject({ title: 'Page', hash: '100%_done' });

        expect(targetFor('/wiki/Special:Diff')).toBeNull();
        expect(targetFor('/wiki/Special:PermanentLink')).toBeNull();
        expect(targetFor('/w/index.php?title=Special:PermanentLink&oldid=456')).toMatchObject({
            old: '456',
            unresolvedRevision: true,
        });
        expect(targetFor('/w/index.php?title=Special:Diff&oldid=10&diff=11')).toMatchObject({
            old: '10',
            diff: '11',
            kind: 'diff',
            unresolvedRevision: true,
        });
    });

    it('respects Citizen exclusions, gates hidden shortcuts, does not hijack Tab, and cleans up on disable', async () => {
        const { prefs } = await import('../../src/gadgets/Popups/settings/sync');
        const { listen, panels, disable } = await import('../../src/gadgets/Popups/app/manager');
        Object.assign(prefs, {
            ...defaults,
            modifier: 'none',
            delay: 0,
            previews: false,
            tocLinks: false,
            onlyArticleLinks: false,
            activeNavlinks: true,
            structure: 'shortmenus',
        });
        document.body.innerHTML =
            '<div id="content">' +
            '<nav class="citizen-toc"><a id="toc-link" href="/wiki/TocTarget">TOC</a></nav>' +
            '<div class="citizen-search__card"><a id="search-link" href="/wiki/SearchTarget">S</a></div>' +
            '<a id="main-link" href="/wiki/MainTarget">Main</a>' +
            '</div>';
        const tocLink = document.querySelector<HTMLAnchorElement>('#toc-link');
        const searchLink = document.querySelector<HTMLAnchorElement>('#search-link');
        const mainLink = document.querySelector<HTMLAnchorElement>('#main-link');
        listen();
        listen();
        tocLink?.focus();
        searchLink?.focus();
        await new Promise(resolve => setTimeout(resolve, 10));
        expect(panels).toHaveLength(0);

        mainLink?.focus();
        await new Promise(resolve => setTimeout(resolve, 10));
        expect(panels).toHaveLength(1);
        const panel = panels[0];
        if (!panel) {
            throw new Error('Expected open panel');
        }
        const popupEl = document.createElement('div');
        popupEl.dataset.epId = String(panel.id);
        const btn = document.createElement('button');
        btn.dataset.shortcut = 'w';
        const clicked = vi.fn<() => void>();
        btn.addEventListener('click', clicked);
        popupEl.append(btn);
        document.body.append(popupEl);

        const tabEvent = new KeyboardEvent('keydown', {
            key: 'Tab',
            bubbles: true,
            cancelable: true,
        });
        document.dispatchEvent(tabEvent);
        expect(tabEvent.defaultPrevented).toBe(false);

        document.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'w', bubbles: true, cancelable: true }),
        );
        expect(clicked).not.toHaveBeenCalled();

        panel.menu = true;
        document.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'w', bubbles: true, cancelable: true }),
        );
        expect(clicked).toHaveBeenCalledOnce();

        disable();
        expect(panels).toHaveLength(0);
        mainLink?.blur();
        mainLink?.focus();
        await new Promise(resolve => setTimeout(resolve, 10));
        expect(panels).toHaveLength(0);
    });

    it('aborts unconsumed warming prefetch when dialog opens before delay elapses', async () => {
        const { prefs } = await import('../../src/gadgets/Popups/settings/sync');
        const { dialog, disable, listen, panels } =
            await import('../../src/gadgets/Popups/app/manager');
        const { cache } = await import('../../src/gadgets/Popups/previews/load');
        const previousMw = Reflect.get(globalThis, 'mw') as unknown;
        const abortSpy = vi.fn<() => void>();
        vi.stubGlobal('mw', {
            config: mw.config,
            Title: mw.Title,
            user: mw.user,
            util: mw.util,
            notify: mw.notify,
            Api: class {
                get = () => Object.assign(new Promise(() => undefined), { abort: abortSpy });
            },
        });
        cache.clear();
        Object.assign(prefs, {
            ...defaults,
            modifier: 'none',
            delay: 40,
            previews: true,
            lazyDownloads: false,
            previewButton: false,
            onlyArticleLinks: false,
        });
        document.body.innerHTML =
            '<div id="content"><a id="warm-link" href="/wiki/WarmPage">W</a></div>';
        const warmLink = document.querySelector<HTMLAnchorElement>('#warm-link');
        try {
            listen();
            warmLink?.focus();
            await new Promise(resolve => setTimeout(resolve, 25));
            dialog.value = true;
            await new Promise(resolve => setTimeout(resolve, 30));
            expect(panels).toHaveLength(0);
            expect(abortSpy).toHaveBeenCalled();
        } finally {
            dialog.value = false;
            disable();
            cache.clear();
            vi.stubGlobal('mw', previousMw);
        }
    });

    it('respects the modifier requirement when focusing a link', async () => {
        const { prefs } = await import('../../src/gadgets/Popups/settings/sync');
        const { listen, panels, disable } = await import('../../src/gadgets/Popups/app/manager');
        Object.assign(prefs, {
            modifier: 'Shift',
            modifierAction: 'enable',
            delay: 0,
            previews: false,
        });
        document.body.innerHTML =
            '<div id="content"><a href="/wiki/A">A</a><a href="/wiki/B">B</a></div>';
        const [a, b] = document.querySelectorAll<HTMLAnchorElement>('a');
        listen();
        a?.focus();
        await new Promise(resolve => setTimeout(resolve, 10));
        expect(panels).toHaveLength(0);
        document.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }),
        );
        b?.focus();
        await new Promise(resolve => setTimeout(resolve, 10));
        expect(panels).toHaveLength(1);
        disable();
    });
});
