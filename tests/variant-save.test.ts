import { describe, expect, it, vi } from 'vitest';
import { prepareVariantSave } from '../src/gadgets/interfaceVariantConverter/variant-save.js';

type SaveApi = Parameters<typeof prepareVariantSave>[0];

const targets = [
    { title: 'MediaWiki:Message/zh-cn', source: 'zh-cn', summary: 'Convert' },
    { title: 'MediaWiki:Message/zh-hans', source: 'zh-cn', summary: 'Sync' },
];

describe('variant preview save', () => {
    it('uses the reviewed revision and retries only failed edits without refreshing it', async () => {
        const api = {
            get: vi
                .fn<SaveApi['get']>()
                .mockResolvedValueOnce({ query: { pages: [{ lastrevid: 42 }] } })
                .mockResolvedValueOnce({ query: { pages: [{ missing: true }] } }),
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
        expect(api.get).toHaveBeenCalledTimes(2);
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

    it('does not claim success without an affirmative edit response', async () => {
        const api = {
            get: vi
                .fn<SaveApi['get']>()
                .mockResolvedValue({ query: { pages: [{ lastrevid: 13 }] } }),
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
            get: vi
                .fn<SaveApi['get']>()
                .mockResolvedValue({ query: { pages: [{ invalid: true }] } }),
            postWithToken: vi.fn<SaveApi['postWithToken']>(),
        };
        await expect(prepareVariantSave(api, targets, 'Editor', 'nochange')).rejects.toThrow(
            'Could not determine current revision',
        );
        expect(api.postWithToken).not.toHaveBeenCalled();
    });
});
