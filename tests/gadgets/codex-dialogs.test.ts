// @vitest-environment jsdom
import * as codex from '@wikimedia/codex';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as vue from 'vue';
import { bundleScript } from '../../scripts/bundler/script';

// jsdom does not implement the scroll operation used by Codex focus management.
Object.defineProperty(Element.prototype, 'scrollIntoView', {
    configurable: true,
    value: vi.fn<() => void>(),
});

const requireModule = (name: string) => (name === 'vue' ? vue : codex);

const loadComponent = async (path: string): Promise<vue.Component> => {
    const { code } = await bundleScript(path);
    expect(code).toContain('require("vue")');
    expect(code).toContain('require("@wikimedia/codex")');
    const module: { exports: vue.Component } = { exports: {} };
    // Evaluate the same CommonJS bundle ResourceLoader will run, with real Vue and Codex.
    // oxlint-disable-next-line typescript/no-implied-eval -- Execute the generated CommonJS test bundle.
    const evaluate = new Function('module', 'exports', 'require', code);
    evaluate(module, module.exports, requireModule);
    return module.exports;
};

const apps: vue.App[] = [];
const mount = (component: vue.Component, props: Record<string, unknown>) => {
    const root = document.createElement('div');
    document.body.append(root);
    const app = vue.createApp(component, props);
    apps.push(app);
    app.mount(root);
};
const button = (label: string) => {
    const element = Array.from(document.querySelectorAll('button')).find(
        b => b.textContent.trim() === label,
    );
    if (!element) {
        throw new Error(`Missing button ${label}`);
    }
    return element;
};

afterEach(() => {
    for (const app of apps.splice(0)) {
        app.unmount();
    }
    document.body.replaceChildren();
    vi.unstubAllGlobals();
});

describe('Codex dialog migration', () => {
    it.each(['InterfaceVariantConverter', 'RollbackSummary'])(
        'compiles the %s gadget entry with ResourceLoader externals',
        async gadget => {
            const { code, moduleIds } = await bundleScript(`src/gadgets/${gadget}/index.ts`);
            expect(moduleIds.some(id => id.endsWith('.vue'))).toBe(true);
            expect(code).toContain('require("vue")');
            expect(code).toContain('require("@wikimedia/codex")');
            expect(code).not.toContain('OO.ui');
            expect(code).not.toContain('oouiDialog');
        },
    );

    it('prompts for rollback summary and preserves blank/cancel outcomes', async () => {
        vi.stubGlobal('wgULS', (s: string) => s);
        const component = await loadComponent('src/gadgets/RollbackSummary/RollbackDialog.vue');
        const finish = vi.fn<(summary: string | null) => void>();
        mount(component, { onFinish: finish });
        await vue.nextTick();
        button('确认').click();
        expect(finish).toHaveBeenLastCalledWith('');
        const input = document.querySelector('input')!;
        input.value = 'reason';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await vue.nextTick();
        button('确认').click();
        expect(finish).toHaveBeenLastCalledWith('reason');
        button('取消').click();
        expect(finish).toHaveBeenLastCalledWith(null);
    });

    it('generates and edits a variant, then retries only failed dependent edits', async () => {
        vi.stubGlobal('wgULS', (s: string) => s);
        const get = vi.fn<() => Promise<unknown>>(async () => ({
            query: { pages: [{ lastrevid: 42 }] },
        }));
        const post = vi.fn<() => Promise<unknown>>(async () => ({
            parse: { text: { '*': '<pre id="converted">converted</pre>' } },
        }));
        const save = vi
            .fn<(token: string, params: Record<string, unknown>) => Promise<unknown>>()
            .mockResolvedValueOnce({ edit: { result: 'Success' } })
            .mockRejectedValueOnce('network')
            .mockRejectedValueOnce('network');
        vi.stubGlobal('mw', {
            Api: class {
                get = get;
                post = post;
                postWithToken = save;
            },
        });
        const component = await loadComponent(
            'src/gadgets/InterfaceVariantConverter/VariantDialog.vue',
        );
        mount(component, {
            open: true,
            basepage: 'MediaWiki:Test',
            pageName: 'MediaWiki:Test',
            user: 'Editor',
            config: {
                main: ['zh-cn'],
                dependent: { '(main)': 'zh-cn' },
                noteTA: {},
                useOpenCC: false,
                manualAction: {},
                watchlist: 'nochange',
            },
            prepopContent: 'source',
        });
        await vue.nextTick();
        expect(document.querySelector('textarea')?.value).toBe('source');
        button('继续').click();
        await vi.waitFor(() => expect(button('确认')).toBeTruthy());
        expect(save).not.toHaveBeenCalled();
        button('返回').click();
        await vue.nextTick();
        expect(document.querySelector('textarea')?.value).toBe('source');
        button('继续').click();
        await vi.waitFor(() => expect(button('确认')).toBeTruthy());
        const preview = document.querySelector('textarea')!;
        preview.value = 'reviewed';
        preview.dispatchEvent(new Event('input', { bubbles: true }));
        await vue.nextTick();
        button('确认').click();
        await vi.waitFor(() => expect(document.body.textContent).toContain('未保存的页面'));
        expect(preview.readOnly).toBe(true);
        button('确认').click();
        await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(3));
        expect(save.mock.calls.map(([, params]) => [params.title, params.text])).toEqual([
            ['MediaWiki:Test/zh-cn', 'reviewed'],
            ['MediaWiki:Test', 'reviewed'],
            ['MediaWiki:Test', 'reviewed'],
        ]);
    });

    it('keeps VariantDialog editable when all edits fail, filters empty variant segments, and handles zh/zh-sg OpenCC locales', async () => {
        vi.stubGlobal('wgULS', (s: string) => s);
        const converter = vi.fn<(text: string) => string>(text => text);
        vi.stubGlobal('OpenCC', { Converter: () => converter });
        const get = vi.fn<() => Promise<unknown>>(async () => ({
            query: {
                pages: [
                    { title: 'MediaWiki:Test/zh-sg', lastrevid: 10 },
                    { title: 'MediaWiki:Test/zh', lastrevid: 11 },
                ],
            },
        }));
        const post = vi.fn<() => Promise<unknown>>(async () => ({
            parse: { text: { '*': '<pre id="converted">ok</pre>' } },
        }));
        const save = vi
            .fn<(token: string, params: Record<string, unknown>) => Promise<unknown>>()
            .mockRejectedValue('spamblacklist');
        vi.stubGlobal('mw', {
            Api: class {
                get = get;
                post = post;
                postWithToken = save;
            },
        });
        const component = await loadComponent(
            'src/gadgets/InterfaceVariantConverter/VariantDialog.vue',
        );
        mount(component, {
            open: true,
            basepage: 'MediaWiki:Test',
            pageName: 'MediaWiki:Test',
            user: 'Editor',
            config: {
                main: ['zh-sg', '', 'zh'],
                dependent: {},
                noteTA: {},
                useOpenCC: true,
                manualAction: {},
                watchlist: 'nochange',
            },
            prepopContent: 'source',
        });
        await vue.nextTick();
        button('继续').click();
        await vi.waitFor(() => expect(button('确认')).toBeTruthy());
        expect(converter).toHaveBeenCalledTimes(1); // zh-sg converted via cn; zh skipped safely
        button('确认').click();
        await vi.waitFor(() => expect(document.body.textContent).toContain('未保存的页面'));
        const previews = Array.from(document.querySelectorAll('textarea'));
        expect(previews.every(textarea => !textarea.readOnly)).toBe(true);
    });
});
