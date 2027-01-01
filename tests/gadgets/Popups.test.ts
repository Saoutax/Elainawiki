// @vitest-environment jsdom
import { readFile } from 'node:fs/promises';
import { describe, expect, it, vi } from 'vitest';
import { bundleScript } from '../../scripts/bundler/script';
import { createCache } from '../../src/gadgets/Popups/mediawiki/cache';
import {
    ensureMessages,
    resetMessageAttempts,
    resolveDefaultRoleLabel,
    resolveGenderLabel,
    resolveGroupLabel,
} from '../../src/gadgets/Popups/mediawiki/messages';
import { differences, excerpt } from '../../src/gadgets/Popups/previews/content';
import { compact, decode, merge } from '../../src/gadgets/Popups/settings/model';
import {
    buildLinksNewWindow,
    CUSTOM_OPTION,
    extractLinksNewWindow,
    formatSample,
    formatterPresets,
    matchFormatterPreset,
    matchLocalePreset,
    resolveFormatterPreset,
} from '../../src/gadgets/Popups/settings/options';
import {
    type DateTimeFormatOptions,
    defaults,
    fields,
} from '../../src/gadgets/Popups/settings/schema';

describe('popup settings', () => {
    it('covers every serializable preference once', () => {
        expect(fields).toHaveLength(75);
        expect(fields.map(f => f.key).toSorted()).toEqual(Object.keys(defaults).toSorted());
        expect(compact(defaults)).toBe('{}');
        expect(
            decode(compact({ ...defaults, images: false, maxWidth: 412, imageLayout: 'inline' })),
        ).toMatchObject({
            images: false,
            maxWidth: 412,
            imageLayout: 'inline',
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
        { imageLayout: 'top' },
        { stubRegexp: '[' },
        { images: 1 },
        { editCounterUrl: 'http://invalid' },
    ])('rejects invalid input %o', raw => {
        expect(() => decode(raw)).toThrow(/./);
    });
    it('compares object settings regardless of property order', () => {
        expect(
            compact({
                ...defaults,
                linksNewWindow: { sinceMe: true, lastContrib: true },
                dateTimeFormatterOptions: { timeStyle: 'short', dateStyle: 'medium' },
            }),
        ).toBe('{}');
    });
    it('maps linksNewWindow checkboxes while preserving unknown custom keys', () => {
        const extracted = extractLinksNewWindow({
            sinceMe: true,
            edit: true,
            customLegacyKey: true,
        });
        expect(extracted.selected).toEqual(['sinceMe', 'edit']);
        expect(extracted.extra).toEqual({ customLegacyKey: true });
        expect(buildLinksNewWindow(extracted.selected, extracted.extra)).toEqual({
            sinceMe: true,
            edit: true,
            customLegacyKey: true,
        });
        expect(buildLinksNewWindow(['lastContrib', 'sinceMe'])).toEqual(defaults.linksNewWindow);
    });
    it('matches and resolves date/time formatter presets and preserves custom formats', () => {
        expect(
            matchFormatterPreset('dateTimeFormatterOptions', defaults.dateTimeFormatterOptions),
        ).toBe('default');
        expect(matchFormatterPreset('dateFormatterOptions', defaults.dateFormatterOptions)).toBe(
            'default',
        );
        expect(matchFormatterPreset('timeFormatterOptions', defaults.timeFormatterOptions)).toBe(
            'default',
        );
        const custom: DateTimeFormatOptions = {
            year: '2-digit',
            month: 'short',
            day: 'numeric',
        };
        expect(matchFormatterPreset('dateFormatterOptions', custom)).toBe(CUSTOM_OPTION);
        expect(resolveFormatterPreset('dateFormatterOptions', CUSTOM_OPTION, custom)).toEqual(
            custom,
        );
        expect(resolveFormatterPreset('timeFormatterOptions', '24h')).toEqual(
            formatterPresets.timeFormatterOptions.find(p => p.id === '24h')?.options,
        );
        expect(matchLocalePreset('')).toBe('');
        expect(matchLocalePreset('zh-CN')).toBe('zh-CN');
        expect(matchLocalePreset('fr-FR')).toBe(CUSTOM_OPTION);
        expect(formatSample(defaults.dateTimeFormatterOptions, 'en-US')).toContain('2026');
        expect(formatSample(defaults.dateTimeFormatterOptions, 'invalid_locale_$$$')).toBeTruthy();
    });
});
describe('popup action menu and styling', () => {
    it('applies per-category linksNewWindow flags to menu actions', async () => {
        const previousMw = Reflect.get(globalThis, 'mw') as unknown;
        Reflect.set(globalThis, 'mw', {
            Api: class {
                get = vi.fn<() => void>();
            },
            Title: {
                newFromText: (title: string) => ({
                    getTalkPage: () => ({ getPrefixedText: () => `Talk:${title}` }),
                    getSubjectPage: () => ({ getPrefixedText: () => title }),
                }),
            },
            util: {
                getUrl: (title: string, params?: Record<string, string>) =>
                    `/wiki/${title}${params ? `?${new URLSearchParams(params).toString()}` : ''}`,
                isIPAddress: () => false,
            },
            user: { isAnon: () => false },
        });
        try {
            const { actions } = await import('../../src/gadgets/Popups/actions/menu');
            const list = actions(
                {
                    kind: 'page',
                    title: 'User:旅人',
                    user: '旅人',
                    ns: 2,
                    old: '',
                    diff: '',
                    hash: '',
                    rcid: '',
                },
                { ...defaults, linksNewWindow: { edit: true, admin: true } },
                undefined,
                ['move', 'protect', 'delete', 'block'],
                () => undefined,
                () => undefined,
            );
            const byLabel = new Map(list.map(item => [item.label, item]));
            expect(byLabel.get('编辑')?.newTab).toBe(true);
            expect(byLabel.get('移动')?.newTab).toBe(true);
            expect(byLabel.get('封禁')?.newTab).toBe(true);
            expect(byLabel.get('删除')?.newTab).toBe(true);
            expect(byLabel.get('历史')?.newTab).toBe(false);
            expect(byLabel.get('贡献')?.newTab).toBe(false);
        } finally {
            Reflect.set(globalThis, 'mw', previousMw);
        }
    });
    it('does not style the block action button in destructive red', async () => {
        const css = await readFile('src/gadgets/Popups/index.css', 'utf8');
        expect(css).not.toContain("[aria-label='封禁']");
        expect(css).not.toContain('color-destructive');
    });
});
describe('site message loading for user profiles', () => {
    it('loads missing group and gender messages via loadMessagesIfMissing with fallback and retry', async () => {
        const previousMw = Reflect.get(globalThis, 'mw') as unknown;
        const store = new Map<string, string>();
        let failNext = true;
        const loadMessagesIfMissing = vi.fn<(keys: string[]) => Promise<void>>(async keys => {
            if (failNext) {
                failNext = false;
                throw new Error('offline');
            }
            const remote: Record<string, string> = {
                'group-sysop-member': '管理员',
                'group-custom': '自定义组',
                'group-user-member': '本站用户',
                'gender-female': '女性',
            };
            for (const key of keys) {
                const value = remote[key];
                if (value !== undefined) {
                    store.set(key, value);
                }
            }
        });
        Reflect.set(globalThis, 'mw', {
            config: { get: (k: string) => (k === 'wgUserLanguage' ? 'zh' : null) },
            messages: {
                exists: (key: string) => store.has(key),
                get: (key: string) => store.get(key) ?? null,
            },
            message: (key: string, ...params: string[]) => ({
                text: () => {
                    const value = store.get(key) ?? '';
                    return params[0] === 'female' && key === 'group-sysop-member'
                        ? `${value}(女)`
                        : value;
                },
            }),
            Api: class {
                loadMessagesIfMissing = loadMessagesIfMissing;
            },
        });
        resetMessageAttempts();
        try {
            const keys = [
                'group-sysop-member',
                'group-sysop',
                'group-custom-member',
                'group-custom',
                'group-unknown-member',
                'group-unknown',
                'group-user-member',
                'gender-female',
            ];
            await ensureMessages(keys);
            expect(loadMessagesIfMissing).toHaveBeenCalledTimes(1);
            expect(resolveGroupLabel('sysop')).toBe('sysop');

            await ensureMessages(keys);
            expect(loadMessagesIfMissing).toHaveBeenCalledTimes(2);
            expect(resolveGroupLabel('sysop', 'female')).toBe('管理员(女)');
            expect(resolveGroupLabel('custom')).toBe('自定义组');
            expect(resolveGroupLabel('unknown')).toBe('unknown');
            expect(resolveDefaultRoleLabel()).toBe('本站用户');
            expect(resolveGenderLabel('female')).toBe('女性');
            expect(resolveGenderLabel('male')).toBe('男');

            await ensureMessages(keys);
            expect(loadMessagesIfMissing).toHaveBeenCalledTimes(2);
        } finally {
            resetMessageAttempts();
            Reflect.set(globalThis, 'mw', previousMw);
        }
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
const makePending = (promise: Promise<unknown>) =>
    Object.assign(promise, { abort: vi.fn<() => void>() });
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
    it('extracts excerpts directly from inert template DocumentFragment', () => {
        const template = document.createElement('template');
        template.innerHTML =
            '<p>第一段内容。<span class="mw-editsection">[编辑]</span></p><table class="infobox"><img src="https://example.invalid/a.png"></table>';
        const rows = excerpt(template.content, defaults, '');
        expect(rows).toHaveLength(1);
        expect(rows[0]?.parts.map(x => x.text).join('')).toBe('第一段内容。');
    });
    it('loads query and ParserCache-friendly parse in parallel and fills thumbnails progressively', async () => {
        const previousMw = Reflect.get(globalThis, 'mw') as unknown;
        const calls: Array<Record<string, unknown>> = [];
        let resolveQuery: ((v: unknown) => void) | undefined;
        let resolveParse: ((v: unknown) => void) | undefined;
        let resolveImage: ((v: unknown) => void) | undefined;
        Reflect.set(globalThis, 'mw', {
            config: { get: (k: string) => (k === 'wgUserLanguage' ? 'zh' : 'Tester') },
            util: {
                getUrl: (title: string) => `/wiki/${title}`,
                isIPAddress: () => false,
            },
            Api: class {
                get = (params: Record<string, unknown>) => {
                    calls.push(params);
                    if (params.action === 'parse') {
                        return makePending(
                            new Promise(resolve => {
                                resolveParse = resolve;
                            }),
                        );
                    }
                    if (params.prop === 'imageinfo') {
                        return makePending(
                            new Promise(resolve => {
                                resolveImage = resolve;
                            }),
                        );
                    }
                    return makePending(
                        new Promise(resolve => {
                            resolveQuery = resolve;
                        }),
                    );
                };
            },
        });
        try {
            const { cache, load } = await import('../../src/gadgets/Popups/previews/load');
            cache.clear();
            const updates: Array<{ image?: string; file?: string }> = [];
            const loading = load(
                {
                    kind: 'page',
                    title: '并行测试页',
                    user: '',
                    ns: 0,
                    old: '',
                    diff: '',
                    hash: '',
                    rcid: '',
                },
                defaults,
                new AbortController().signal,
                updated => updates.push({ image: updated.image, file: updated.file }),
            );
            expect(calls).toHaveLength(2);
            const parseCall = calls.find(c => c.action === 'parse');
            expect(parseCall).toMatchObject({
                action: 'parse',
                page: '并行测试页',
                redirects: 1,
                prop: 'text|images',
            });
            expect(parseCall).not.toHaveProperty('disableeditsection');
            resolveQuery?.({
                query: {
                    pages: [
                        {
                            title: '并行测试页',
                            length: 120,
                            revisions: [
                                {
                                    revid: 99,
                                    parentid: 98,
                                    timestamp: '2026-08-05T10:00:00Z',
                                    slots: { main: { content: '正文内容' } },
                                },
                            ],
                        },
                    ],
                },
            });
            resolveParse?.({
                parse: { text: '<p>解析后的正文。</p>', images: ['Cover.png'] },
            });
            const preview = await loading;
            expect(preview.rows[0]?.parts.map(x => x.text).join('')).toBe('解析后的正文。');
            expect(preview.image).toBeUndefined();
            resolveImage?.({
                query: {
                    pages: [
                        {
                            title: 'File:Cover.png',
                            imageinfo: [
                                {
                                    url: 'https://example.org/cover.png',
                                    thumburl: 'https://example.org/thumb.png',
                                },
                            ],
                        },
                    ],
                },
            });
            await new Promise(resolve => setTimeout(resolve, 0));
            expect(updates).toEqual([
                { file: 'File:Cover.png', image: 'https://example.org/thumb.png' },
            ]);
            cache.clear();
        } finally {
            Reflect.set(globalThis, 'mw', previousMw);
        }
    });
    it('bounds diffs and extracts text only', () => {
        const html =
            '<tr><td class="diff-deletedline">甲</td><td class="diff-addedline"><ins>乙</ins></td></tr>';
        expect(differences(html, defaults).map(r => r.change)).toEqual(['removed', 'added']);
        expect(differences(html, { ...defaults, diffMaxLines: 1 })).toHaveLength(1);
    });
});
it('compiles all Vue components and keeps only ResourceLoader runtime dependencies', async () => {
    const { code, moduleIds } = await bundleScript('src/gadgets/Popups/index.ts');
    expect(moduleIds.filter(id => id.endsWith('.vue')).length).toBeGreaterThanOrEqual(3);
    expect(code).toContain('require("vue")');
    expect(code).toContain('require("@wikimedia/codex")');
    expect(code).not.toContain('require("@wikimedia/codex-icons")');
    expect(code).not.toContain('import(');
    expect(code).toContain('搜索全部设置');
    expect(code).not.toContain('_createBlock(search');
});
