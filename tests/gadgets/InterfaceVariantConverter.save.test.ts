import { describe, expect, it, vi } from 'vitest';
import { prepareVariantSave } from '../../src/gadgets/InterfaceVariantConverter/variant-save.js';

type SaveApi = Parameters<typeof prepareVariantSave>[0];

const targets = [
    { title: 'MediaWiki:Message/zh-cn', source: 'zh-cn', summary: 'Convert' },
    { title: 'MediaWiki:Message/zh-hans', source: 'zh-cn', summary: 'Sync' },
];

describe('variant preview save', () => {
    it('batches prop=info queries and retries only failed edits without refreshing revisions', async () => {
        const api = {
            get: vi.fn<SaveApi['get']>().mockResolvedValueOnce({
                query: {
                    pages: [
                        { title: 'MediaWiki:Message/zh-cn', lastrevid: 42 },
                        { title: 'MediaWiki:Message/zh-hans', missing: true },
                    ],
                },
            }),
            postWithToken: vi
                .fn<SaveApi['postWithToken']>()
                .mockResolvedValueOnce({ edit: { result: 'Success' } })
                .mockRejectedValueOnce('articleexists')
                .mockRejectedValueOnce('articleexists'),
        };
        const save = await prepareVariantSave(api, targets, 'Editor', 'nochange');
        expect(api.postWithToken).not.toHaveBeenCalled();

        expect(await save(() => 'preview')).toEqual([
            { title: 'MediaWiki:Message/zh-hans', reason: 'articleexists' },
        ]);
        expect(await save(() => 'preview')).toHaveLength(1);
        expect(api.get).toHaveBeenCalledTimes(1);
        expect(api.get).toHaveBeenCalledWith(
            expect.objectContaining({
                titles: 'MediaWiki:Message/zh-cn|MediaWiki:Message/zh-hans',
            }),
        );
        expect(api.postWithToken.mock.calls).toEqual([
            [
                'csrf',
                expect.objectContaining({
                    title: 'MediaWiki:Message/zh-cn',
                    baserevid: 42,
                    nocreate: true,
                    assertuser: 'Editor',
                }),
            ],
            [
                'csrf',
                expect.objectContaining({ title: 'MediaWiki:Message/zh-hans', createonly: true }),
            ],
            [
                'csrf',
                expect.objectContaining({ title: 'MediaWiki:Message/zh-hans', createonly: true }),
            ],
        ]);
    });

    it('resolves normalized titles from query.normalized', async () => {
        const api = {
            get: vi.fn<SaveApi['get']>().mockResolvedValueOnce({
                query: {
                    normalized: [{ from: 'MediaWiki:My_msg/zh-cn', to: 'MediaWiki:My msg/zh-cn' }],
                    pages: [{ title: 'MediaWiki:My msg/zh-cn', lastrevid: 9 }],
                },
            }),
            postWithToken: vi
                .fn<SaveApi['postWithToken']>()
                .mockResolvedValueOnce({ edit: { result: 'Success' } }),
        };
        const save = await prepareVariantSave(
            api,
            [{ title: 'MediaWiki:My_msg/zh-cn', source: 'zh-cn', summary: 'Convert' }],
            'Editor',
            'nochange',
        );
        expect(await save(() => 'ok')).toEqual([]);
        expect(api.postWithToken).toHaveBeenCalledWith(
            'csrf',
            expect.objectContaining({ title: 'MediaWiki:My_msg/zh-cn', baserevid: 9 }),
        );
    });

    it('does not claim success without an affirmative edit response', async () => {
        const api = {
            get: vi.fn<SaveApi['get']>().mockResolvedValue({
                query: { pages: [{ title: 'MediaWiki:Message/zh-cn', lastrevid: 13 }] },
            }),
            postWithToken: vi
                .fn<SaveApi['postWithToken']>()
                .mockResolvedValueOnce({ edit: { result: 'Failure' } })
                .mockResolvedValueOnce({ edit: { result: 'Success' } }),
        };
        const save = await prepareVariantSave(api, targets.slice(0, 1), 'Editor', 'nochange');
        expect(await save(() => undefined)).toHaveLength(1);
        expect(api.postWithToken).not.toHaveBeenCalled();
        expect(await save(() => '')).toHaveLength(1);
        expect(await save(() => '')).toEqual([]);
        expect(await save(() => '')).toEqual([]);
        expect(api.postWithToken).toHaveBeenCalledTimes(2);
    });

    it('refuses to prepare an edit with an unknown revision', async () => {
        const api = {
            get: vi.fn<SaveApi['get']>().mockResolvedValue({
                query: {
                    pages: [
                        { title: 'MediaWiki:Message/zh-cn', invalid: true },
                        { title: 'MediaWiki:Message/zh-hans', invalid: true },
                    ],
                },
            }),
            postWithToken: vi.fn<SaveApi['postWithToken']>(),
        };
        await expect(prepareVariantSave(api, targets, 'Editor', 'nochange')).rejects.toThrow(
            'Could not determine current revision',
        );
        expect(api.postWithToken).not.toHaveBeenCalled();
    });
});

describe('variant revision and retry consistency', () => {
    it('does not overwrite a changed source revision', async () => {
        const api = {
            get: vi.fn<SaveApi['get']>().mockResolvedValue({
                query: {
                    pages: [
                        { title: 'MediaWiki:Message/zh-cn', lastrevid: 43 },
                        { title: 'MediaWiki:Message/zh-hans', lastrevid: 10 },
                    ],
                },
            }),
            postWithToken: vi.fn<SaveApi['postWithToken']>(),
        };
        await expect(
            prepareVariantSave(api, targets, 'Editor', 'nochange', {
                title: targets[0]!.title,
                revision: 42,
            }),
        ).rejects.toThrow('Source revision has changed');
        expect(api.postWithToken).not.toHaveBeenCalled();
    });

    it('keeps the initial source text for dependent retries after partial success', async () => {
        const api = {
            get: vi.fn<SaveApi['get']>().mockResolvedValue({
                query: {
                    pages: [
                        { title: 'MediaWiki:Message/zh-cn', lastrevid: 42 },
                        { title: 'MediaWiki:Message/zh-hans', lastrevid: 42 },
                    ],
                },
            }),
            postWithToken: vi
                .fn<SaveApi['postWithToken']>()
                .mockResolvedValueOnce({ edit: { result: 'Success' } })
                .mockRejectedValueOnce('network')
                .mockResolvedValueOnce({ edit: { result: 'Success' } }),
        };
        const save = await prepareVariantSave(api, targets, 'Editor', 'nochange');
        expect(await save(() => 'first')).toHaveLength(1);
        expect(await save(() => 'second')).toEqual([]);
        expect(api.postWithToken.mock.calls.map(([, params]) => params.text)).toEqual([
            'first',
            'first',
            'first',
        ]);
    });

    it('allows editing text on retry when all edits failed on the first attempt', async () => {
        const api = {
            get: vi.fn<SaveApi['get']>().mockResolvedValue({
                query: {
                    pages: [
                        { title: 'MediaWiki:Message/zh-cn', lastrevid: 42 },
                        { title: 'MediaWiki:Message/zh-hans', lastrevid: 42 },
                    ],
                },
            }),
            postWithToken: vi
                .fn<SaveApi['postWithToken']>()
                .mockRejectedValueOnce('spamblacklist')
                .mockRejectedValueOnce('spamblacklist')
                .mockResolvedValueOnce({ edit: { result: 'Success' } })
                .mockResolvedValueOnce({ edit: { result: 'Success' } }),
        };
        const save = await prepareVariantSave(api, targets, 'Editor', 'nochange');
        expect(await save(() => 'blocked')).toHaveLength(2);
        expect(await save(() => 'fixed')).toEqual([]);
        expect(api.postWithToken.mock.calls.map(([, params]) => params.text)).toEqual([
            'blocked',
            'blocked',
            'fixed',
            'fixed',
        ]);
    });
});
