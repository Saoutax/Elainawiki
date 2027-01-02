// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaults } from '../../src/gadgets/Popups/settings/schema';

const optionKey = 'userjs-elaina-popups-v1';

describe('popup settings sync', () => {
    let remoteValue: unknown;
    let userName: string | null;
    let online: boolean;
    const setOption = vi.fn<(k: string, v: string) => void>();
    const postWithToken = vi.fn<(token: string, params: Record<string, string>) => Promise<void>>();

    beforeEach(() => {
        localStorage.clear();
        remoteValue = undefined;
        userName = 'Alice';
        online = true;
        setOption.mockReset();
        postWithToken.mockReset();
        postWithToken.mockImplementation(async (_token, params) => {
            if (!online) {
                throw new Error('offline');
            }
            remoteValue = params.optionvalue;
        });
        vi.stubGlobal('mw', {
            config: {
                get: (k: string) =>
                    k === 'wgUserName' ? userName : k === 'wgDBname' ? 'elainawiki' : null,
            },
            user: {
                options: {
                    get: (k: string) => (k === optionKey ? remoteValue : null),
                    set: setOption,
                },
            },
            Api: class {
                get = async () => {
                    if (!online) {
                        throw new Error('offline');
                    }
                    return {
                        query: {
                            userinfo: {
                                options: { [optionKey]: remoteValue },
                            },
                        },
                    };
                };
                postWithToken = postWithToken;
            },
        });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        localStorage.clear();
    });

    it('recovers and overwrites empty, malformed, or schema-outdated remote options', async () => {
        const { initSettings, prefs, save, status, syncedVersion } =
            await import('../../src/gadgets/Popups/settings/sync');

        remoteValue = '';
        initSettings();
        expect(prefs.maxWidth).toBe(defaults.maxWidth);

        remoteValue = '{corrupted-json';
        const beforeVersion = syncedVersion.value;
        await save({ ...defaults, maxWidth: 420 });
        expect(status.value).toBe('已同步到账号');
        expect(syncedVersion.value).toBe(beforeVersion + 1);
        expect(postWithToken).toHaveBeenCalledWith(
            'csrf',
            expect.objectContaining({
                action: 'options',
                optionname: optionKey,
                optionvalue: JSON.stringify({ maxWidth: 420 }),
            }),
        );

        remoteValue = JSON.stringify({ delay: -999, structure: 'obsolete', images: false });
        initSettings();
        expect(prefs.delay).toBe(defaults.delay);
        expect(prefs.structure).toBe(defaults.structure);
        expect(prefs.images).toBe(false);
        await save({ ...defaults, maxWidth: 460 });
        expect(status.value).toBe('已同步到账号');
        expect(JSON.parse(String(remoteValue))).toEqual({ maxWidth: 460 });
    });

    it('falls back to localStorage offline and retries on online event', async () => {
        const { initSettings, prefs, save, status } =
            await import('../../src/gadgets/Popups/settings/sync');

        online = false;
        initSettings();
        await save({ ...defaults, maxWidth: 480 });
        expect(status.value).toBe('仅保存在此浏览器，尚未同步');
        expect(localStorage.getItem(`elainawiki:${optionKey}:Alice`)).toContain('480');

        online = true;
        window.dispatchEvent(new Event('online'));
        await new Promise(resolve => setTimeout(resolve, 10));
        expect(status.value).toBe('已同步到账号');
        expect(prefs.maxWidth).toBe(480);
        expect(localStorage.getItem(`elainawiki:${optionKey}:Alice`)).toBeNull();
    });

    it('stores anonymous settings locally without calling API', async () => {
        userName = null;
        const { initSettings, save, status } =
            await import('../../src/gadgets/Popups/settings/sync');

        initSettings();
        await save({ ...defaults, delay: 250 });
        expect(status.value).toBe('保存在此浏览器');
        expect(postWithToken).not.toHaveBeenCalled();
        expect(localStorage.getItem(`elainawiki:${optionKey}:anonymous`)).toContain('250');
    });
});
