// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { bundleScript } from '../scripts/bundler/script';
import { createCache } from '../src/gadgets/popups/mediawiki/cache';
import { differences, excerpt } from '../src/gadgets/popups/previews/content';
import { compact, decode, merge } from '../src/gadgets/popups/settings/model';
import { defaults, fields } from '../src/gadgets/popups/settings/schema';

describe('popup settings', () => {
    it('covers every serializable preference once', () => {
        expect(fields).toHaveLength(74);
        expect(fields.map(f => f.key).toSorted()).toEqual(Object.keys(defaults).toSorted());
        expect(compact(defaults)).toBe('{}');
        expect(decode(compact({ ...defaults, images: false, maxWidth: 412 }))).toMatchObject({
            images: false,
            maxWidth: 412,
        });
    });
    it('merges local changes and resolves simultaneous changes in favor of the account', () => {
        const local = { ...defaults, maxWidth: 450, images: false };
        const account = { ...defaults, maxWidth: 500, delay: 100 };
        expect(merge(defaults, local, account)).toEqual({ ...account, images: false });
        expect(merge(local, defaults, local)).toEqual(defaults);
    });
    it.each([
        { delay: -1 },
        { structure: 'unknown' },
        { stubRegexp: '[' },
        { images: 1 },
        { editCounterUrl: 'http://invalid' },
    ])('rejects invalid input %o', raw => {
        expect(() => decode(raw)).toThrow(/./);
    });
});
describe('shared read cache', () => {
    it('only aborts the last subscriber and permits a later retry', async () => {
        const c = createCache<number>();
        const a = new AbortController();
        const b = new AbortController();
        const cancel = vi.fn<() => void>();
        const start = vi.fn<() => { result: Promise<number>; cancel: () => void }>(() => ({
            result: Promise.resolve(9),
            cancel,
        }));
        const first = c.read('key', a.signal, start);
        const second = c.read('key', b.signal, start);
        expect(start).toHaveBeenCalledTimes(1);
        a.abort();
        expect(cancel).not.toHaveBeenCalled();
        b.abort();
        expect(cancel).toHaveBeenCalledOnce();
        await Promise.all([first, second]);
        const signal = new AbortController().signal;
        await c.read('key', signal, start);
        await c.read('key', signal, start);
        expect(start).toHaveBeenCalledTimes(2);
    });
    it('does not cache errors or expired responses', async () => {
        const cache = createCache<string>();
        const signal = new AbortController().signal;
        await expect(
            cache.read('page', signal, () => ({
                result: Promise.reject(new Error('offline')),
                cancel: vi.fn<() => void>(),
            })),
        ).rejects.toThrow('offline');
        const start = vi.fn<() => { result: Promise<string>; cancel: () => void }>(() => ({
            result: Promise.resolve('ok'),
            cancel: vi.fn<() => void>(),
        }));
        await cache.read('page', signal, start, 0);
        await cache.read('page', signal, start);
        expect(start).toHaveBeenCalledTimes(2);
    });
});
describe('preview rendering', () => {
    it('preserves safe nested links and drops markup and scripts', () => {
        const root = document.createElement('div');
        root.innerHTML =
            '<p>旅行<a href="/wiki/B">魔女</a><script>hidden</script><a href="javascript:void(0)">文字</a></p><p>下一段</p>';
        const rows = excerpt(root, defaults, '');
        expect(rows).toHaveLength(1);
        expect(rows[0]?.parts.map(x => x.text).join('')).toBe('旅行魔女文字');
        expect(rows[0]?.parts.filter(x => x.url)).toHaveLength(1);
    });
    it('bounds diffs and extracts text only', () => {
        const html =
            '<tr><td class="diff-deletedline">甲</td><td class="diff-addedline"><ins>乙</ins></td></tr>';
        expect(differences(html, defaults).map(r => r.change)).toEqual(['removed', 'added']);
        expect(differences(html, { ...defaults, diffMaxLines: 1 })).toHaveLength(1);
    });
});
it('compiles all Vue components and keeps only ResourceLoader runtime dependencies', async () => {
    const { code, moduleIds } = await bundleScript('src/gadgets/popups/index.ts');
    expect(moduleIds.filter(id => id.endsWith('.vue')).length).toBeGreaterThanOrEqual(3);
    expect(code).toContain('require("vue")');
    expect(code).toContain('require("@wikimedia/codex")');
    expect(code).not.toContain('require("@wikimedia/codex-icons")');
    expect(code).not.toContain('import(');
});
