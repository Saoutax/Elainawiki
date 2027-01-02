// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

const createMiniJQuery = () => {
    interface MiniJQuery {
        length: number;
        [index: number]: HTMLElement | Document;
        find: (sel: string) => MiniJQuery;
        addBack: (sel: string) => MiniJQuery;
        each: (fn: (i: number, el: HTMLElement) => void) => MiniJQuery;
        css: (prop: string | Record<string, string>, val?: string) => string | MiniJQuery;
        attr: (
            name: string | Record<string, string>,
            val?: string,
        ) => MiniJQuery | string | undefined;
        text: (val?: string) => MiniJQuery | string;
        on: (event: string, fn: () => void) => MiniJQuery;
        hasClass: (cls: string) => boolean;
        addClass: (cls: string) => MiniJQuery;
        toggleClass: (cls: string, force?: boolean) => MiniJQuery;
    }

    const wrap = (elements: Array<HTMLElement | Document>): MiniJQuery => {
        const obj: MiniJQuery = {
            length: elements.length,
            find: sel => {
                const found: HTMLElement[] = [];
                for (const el of elements) {
                    found.push(...Array.from(el.querySelectorAll<HTMLElement>(sel)));
                }
                return wrap(found);
            },
            addBack: sel => {
                const merged = new Set<HTMLElement | Document>(elements);
                for (const el of elements) {
                    if (el instanceof HTMLElement && el.matches(sel)) {
                        merged.add(el);
                    }
                }
                return wrap(Array.from(merged));
            },
            each: fn => {
                elements.forEach((el, idx) => {
                    if (el instanceof HTMLElement) {
                        fn(idx, el);
                    }
                });
                return obj;
            },
            css: (prop, val) => {
                if (typeof prop === 'string' && val === undefined) {
                    const first = elements[0];
                    return first instanceof HTMLElement
                        ? first.style.getPropertyValue(prop) || (first.dataset.mockBg ?? '')
                        : '';
                }
                for (const el of elements) {
                    if (!(el instanceof HTMLElement)) {
                        continue;
                    }
                    if (typeof prop === 'string') {
                        el.style.setProperty(prop, val ?? '');
                    } else {
                        for (const [k, v] of Object.entries(prop)) {
                            el.style.setProperty(k, v);
                        }
                    }
                }
                return obj;
            },
            attr: (name, val) => {
                if (typeof name === 'string' && val === undefined) {
                    const first = elements[0];
                    return first instanceof HTMLElement
                        ? (first.getAttribute(name) ?? undefined)
                        : undefined;
                }
                for (const el of elements) {
                    if (!(el instanceof HTMLElement)) {
                        continue;
                    }
                    if (typeof name === 'string') {
                        el.setAttribute(name, val ?? '');
                    } else {
                        for (const [k, v] of Object.entries(name)) {
                            el.setAttribute(k, v);
                        }
                    }
                }
                return obj;
            },
            text: val => {
                if (val === undefined) {
                    return elements[0]?.textContent ?? '';
                }
                for (const el of elements) {
                    if (el instanceof HTMLElement) {
                        el.textContent = val;
                    }
                }
                return obj;
            },
            on: (event, fn) => {
                for (const el of elements) {
                    el.addEventListener(event, fn);
                }
                return obj;
            },
            hasClass: cls =>
                elements[0] instanceof HTMLElement ? elements[0].classList.contains(cls) : false,
            addClass: cls => {
                for (const el of elements) {
                    if (el instanceof HTMLElement) {
                        el.classList.add(cls);
                    }
                }
                return obj;
            },
            toggleClass: (cls, force) => {
                for (const el of elements) {
                    if (el instanceof HTMLElement) {
                        el.classList.toggle(cls, force);
                    }
                }
                return obj;
            },
        };
        elements.forEach((el, idx) => {
            obj[idx] = el;
        });
        return obj;
    };

    const $ = (input: string | HTMLElement | Document | MiniJQuery): MiniJQuery => {
        if (typeof input === 'string') {
            return wrap(Array.from(document.querySelectorAll<HTMLElement>(input)));
        }
        if (input instanceof HTMLElement || input instanceof Document) {
            return wrap([input]);
        }
        return input;
    };
    return { $, wrap };
};

afterEach(() => {
    document.body.className = '';
    document.body.replaceChildren();
    vi.unstubAllGlobals();
    vi.resetModules();
});

describe('HeimuToggle', () => {
    it('keeps button text and aria-pressed consistent, supports CSS Color 4, and handles wikipage.content updates', async () => {
        const { $, wrap } = createMiniJQuery();
        const hookCallbacks: Array<($content: unknown) => void> = [];

        document.body.innerHTML =
            '<span class="heimu">secret</span><span class="colormu" data-mock-bg="rgb(10 20 30 / 1)">color4</span>';

        vi.stubGlobal('$', $);
        vi.stubGlobal('wgULS', (hans: string) => hans);
        vi.stubGlobal('insertToBottomRightCorner', (text: string) => {
            const btn = document.createElement('button');
            btn.textContent = text;
            document.body.append(btn);
            return wrap([btn]);
        });
        vi.stubGlobal('mw', {
            user: { options: { get: () => 0 } },
            hook: () => ({
                add: (cb: ($content: unknown) => void) => {
                    hookCallbacks.push(cb);
                },
            }),
        });

        await import('../../src/gadgets/HeimuToggle/index');
        hookCallbacks.forEach(cb => cb(wrap([document.body])));

        const btn = document.querySelector<HTMLButtonElement>('#heimu_toggle')!;
        const colormu = document.querySelector<HTMLElement>('.colormu')!;
        expect(btn.textContent).toBe('半隐黑幕');
        expect(btn.getAttribute('aria-pressed')).toBe('false');

        btn.click();
        expect(document.body.classList.contains('heimu_toggle_on')).toBe(true);
        expect(btn.textContent).toBe('隐藏黑幕');
        expect(btn.getAttribute('aria-pressed')).toBe('true');
        expect(colormu.style.backgroundColor).toBe('rgba(10, 20, 30, 0.17)');

        // Dynamic content inserted via VE / live preview inherits active state.
        const dynamic = document.createElement('span');
        dynamic.className = 'colormu';
        dynamic.dataset.mockBg = 'rgba(40, 50, 60, .5)';
        document.body.append(dynamic);
        hookCallbacks.forEach(cb => cb(wrap([dynamic])));
        expect(dynamic.style.backgroundColor).toBe('rgba(40, 50, 60, 0.17)');

        btn.click();
        expect(document.body.classList.contains('heimu_toggle_on')).toBe(false);
        expect(btn.textContent).toBe('半隐黑幕');
        expect(btn.getAttribute('aria-pressed')).toBe('false');
    });
});
