// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { targetFor } from '../../src/gadgets/Popups/mediawiki/target';
import { defaults } from '../../src/gadgets/Popups/settings/schema';

const watch = vi.fn<() => Promise<void>>(() => Promise.resolve());
const titleOf = (name: string) => ({
    getPrefixedText: () => name,
    getMainText: () => name.replace(/^Special:/, ''),
    getNamespaceId: () => (name.startsWith('Special:') ? -1 : 0),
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
