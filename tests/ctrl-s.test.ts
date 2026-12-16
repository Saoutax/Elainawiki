import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
});

const setup = async (enabled: boolean, minorChecked: boolean) => {
    let handler: ((event: KeyboardEvent) => void) | undefined;
    const clickSave = vi.fn();
    const clickMinor = vi.fn();
    vi.stubGlobal('window', {
        addEventListener: (_type: string, listener: typeof handler) => {
            handler = listener;
        },
    });
    vi.stubGlobal('mw', { config: { get: () => ({ wgAction: 'edit' }) } });
    vi.stubGlobal('document', {
        getElementById: (id: string) =>
            id === 'wpSave' ? { matches: () => enabled, click: clickSave } : null,
        querySelector: (selector: string) =>
            selector === 'input#wpMinoredit:enabled:not(:checked)' && !minorChecked
                ? { click: clickMinor }
                : null,
    });
    await import('../src/gadgets/CtrlS/index');
    const preventDefault = vi.fn();
    handler?.({ key: 'S', ctrlKey: true, preventDefault } as unknown as KeyboardEvent);
    return { clickSave, clickMinor, preventDefault };
};

it.each([false, true])('preserves minor edit state when checked is %s', async checked => {
    const { clickSave, clickMinor, preventDefault } = await setup(true, checked);
    expect(clickSave).toHaveBeenCalledOnce();
    expect(clickMinor).toHaveBeenCalledTimes(checked ? 0 : 1);
    expect(preventDefault).toHaveBeenCalledOnce();
});

it('does not consume the shortcut without an enabled save control', async () => {
    const { clickSave, clickMinor, preventDefault } = await setup(false, false);
    expect(clickSave).not.toHaveBeenCalled();
    expect(clickMinor).not.toHaveBeenCalled();
    expect(preventDefault).not.toHaveBeenCalled();
});
