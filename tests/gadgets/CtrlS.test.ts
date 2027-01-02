import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
});

type KeyEventLike = Partial<
    Pick<
        KeyboardEvent,
        'key' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey' | 'repeat' | 'isComposing'
    >
> & {
    key: string;
    ctrlKey: boolean;
    preventDefault: () => void;
};

const setup = async (
    enabled: boolean,
    minorChecked: boolean,
    eventOverrides: Partial<KeyEventLike> = {},
) => {
    let handler: ((event: KeyEventLike) => void) | undefined;
    const clickSave = vi.fn<() => void>();
    const clickPreview = vi.fn<() => void>();
    const clickDiff = vi.fn<() => void>();
    const clickMinor = vi.fn<() => void>();
    const clickMap: Record<string, ReturnType<typeof vi.fn<() => void>>> = {
        wpSave: clickSave,
        wpPreview: clickPreview,
        wpDiff: clickDiff,
    };
    vi.stubGlobal('window', {
        addEventListener: (_type: string, listener: typeof handler) => {
            handler = listener;
        },
    });
    vi.stubGlobal('mw', { config: { get: () => ({ wgAction: 'edit' }) } });
    vi.stubGlobal('document', {
        getElementById: (id: string) =>
            clickMap[id] ? { matches: () => enabled, click: clickMap[id] } : null,
        querySelector: (selector: string) =>
            selector === 'input#wpMinoredit:enabled:not(:checked)' && !minorChecked
                ? { click: clickMinor }
                : null,
    });
    await import('../../src/gadgets/CtrlS/index');
    const preventDefault = vi.fn<() => void>();
    handler?.({
        key: 'S',
        ctrlKey: true,
        shiftKey: true,
        altKey: false,
        metaKey: false,
        repeat: false,
        isComposing: false,
        ...eventOverrides,
        preventDefault,
    });
    return { clickSave, clickPreview, clickDiff, clickMinor, preventDefault };
};

describe('CtrlS', () => {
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

    it('does not hijack Ctrl+V paste or toggle minor edit when CapsLock is active', async () => {
        const paste = await setup(true, false, { key: 'V', shiftKey: false });
        expect(paste.clickPreview).not.toHaveBeenCalled();
        expect(paste.preventDefault).not.toHaveBeenCalled();

        vi.resetModules();
        const save = await setup(true, false, { key: 'S', shiftKey: false });
        expect(save.clickSave).toHaveBeenCalledOnce();
        expect(save.clickMinor).not.toHaveBeenCalled();
        expect(save.preventDefault).toHaveBeenCalledOnce();

        vi.resetModules();
        const diff = await setup(true, false, { key: 'D', shiftKey: false });
        expect(diff.clickDiff).not.toHaveBeenCalled();
        expect(diff.preventDefault).not.toHaveBeenCalled();
    });

    it.each([
        { altKey: true },
        { metaKey: true },
        { repeat: true },
        { isComposing: true },
    ] as const)('ignores events with guard flag %o', async flag => {
        const { clickSave, preventDefault } = await setup(true, false, {
            key: 's',
            shiftKey: false,
            ...flag,
        });
        expect(clickSave).not.toHaveBeenCalled();
        expect(preventDefault).not.toHaveBeenCalled();
    });

    it.each([true, false])(
        'chooses only one Lua preview button (sandbox available: %s)',
        async available => {
            let handler: ((event: KeyEventLike) => void) | undefined;
            const clickPreview = vi.fn<() => void>();
            const clickSandbox = vi.fn<() => void>();
            vi.stubGlobal('window', {
                addEventListener: (_type: string, listener: typeof handler) => {
                    handler = listener;
                },
            });
            vi.stubGlobal('mw', {
                config: { get: () => ({ wgAction: 'edit', wgCodeEditorCurrentLanguage: 'lua' }) },
            });
            vi.stubGlobal('document', {
                getElementById: () => ({ matches: () => true, click: clickPreview }),
                querySelector: () =>
                    available ? { matches: () => true, click: clickSandbox } : null,
            });
            await import('../../src/gadgets/CtrlS/index');
            const preventDefault = vi.fn<() => void>();
            handler?.({ key: 'V', ctrlKey: true, shiftKey: true, preventDefault });
            expect(clickPreview).toHaveBeenCalledTimes(available ? 0 : 1);
            expect(clickSandbox).toHaveBeenCalledTimes(available ? 1 : 0);
            expect(preventDefault).toHaveBeenCalledOnce();
        },
    );
});
