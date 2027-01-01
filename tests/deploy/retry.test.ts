import { expect, it, vi } from 'vitest';
import { MEDIAWIKI } from '../../scripts/config/constants';
import { deploy } from '../../scripts/wiki/deploy';
import { sha256 } from '../../scripts/wiki/diff';

const api = vi.hoisted(() => ({
    read: vi.fn<(title: string) => Promise<unknown>>(),
    request: vi.fn<(edit: { title: string; text: string }) => Promise<unknown>>(),
    delete: vi.fn<(title: string) => Promise<boolean>>(),
}));
vi.mock('mwn', () => ({ Mwn: { init: async () => api } }));
vi.mock('../../scripts/wiki/git', () => ({
    createGitSummaryResolver: () => ({
        getSummaryForPaths: async () => 'test',
        getHeadSummary: async () => 'test',
    }),
}));
vi.mock('../../scripts/bundler', () => ({
    buildAll: async () => ({
        pages: {
            'MediaWiki:Gadget-New.js': 'script',
            'MediaWiki:Gadget-New': '{{Gadget|name=New}}',
            'MediaWiki:Gadgets-definition': 'new list',
        },
        sourcePathsByTitle: {},
        contentModelsByTitle: {},
    }),
}));

it('resumes partial saves before retiring tracked pages and retries failed deletions', async () => {
    vi.stubEnv('GITHUB_ACTIONS', 'false');
    vi.stubEnv('USERAGENT', 'test');
    vi.stubEnv('PASSWORD', 'test');
    const old = 'MediaWiki:Gadget-Old.js';
    const script = 'MediaWiki:Gadget-New.js';
    const description = 'MediaWiki:Gadget-New';
    const { deploymentState, gadgetsDefinition } = MEDIAWIKI;
    const initial = { [old]: sha256('old script'), [gadgetsDefinition]: sha256('old list') };
    const live = new Map([
        [deploymentState, JSON.stringify(initial)],
        [old, 'old script'],
        [gadgetsDefinition, 'old list'],
        [description, 'legacy description'],
    ]);
    const writes: string[] = [];
    api.read.mockImplementation(async (title: string) =>
        live.has(title)
            ? { revisions: [{ content: live.get(title), revid: 5, contentmodel: 'wikitext' }] }
            : { missing: true },
    );
    let failSave = true;
    api.request.mockImplementation(async ({ title, text }: { title: string; text: string }) => {
        if (title === description && failSave) {
            throw new Error('save interrupted');
        }
        writes.push(title);
        live.set(title, text);
        return { edit: { result: 'Success' } };
    });
    api.delete
        .mockRejectedValueOnce(new Error('delete interrupted'))
        .mockImplementation(async (title: string) => live.delete(title));
    try {
        await expect(deploy()).rejects.toThrow('save interrupted');
        expect(api.delete).not.toHaveBeenCalled();
        expect(live.get(deploymentState)).toBe(
            JSON.stringify({ ...initial, [script]: sha256('script') }),
        );
        expect(live.get(gadgetsDefinition)).toBe('old list');

        failSave = false;
        await expect(deploy()).rejects.toThrow('delete interrupted');
        expect(live.get(gadgetsDefinition)).toBe('new list');
        expect(live.get(deploymentState)).toContain(old);
        expect(api.delete).toHaveBeenCalledWith(old, 'test', { tags: 'Bot' });

        await deploy();
        expect(live.has(old)).toBe(false);
        expect(live.get(deploymentState)).not.toContain(old);
        expect(writes.filter(title => title !== deploymentState)).toEqual([
            script,
            description,
            gadgetsDefinition,
        ]);
        expect(api.delete).toHaveBeenCalledTimes(2);
    } finally {
        vi.unstubAllEnvs();
    }
});
