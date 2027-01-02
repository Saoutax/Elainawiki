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
import { compact, decode, decodeSafe, merge } from '../../src/gadgets/Popups/settings/model';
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
    it('treats empty string as defaults and recovers valid fields with decodeSafe', () => {
        expect(decode('')).toEqual(defaults);
        expect(decode('   ')).toEqual(defaults);
        expect(decodeSafe('{not json')).toEqual(defaults);
        expect(
            decodeSafe({
                maxWidth: 420,
                structure: 'removed-layout',
                delay: -5,
                images: false,
            }),
        ).toEqual({
            ...defaults,
            maxWidth: 420,
            images: false,
        });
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
    it('applies per-category linksNewWindow flags and executes null edit via API', async () => {
        const previousMw = Reflect.get(globalThis, 'mw') as unknown;
        const postWithToken = vi.fn<() => Promise<void>>(() => Promise.resolve());
        Reflect.set(globalThis, 'mw', {
            Api: class {
                get = vi.fn<() => void>();
                postWithToken = postWithToken;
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
            notify: vi.fn<() => void>(),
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
                { ...defaults, structure: 'menus', linksNewWindow: { edit: true, admin: true } },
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
            const nullEdit = byLabel.get('空编辑');
            expect(nullEdit?.url).toBeUndefined();
            await nullEdit?.run?.();
            expect(postWithToken).toHaveBeenCalledWith('csrf', {
                action: 'edit',
                title: 'User:旅人',
                appendtext: '',
                nocreate: '1',
            });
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
    it('rejects aborted subscribers immediately, only cancels on last subscriber, and permits retry', async () => {
        const c = createCache<number>();
        const a = new AbortController();
        const b = new AbortController();
        const cancel = vi.fn<() => void>();
        let resolvePending: ((value: number) => void) | undefined;
        const start = vi.fn<() => { result: Promise<number>; cancel: () => void }>(() => ({
            result: new Promise(resolve => {
                resolvePending = resolve;
            }),
            cancel,
        }));
        const first = c.read('key', a.signal, start);
        const second = c.read('key', b.signal, start);
        expect(start).toHaveBeenCalledTimes(1);
        a.abort();
        await expect(first).rejects.toThrow('Cancelled');
        expect(cancel).not.toHaveBeenCalled();
        resolvePending?.(9);
        await expect(second).resolves.toBe(9);

        const c2 = createCache<number>();
        const d = new AbortController();
        const e = new AbortController();
        const cancel2 = vi.fn<() => void>();
        const start2 = vi.fn<() => { result: Promise<number>; cancel: () => void }>(() => ({
            result: new Promise(() => undefined),
            cancel: cancel2,
        }));
        const p1 = c2.read('k2', d.signal, start2);
        const p2 = c2.read('k2', e.signal, start2);
        d.abort();
        expect(cancel2).not.toHaveBeenCalled();
        e.abort();
        expect(cancel2).toHaveBeenCalledOnce();
        await expect(p1).rejects.toThrow('Cancelled');
        await expect(p2).rejects.toThrow('Cancelled');

        const start3 = vi.fn<() => { result: Promise<number>; cancel: () => void }>(() => ({
            result: Promise.resolve(42),
            cancel: vi.fn<() => void>(),
        }));
        const signal = new AbortController().signal;
        await expect(c2.read('k2', signal, start3)).resolves.toBe(42);
        await expect(c2.read('k2', signal, start3)).resolves.toBe(42);
        expect(start3).toHaveBeenCalledTimes(1);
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
    it('preserves safe nested links, tolerates malformed hrefs, and handles hash/heading edge cases', () => {
        const root = document.createElement('div');
        root.innerHTML =
            '<p>旅行<a href="/wiki/B">魔女</a><script>hidden</script><a href="javascript:void(0)">文字</a><a href="https://[::1">坏链</a></p><p>下一段</p>';
        const rows = excerpt(root, defaults, '');
        expect(rows).toHaveLength(1);
        expect(rows[0]?.parts.map(x => x.text).join('')).toBe('旅行魔女文字坏链');
        expect(rows[0]?.parts.filter(x => x.url)).toHaveLength(1);

        const headingFirst = document.createElement('div');
        headingFirst.innerHTML = '<h2>概述</h2><p>这是正文第一段。</p><p>第二段。</p>';
        const headingRows = excerpt(headingFirst, defaults, '');
        expect(headingRows.map(r => r.parts.map(x => x.text).join(''))).toEqual([
            '概述',
            '这是正文第一段。',
        ]);

        const noteRoot = document.createElement('div');
        noteRoot.innerHTML =
            '<ol><li id="cite_note-1">第一条注释。</li><li id="cite_note-2">第二条注释。</li></ol>';
        const noteRows = excerpt(noteRoot, defaults, 'cite_note-1');
        expect(noteRows.map(r => r.parts.map(x => x.text).join(''))).toEqual(['第一条注释。']);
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
            config: {
                get: (k: string) =>
                    k === 'wgUserLanguage' ? 'zh' : k === 'wgUserName' ? 'Tester' : null,
            },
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
    it('strips File: prefix in sourceImage, falls back to parsed.images, aborts parse on missing page, and propagates variant', async () => {
        const previousMw = Reflect.get(globalThis, 'mw') as unknown;
        const calls: Array<Record<string, unknown>> = [];
        const parseAbort = vi.fn<() => void>();
        Reflect.set(globalThis, 'mw', {
            config: {
                get: (k: string) =>
                    k === 'wgUserLanguage'
                        ? 'zh'
                        : k === 'wgUserName'
                          ? 'Tester'
                          : k === 'wgUserVariant'
                            ? 'zh-cn'
                            : null,
            },
            util: { getUrl: (title: string) => `/wiki/${title}`, isIPAddress: () => false },
            Api: class {
                get = (params: Record<string, unknown>) => {
                    calls.push(params);
                    if (params.action === 'parse' && params.page === '不存在页') {
                        return Object.assign(new Promise(() => undefined), { abort: parseAbort });
                    }
                    if (params.action === 'parse') {
                        return makePending(
                            Promise.resolve({
                                parse: { text: '<p>内容。</p>', images: ['Fallback.png'] },
                            }),
                        );
                    }
                    if (params.prop === 'imageinfo') {
                        if (params.titles === 'File:Cover.png') {
                            return makePending(
                                Promise.resolve({
                                    query: {
                                        pages: [
                                            {
                                                title: 'File:Cover.png',
                                                imageinfo: [
                                                    {
                                                        url: 'https://example.org/cover.png',
                                                        thumburl: 'https://example.org/cover-t.png',
                                                    },
                                                ],
                                            },
                                        ],
                                    },
                                }),
                            );
                        }
                        if (params.titles === 'File:Fallback.png') {
                            return makePending(
                                Promise.resolve({
                                    query: {
                                        pages: [
                                            {
                                                title: 'File:Fallback.png',
                                                imageinfo: [
                                                    {
                                                        url: 'https://example.org/fb.png',
                                                        thumburl: 'https://example.org/fb-t.png',
                                                    },
                                                ],
                                            },
                                        ],
                                    },
                                }),
                            );
                        }
                        return makePending(
                            Promise.resolve({ query: { pages: [{ missing: true }] } }),
                        );
                    }
                    if (params.titles === '不存在页') {
                        return makePending(
                            Promise.resolve({
                                query: { pages: [{ title: '不存在页', missing: true }] },
                            }),
                        );
                    }
                    if (params.titles === '占位图页') {
                        return makePending(
                            Promise.resolve({
                                query: {
                                    pages: [
                                        {
                                            title: '占位图页',
                                            length: 20,
                                            revisions: [
                                                {
                                                    revid: 2,
                                                    parentid: 1,
                                                    timestamp: '2026-08-05T10:00:00Z',
                                                    slots: {
                                                        main: { content: '|image = 无\n正文' },
                                                    },
                                                },
                                            ],
                                        },
                                    ],
                                },
                            }),
                        );
                    }
                    return makePending(
                        Promise.resolve({
                            query: {
                                pages: [
                                    {
                                        title: '前缀图页',
                                        length: 20,
                                        revisions: [
                                            {
                                                revid: 1,
                                                parentid: 0,
                                                timestamp: '2026-08-05T10:00:00Z',
                                                slots: {
                                                    main: {
                                                        content: '|图片 = 文件:Cover.png\n正文',
                                                    },
                                                },
                                            },
                                        ],
                                    },
                                ],
                            },
                        }),
                    );
                };
            },
        });
        try {
            const { cache, load } = await import('../../src/gadgets/Popups/previews/load');
            cache.clear();
            const prefixed = await load(
                {
                    kind: 'page',
                    title: '前缀图页',
                    user: '',
                    ns: 0,
                    old: '',
                    diff: '',
                    hash: '',
                    rcid: '',
                    variant: 'zh-tw',
                },
                { ...defaults, allDabsStubs: true, stubRegexp: '' },
                new AbortController().signal,
            );
            expect(prefixed.image).toBe('https://example.org/cover-t.png');
            expect(prefixed.info).not.toContain('小作品');
            expect(calls.some(c => c.action === 'parse' && c.variant === 'zh-tw')).toBe(true);
            expect(calls.some(c => c.titles === 'File:文件:Cover.png')).toBe(false);

            const fallback = await load(
                {
                    kind: 'page',
                    title: '占位图页',
                    user: '',
                    ns: 0,
                    old: '',
                    diff: '',
                    hash: '',
                    rcid: '',
                },
                defaults,
                new AbortController().signal,
            );
            expect(fallback.image).toBe('https://example.org/fb-t.png');

            const missing = await load(
                {
                    kind: 'page',
                    title: '不存在页',
                    user: '',
                    ns: 0,
                    old: '',
                    diff: '',
                    hash: '',
                    rcid: '',
                },
                defaults,
                new AbortController().signal,
            );
            expect(missing.info).toContain('页面不存在');
            expect(parseAbort).toHaveBeenCalledOnce();
            cache.clear();
        } finally {
            Reflect.set(globalThis, 'mw', previousMw);
        }
    });
    it('normalizes diff=0/oldid=0/oldid=prev and omits broken User: subject for userhidden', async () => {
        const previousMw = Reflect.get(globalThis, 'mw') as unknown;
        const calls: Array<Record<string, unknown>> = [];
        Reflect.set(globalThis, 'mw', {
            config: { get: () => null },
            util: { getUrl: (title: string) => `/wiki/${title}`, isIPAddress: () => false },
            Api: class {
                get = (params: Record<string, unknown>) => {
                    calls.push(params);
                    if (params.action === 'compare') {
                        return makePending(
                            Promise.resolve({
                                compare: {
                                    body: '<tr><td class="diff-addedline">新内容</td></tr>',
                                    fromtimestamp: '2026-01-01T00:00:00Z',
                                    totimestamp: '2026-01-02T00:00:00Z',
                                    totitle: '伊蕾娜',
                                    torevid: 123,
                                    fromrevid: 122,
                                },
                            }),
                        );
                    }
                    if (params.rvprop === 'ids|user|timestamp|comment') {
                        return makePending(
                            Promise.resolve({
                                query: {
                                    pages: [
                                        {
                                            title: '伊蕾娜',
                                            revisions: [
                                                {
                                                    revid: 50,
                                                    parentid: 49,
                                                    timestamp: '2026-01-02T00:00:00Z',
                                                },
                                            ],
                                        },
                                    ],
                                },
                            }),
                        );
                    }
                    return makePending(
                        Promise.resolve({
                            query: {
                                pages: [
                                    {
                                        title: '伊蕾娜',
                                        revisions: [{ revid: 123, parentid: 122 }],
                                    },
                                ],
                            },
                        }),
                    );
                };
            },
        });
        try {
            const { cache, load } = await import('../../src/gadgets/Popups/previews/load');
            cache.clear();
            await load(
                {
                    kind: 'diff',
                    title: 'Special:Diff/0/123',
                    user: '',
                    ns: -1,
                    old: '0',
                    diff: '123',
                    hash: '',
                    rcid: '',
                    unresolvedRevision: true,
                },
                defaults,
                new AbortController().signal,
            );
            expect(calls.find(c => c.action === 'compare')).toMatchObject({
                fromrev: 122,
                torev: '123',
            });

            calls.length = 0;
            await load(
                {
                    kind: 'diff',
                    title: '伊蕾娜',
                    user: '',
                    ns: 0,
                    old: '123',
                    diff: '0',
                    hash: '',
                    rcid: '',
                },
                defaults,
                new AbortController().signal,
            );
            expect(calls.find(c => c.action === 'compare')).toMatchObject({
                fromrev: '123',
                torelative: 'cur',
            });

            const hist = await load(
                {
                    kind: 'history',
                    title: '伊蕾娜',
                    user: '',
                    ns: 0,
                    old: '',
                    diff: '',
                    hash: '',
                    rcid: '',
                },
                defaults,
                new AbortController().signal,
            );
            expect(hist.revisions?.[0]?.user).toBe('隐藏用户');
            expect(hist.revisions?.[0]?.subject).toBeUndefined();
            cache.clear();
        } finally {
            Reflect.set(globalThis, 'mw', previousMw);
        }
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
