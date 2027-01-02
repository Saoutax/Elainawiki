// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

const mockJQuery = (arg: string | (() => void)) => {
    if (typeof arg === 'function') {
        arg();
        return undefined;
    }
    const el = document.querySelector<HTMLInputElement>(arg);
    return {
        length: el ? 1 : 0,
        val(v: string) {
            if (el) {
                el.value = v;
            }
            return this;
        },
        trigger(evt: string) {
            el?.dispatchEvent(new Event(evt, { bubbles: true }));
            return this;
        },
    };
};

afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
    vi.resetModules();
});

describe('CleanDeleteReasons', () => {
    it('clears #wpReason input and dispatches input and change events on action=delete', async () => {
        document.body.innerHTML = '<div id="wpReason"><input value="自动填充删除理由"></div>';
        const input = document.querySelector<HTMLInputElement>('#wpReason input')!;
        const events: string[] = [];
        input.addEventListener('input', () => events.push('input'));
        input.addEventListener('change', () => events.push('change'));

        vi.stubGlobal('$', mockJQuery);
        vi.stubGlobal('mw', { config: { get: () => 'delete' } });

        await import('../../src/gadgets/CleanDeleteReasons/index');
        expect(input.value).toBe('');
        expect(events).toEqual(['input', 'change']);
    });
});
