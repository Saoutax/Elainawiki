import { expect, it, vi } from 'vitest';
import { MEDIAWIKI } from '../../scripts/config/constants';
import { deploy } from '../../scripts/wiki/deploy';
import { sha256 } from '../../scripts/wiki/diff';
import { parseState } from '../../scripts/wiki/state';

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
    const snapshot = () => parseState(live.get(deploymentState) ?? '', 5);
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
        return { edit: { result: 'Success', newrevid: 11 } };
    });
    api.delete
        .mockRejectedValueOnce(new Error('delete interrupted'))
        .mockImplementation(async (title: string) => live.delete(title));
    try {
        await expect(deploy({ allowDirty: true })).rejects.toThrow('save interrupted');
        expect(api.delete).not.toHaveBeenCalled();
        expect(snapshot().deployment?.status).toBe('partial');
        expect(snapshot().pages).toEqual({
            [old]: { hash: initial[old] },
            [gadgetsDefinition]: { hash: initial[gadgetsDefinition] },
            [script]: { hash: sha256('script'), revision: 11 },
        });
        expect(live.get(gadgetsDefinition)).toBe('old list');

        failSave = false;
        await expect(deploy({ allowDirty: true })).rejects.toThrow('delete interrupted');
        expect(live.get(gadgetsDefinition)).toBe('new list');
        expect(snapshot().deployment?.status).toBe('partial');
        expect(live.get(deploymentState)).toContain(old);
        expect(api.delete).toHaveBeenCalledWith(old, 'test', { tags: 'Bot' });

        await deploy({ allowDirty: true });
        expect(snapshot().deployment?.status).toBe('complete');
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

it('migrates a matching legacy deployment without republishing pages', async () => {
    vi.stubEnv('GITHUB_ACTIONS', 'false');
    vi.stubEnv('USERAGENT', 'test');
    vi.stubEnv('PASSWORD', 'test');
    const { deploymentState, gadgetsDefinition } = MEDIAWIKI;
    const content: Record<string, string> = {
        'MediaWiki:Gadget-New.js': 'script',
        'MediaWiki:Gadget-New': '{{Gadget|name=New}}',
        [gadgetsDefinition]: 'new list',
    };
    const hashes = Object.fromEntries(
        Object.entries(content).map(([key, value]) => [key, sha256(value)]),
    );
    const legacy = JSON.stringify(hashes);
    const read = (title: string) => ({
        title,
        revisions: [{ revid: 42, content: title === deploymentState ? legacy : content[title] }],
    });
    api.read.mockImplementation(async (title: string | string[]) =>
        Array.isArray(title) ? title.map(read) : read(title),
    );
    api.request.mockReset().mockResolvedValue({ edit: { result: 'Success' } });
    api.delete.mockClear();
    try {
        await deploy({ dryRun: true });
        expect(api.request).not.toHaveBeenCalled();
        await deploy({ allowDirty: true });
        expect(api.request).toHaveBeenCalledTimes(1);
        const edit = api.request.mock.calls[0]?.[0];
        expect(edit?.title).toBe(deploymentState);
        const state = parseState(edit?.text ?? '', 43);
        expect(state.deployment?.status).toBe('complete');
        expect(state.pages[gadgetsDefinition]).toEqual({
            hash: hashes[gadgetsDefinition],
            revision: 42,
        });
        expect(api.delete).not.toHaveBeenCalled();
    } finally {
        vi.unstubAllEnvs();
    }
});

it('untracks retired Html pages without deleting them and tolerates empty GITHUB_RUN_ID', async () => {
    vi.stubEnv('GITHUB_ACTIONS', 'false');
    vi.stubEnv('GITHUB_RUN_ID', '   ');
    vi.stubEnv('USERAGENT', 'test');
    vi.stubEnv('PASSWORD', 'test');
    const { deploymentState, gadgetsDefinition } = MEDIAWIKI;
    const retiredHtml = 'Html:LegacyPage';
    const content: Record<string, string> = {
        'MediaWiki:Gadget-New.js': 'script',
        'MediaWiki:Gadget-New': '{{Gadget|name=New}}',
        [gadgetsDefinition]: 'new list',
    };
    const manifest = {
        version: 2,
        deployment: {
            commit: 'a'.repeat(40),
            timestamp: '2027-01-01T00:00:00Z',
            status: 'complete',
        },
        pages: {
            ...Object.fromEntries(
                Object.entries(content).map(([key, value]) => [
                    key,
                    { hash: sha256(value), revision: 10 },
                ]),
            ),
            [retiredHtml]: { hash: sha256('<p>old</p>'), revision: 7 },
        },
    };
    const serialized = JSON.stringify(manifest);
    api.read.mockImplementation(async (title: string) => ({
        title,
        revisions: [
            {
                revid: 10,
                content: title === deploymentState ? serialized : content[title],
                contentmodel: 'wikitext',
            },
        ],
    }));
    api.request.mockReset().mockResolvedValue({ edit: { result: 'Success', newrevid: 11 } });
    api.delete.mockClear();
    try {
        await deploy({ allowDirty: true });
        expect(api.delete).not.toHaveBeenCalled();
        expect(api.request).toHaveBeenCalledTimes(1);
        const edit = api.request.mock.calls[0]?.[0];
        expect(edit?.title).toBe(deploymentState);
        const next = parseState(edit?.text ?? '', 11);
        expect(next.pages[retiredHtml]).toBeUndefined();
        expect(next.deployment?.runId).toBeUndefined();
        expect(next.deployment?.status).toBe('complete');
    } finally {
        vi.unstubAllEnvs();
    }
});
