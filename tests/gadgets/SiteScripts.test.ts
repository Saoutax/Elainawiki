// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

const wrapInput = (el: HTMLInputElement | null) => ({
    length: el ? 1 : 0,
    first() {
        return this;
    },
    val(v?: string) {
        if (v === undefined) {
            return el?.value ?? '';
        }
        if (el) {
            el.value = v;
        }
        return this;
    },
    trigger(evt: string) {
        el?.dispatchEvent(new Event(evt, { bubbles: true }));
        return this;
    },
});

afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
    vi.resetModules();
});

describe('SiteScripts', () => {
    it('appends preset summary text and fires input/change/focus events', async () => {
        document.body.innerHTML = `
            <form id="editform">
                <label for="wpSummary">
                    <span class="mw-summary-preset-item"><a href="#">润色</a></span>
                </label>
                <input name="wpSummary" value="初稿" />
            </form>
        `;
        const link = document.querySelector<HTMLAnchorElement>('.mw-summary-preset-item a')!;
        const summary = document.querySelector<HTMLInputElement>('input[name="wpSummary"]')!;
        const events: string[] = [];
        summary.addEventListener('input', () => events.push('input'));
        summary.addEventListener('change', () => events.push('change'));
        summary.addEventListener('focus', () => events.push('focus'));

        let clickHandler:
            | ((e: { currentTarget: HTMLAnchorElement; preventDefault: () => void }) => void)
            | undefined;

        const $: unknown = (target: unknown) => {
            if (target === document) {
                return {
                    on: (_evt: string, _sel: string, fn: typeof clickHandler) => {
                        clickHandler = fn;
                    },
                };
            }
            if (target === link) {
                return {
                    text: () => link.textContent ?? '',
                    closest: () => ({
                        find: () => wrapInput(summary),
                    }),
                };
            }
            return wrapInput(null);
        };

        const configGet = vi.fn<(key?: string) => string>(() => 'edit');
        vi.stubGlobal('$', $);
        vi.stubGlobal('mw', { config: { get: configGet } });

        await import('../../src/gadgets/SiteScripts/index');
        expect(configGet).toHaveBeenCalledWith('wgAction');

        const preventDefault = vi.fn<() => void>();
        clickHandler?.({ currentTarget: link, preventDefault });
        expect(preventDefault).toHaveBeenCalledOnce();
        expect(summary.value).toBe('初稿 润色');
        expect(events).toEqual(['input', 'change', 'focus']);
    });
});
