// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
    vi.resetModules();
});

describe('LibBottomRightCorner', () => {
    it('exports insertToBottomRightCorner synchronously and resets RAF throttle flag after early return', async () => {
        const readyCallbacks: Array<() => void> = [];
        const resizeListeners: Array<() => void> = [];
        const rafCallbacks: FrameRequestCallback[] = [];
        const state: { outerWidth?: number } = {};

        const wrap = (el: HTMLElement) => ({
            length: 1,
            0: el,
            attr(name: string, val: string) {
                el.setAttribute(name, val);
                return this;
            },
            text(val: string) {
                el.textContent = val;
                return this;
            },
            appendTo(target: HTMLElement | { 0: HTMLElement }) {
                const parent = target instanceof HTMLElement ? target : target[0];
                parent.append(el);
                return this;
            },
            css(prop: string, val: string) {
                el.style.setProperty(prop, val);
                return this;
            },
            outerWidth: () => state.outerWidth,
        });

        const $: unknown = (input: string | Window | (() => void)) => {
            if (typeof input === 'function') {
                readyCallbacks.push(input);
                return undefined;
            }
            if (input === window) {
                return {
                    on: (_evt: string, fn: () => void) => resizeListeners.push(fn),
                    width: () => 1200,
                };
            }
            if (input === '<div>') {
                return wrap(document.createElement('div'));
            }
            if (input === '<button>') {
                return wrap(document.createElement('button'));
            }
            if (input === 'body > .mw-page-container') {
                const container = document.querySelector<HTMLElement>('body > .mw-page-container');
                return container ? wrap(container) : { length: 0 };
            }
            return { length: 0 };
        };

        const container = document.createElement('div');
        container.className = 'mw-page-container';
        document.body.append(container);

        vi.stubGlobal('$', $);
        vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
            rafCallbacks.push(cb);
            return rafCallbacks.length;
        });
        vi.stubGlobal('mw', {
            config: { get: () => 'vector-2022' },
            hook: () => ({ add: () => undefined }),
        });

        await import('../../src/gadgets/LibBottomRightCorner/index');

        // Exported synchronously before DOM-ready callbacks run.
        expect(typeof window.insertToBottomRightCorner).toBe('function');
        window.insertToBottomRightCorner('Top');
        expect(document.querySelector('#bottomRightCorner button')?.textContent).toBe('Top');

        // Run ready handler: first RAF sees undefined outerWidth (early return).
        readyCallbacks.forEach(cb => cb());
        expect(rafCallbacks).toHaveLength(1);
        rafCallbacks.shift()!(0);

        // Next resize must still schedule RAF (throttle flag was reset in finally).
        state.outerWidth = 1000;
        resizeListeners.forEach(fn => fn());
        expect(rafCallbacks).toHaveLength(1);
        rafCallbacks.shift()!(16);
        expect(document.getElementById('bottomRightCorner')?.style.right).toBe('80px');
    });
});
