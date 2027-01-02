// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

const wrapElements = (elements: HTMLElement[]) => {
    const obj = {
        length: elements.length,
        0: elements[0],
        val(v?: string) {
            if (v === undefined) {
                const first = elements[0];
                return first instanceof HTMLInputElement ? first.value : '';
            }
            for (const el of elements) {
                if (el instanceof HTMLInputElement) {
                    el.value = v;
                }
            }
            return obj;
        },
        prop(name: string, val: boolean) {
            for (const el of elements) {
                Reflect.set(el, name, val);
            }
            return obj;
        },
        text(v: string) {
            for (const el of elements) {
                el.textContent = v;
            }
            return obj;
        },
        trigger(evt: string) {
            for (const el of elements) {
                el.dispatchEvent(new Event(evt, { bubbles: true }));
            }
            return obj;
        },
    };
    return obj;
};

const createJQueryStub = () => (arg: string | (() => void)) => {
    if (typeof arg === 'function') {
        arg();
        return undefined;
    }
    return wrapElements(Array.from(document.querySelectorAll<HTMLElement>(arg)));
};

afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
    vi.resetModules();
});

describe('Group-sysop', () => {
    it('fills empty Special:Import fields without overwriting existing user values', async () => {
        document.body.innerHTML = `
            <div id="mw-input-usernamePrefix"><input value="enwiki"></div>
            <div id="mw-input-log-comment"><input value=""></div>
        `;
        const comment = document.querySelector<HTMLInputElement>('#mw-input-log-comment input')!;
        const events: string[] = [];
        comment.addEventListener('input', () => events.push('input'));
        comment.addEventListener('change', () => events.push('change'));

        vi.stubGlobal('$', createJQueryStub());
        vi.stubGlobal('mw', {
            config: { get: () => ({ wgCanonicalSpecialPageName: 'Import' }) },
        });

        await import('../../src/global/Group-sysop');
        expect(
            document.querySelector<HTMLInputElement>('#mw-input-usernamePrefix input')?.value,
        ).toBe('enwiki');
        expect(comment.value).toContain('来源于萌娘百科');
        expect(events).toEqual(['input', 'change']);
    });

    it('checks ReplaceText defaults and dispatches change events', async () => {
        document.body.innerHTML = `
            <div id="powersearch"></div>
            <input type="checkbox" name="botEdit">
            <input type="checkbox" name="ns10">
        `;
        const bot = document.querySelector<HTMLInputElement>('input[name="botEdit"]')!;
        const ns10 = document.querySelector<HTMLInputElement>('input[name="ns10"]')!;
        const changed: string[] = [];
        bot.addEventListener('change', () => changed.push('botEdit'));
        ns10.addEventListener('change', () => changed.push('ns10'));

        vi.stubGlobal('$', createJQueryStub());
        vi.stubGlobal('mw', {
            config: { get: () => ({ wgCanonicalSpecialPageName: 'ReplaceText' }) },
        });

        await import('../../src/global/Group-sysop');
        expect(bot.checked).toBe(true);
        expect(ns10.checked).toBe(true);
        expect(changed).toEqual(['botEdit', 'ns10']);
    });

    it('scopes MassEditRegex thead class removal to #mw-content-text', async () => {
        document.body.innerHTML = `
            <header><table><thead class="skin-header"></thead></table></header>
            <div id="mw-content-text">
                <label id="wpSummaryLabel">Summary</label>
                <table><thead class="mass-edit-head"></thead></table>
            </div>
        `;

        vi.stubGlobal('$', createJQueryStub());
        vi.stubGlobal('mw', {
            config: { get: () => ({ wgCanonicalSpecialPageName: 'MassEditRegex' }) },
        });

        await import('../../src/global/Group-sysop');
        expect(document.getElementById('wpSummaryLabel')?.textContent).toBe('摘要：');
        expect(document.querySelector('header thead')?.getAttribute('class')).toBe('skin-header');
        expect(document.querySelector('#mw-content-text thead')?.hasAttribute('class')).toBe(false);
    });
});
