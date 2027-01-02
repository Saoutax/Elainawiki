import { describe, expect, it, vi } from 'vitest';
import { sanitizeError } from '../../scripts/error';
import {
    createWikiClient,
    verifyRetiredRevision,
    withRateLimitRetry,
} from '../../scripts/wiki/client';
import { assertCleanWorkingTree, requireCurrentMain } from '../../scripts/wiki/deploy';
import { sha256, validateDistTitles } from '../../scripts/wiki/diff';

describe('deployment preflight', () => {
    it('rejects missing, extra or duplicate artifacts', () => {
        const expected = ['MediaWiki:Gadgets-definition', 'MediaWiki:Gadget-A.js'];
        expect(() => validateDistTitles(expected.toReversed(), expected)).not.toThrow();
        expect(() => validateDistTitles(expected.slice(0, 1), expected)).toThrow('manifest');
        expect(() => validateDistTitles([...expected, 'MediaWiki:B.js'], expected)).toThrow(
            'manifest',
        );
        expect(() => validateDistTitles([expected[0]!, expected[0]!], expected)).toThrow(
            'manifest',
        );
    });

    it('rejects branch dispatches and stale or unverifiable GitHub commits', () => {
        const remote = 'latest\trefs/heads/main\n';
        expect(() => requireCurrentMain('refs/heads/main', 'latest', remote)).not.toThrow();
        expect(() => requireCurrentMain('refs/heads/main', 'older', remote)).toThrow(
            'current main',
        );
        expect(() => requireCurrentMain('refs/heads/feature', 'latest', remote)).toThrow(
            'current main',
        );
        expect(() => requireCurrentMain('refs/heads/main', 'latest', '')).toThrow('current main');
    });

    it('requires a readable revision matching the last deployed text before deletion', () => {
        const expected = sha256('last deployed');
        expect(verifyRetiredRevision(expected, 'last deployed\n', 42)).toBe(42);
        expect(() => verifyRetiredRevision(expected, 'human edit', 43)).toThrow('manual review');
        expect(() => verifyRetiredRevision(expected, undefined, 43)).toThrow('manual review');
    });
});

it('does not delete modified pages or pages changed after preflight', async () => {
    const read = mocks.read.mockReset();
    mocks.deletePage.mockClear();
    const original = { revisions: [{ content: 'deployed', revid: 1 }] };
    read.mockResolvedValueOnce({ revisions: [{ content: 'human edit', revid: 2 }] });
    const client = await createWikiClient({ USERAGENT: 'test', PASSWORD: 'test' });
    const tasks = [
        { title: 'MediaWiki:Gadget-A.js', summary: 'test', expectedHash: sha256('deployed') },
    ];
    expect((await client.deletePages(tasks)).failures).toHaveLength(1);
    read.mockResolvedValueOnce(original).mockResolvedValueOnce({
        revisions: [{ content: 'deployed', revid: 2 }],
    });
    expect((await client.deletePages(tasks)).failures).toHaveLength(1);
    expect(mocks.deletePage).not.toHaveBeenCalled();
});

const mocks = vi.hoisted(() => ({
    init: vi.fn<(config: Record<string, unknown>) => void>(),
    read: vi.fn<(title: string, options: { redirects: boolean }) => Promise<unknown>>(),
    deletePage: vi.fn<() => void>(),
    request: vi.fn<() => Promise<unknown>>(),
}));
vi.mock('mwn', () => ({
    Mwn: {
        init: (config: Record<string, unknown>) => {
            mocks.init(config);
            return Promise.resolve({
                read: mocks.read,
                delete: mocks.deletePage,
                request: mocks.request,
            });
        },
    },
}));

const manifest = {
    version: 2,
    deployment: { commit: 'a'.repeat(40), timestamp: new Date().toISOString(), status: 'complete' },
    pages: {},
} as const;
const revision = (content: string, revid: number) => ({ revisions: [{ content, revid }] });
const getClient = async () => {
    mocks.read.mockReset();
    mocks.request.mockReset().mockResolvedValue({ edit: { result: 'Success' } });
    return createWikiClient({ USERAGENT: 'test', PASSWORD: 'test' });
};

describe('guarded deployment edits', () => {
    const title = 'MediaWiki:Gadget-A.js';
    const task = { title, content: 'new text', action: 'update' as const, summary: 'test' };

    it.each(['', '/zh-cn', '/zh-hans', '/zh-tw', '/zh-hant', '/zh-hk'])(
        'adopts an untracked description%s against the revision just read',
        async suffix => {
            const client = await getClient();
            const page = `MediaWiki:Gadget-HeimuToggle${suffix}`;
            const item = {
                ...task,
                title: page,
                action: 'create' as const,
                content: '{{Gadget|name=黑幕}}',
            };
            mocks.read.mockResolvedValue({
                revisions: [{ content: 'legacy', revid: 8, contentmodel: 'wikitext' }],
            });
            expect((await client.savePages([item])).succeeded).toEqual([page]);
            expect(mocks.request).toHaveBeenCalledWith(
                expect.objectContaining({ title: page, baserevid: 8, nocreate: true }),
            );
            expect(
                (
                    await client.savePages([
                        { ...item, action: 'update', previousHash: sha256('tracked') },
                    ])
                ).failures,
            ).toHaveLength(1);
            expect(mocks.request).toHaveBeenCalledTimes(1);
        },
    );

    it.each([
        ['Gadget-A.js', 'wikitext'],
        ['Gadget-A.css', 'wikitext'],
        ['Gadget-section-User', 'wikitext'],
        ['Gadget-A/doc', 'wikitext'],
        ['Gadget-A', 'javascript'],
        ['Gadgets-definition', 'wikitext'],
    ])('rejects untracked %s with model %s', async (name, contentmodel) => {
        const client = await getClient();
        mocks.read.mockResolvedValueOnce({
            revisions: [{ content: 'legacy', revid: 8, contentmodel }],
        });
        const result = await client.savePages([
            { ...task, title: `MediaWiki:${name}`, action: 'create', content: '{{Gadget|name=A}}' },
        ]);
        expect(result.failures).toHaveLength(1);
        expect(mocks.request).not.toHaveBeenCalled();
    });

    it('uses the last-read revision when publishing a normal tracked update', async () => {
        const client = await getClient();
        mocks.read.mockResolvedValueOnce(revision('old text', 7));
        expect(
            (await client.savePages([{ ...task, previousHash: sha256('old text') }])).succeeded,
        ).toEqual([title]);
        expect(mocks.request).toHaveBeenCalledWith(
            expect.objectContaining({ title, baserevid: 7, nocreate: true, text: 'new text' }),
        );
    });

    it('preserves unexpected live text and reconciles pages already matching the build', async () => {
        const client = await getClient();
        const tracked = { ...task, previousHash: sha256('old text') };
        mocks.read
            .mockResolvedValueOnce(revision('manual edit', 8))
            .mockResolvedValueOnce(revision('new text', 9));
        expect((await client.savePages([tracked])).failures[0]).toContain('manual review');
        expect((await client.savePages([tracked])).succeeded).toEqual([title]);
        expect(mocks.request).not.toHaveBeenCalled();
    });

    it('creates new pages only if they are still missing', async () => {
        const client = await getClient();
        mocks.read.mockResolvedValueOnce({ missing: true });
        expect((await client.savePages([{ ...task, action: 'create' }])).succeeded).toEqual([
            title,
        ]);
        expect(mocks.request).toHaveBeenCalledWith(
            expect.objectContaining({ title, createonly: true }),
        );
    });

    it('does not count an unsuccessful response as published', async () => {
        const client = await getClient();
        mocks.read.mockResolvedValueOnce({ missing: true });
        mocks.request.mockResolvedValueOnce({ edit: { result: 'Failure' } });
        const result = await client.savePages([{ ...task, action: 'create' }]);
        expect(result.succeeded).toEqual([]);
        expect(result.failures[0]).toContain('did not report a successful edit');
    });

    it('refuses to replace a manifest changed after it was read', async () => {
        const client = await getClient();
        mocks.read
            .mockResolvedValueOnce(revision('{}', 42))
            .mockResolvedValueOnce(revision('{}', 43));
        const state = await client.fetchDeploymentState();
        await expect(client.saveDeploymentState(manifest, 'test', state.revision)).rejects.toThrow(
            'manifest changed',
        );
        expect(mocks.request).not.toHaveBeenCalled();
    });

    it('writes an unchanged manifest against its snapshot revision', async () => {
        const client = await getClient();
        mocks.read.mockResolvedValue(revision('{}', 42));
        const state = await client.fetchDeploymentState();
        await client.saveDeploymentState(manifest, 'test', state.revision);
        expect(mocks.request).toHaveBeenCalledWith(
            expect.objectContaining({ baserevid: 42, nocreate: true }),
        );
    });
});

describe('exact title and content model verification', () => {
    it('never follows redirects when saving or deleting a managed page', async () => {
        const client = await getClient();
        const title = 'MediaWiki:Gadget-A.js';
        const oldContent = 'old deployed text';
        mocks.read.mockImplementation(async (_title, options) =>
            revision(!options.redirects ? '#REDIRECT [[MediaWiki:Gadget-B.js]]' : oldContent, 7),
        );
        mocks.deletePage.mockClear();
        const saved = await client.savePages([
            {
                title,
                content: 'new text',
                action: 'update',
                summary: 'test',
                previousHash: sha256(oldContent),
            },
        ]);
        const deleted = await client.deletePages([
            { title, expectedHash: sha256(oldContent), summary: 'test' },
        ]);
        expect(saved.failures).toHaveLength(1);
        expect(deleted.failures).toHaveLength(1);
        expect(mocks.request).not.toHaveBeenCalled();
        expect(mocks.deletePage).not.toHaveBeenCalled();
    });

    it('refuses to adopt an existing page with the wrong HTML content model', async () => {
        const client = await getClient();
        const task = {
            title: 'Html:Mainpage',
            content: '<p>hello</p>',
            action: 'create' as const,
            summary: 'test',
            contentModel: 'html' as const,
        };
        mocks.read.mockResolvedValueOnce({
            revisions: [{ content: task.content, revid: 7, contentmodel: 'wikitext' }],
        });
        expect((await client.savePages([task])).failures[0]).toContain('unexpected content model');
        mocks.read.mockResolvedValueOnce({
            revisions: [{ content: task.content, revid: 7, contentmodel: 'html' }],
        });
        expect((await client.savePages([task])).succeeded).toEqual([task.title]);
        expect(mocks.request).not.toHaveBeenCalled();
    });
});

describe('credential sanitization, rate-limit retries, and dirty-tree guard', () => {
    it('strips request/config objects and redacts lgpassword/token secrets from errors', () => {
        const raw = Object.assign(
            new Error('Login failed: lgpassword=super%2Fsecret&token=abc123'),
            {
                code: 'mwn_failedlogin',
                request: { data: 'action=login&lgpassword=super%2Fsecret' },
                config: { headers: { Cookie: 'session=secret' } },
                response: { status: 403, headers: { 'set-cookie': 'x=y' } },
            },
        );
        const cleaned = sanitizeError(raw);
        expect(cleaned.message).toContain('lgpassword=[REDACTED]');
        expect(cleaned.message).toContain('token=[REDACTED]');
        expect(cleaned.message).not.toContain('super%2Fsecret');
        expect('request' in cleaned).toBe(false);
        expect('config' in cleaned).toBe(false);
        expect('response' in cleaned).toBe(false);
        expect(Reflect.get(cleaned, 'code')).toBe('mwn_failedlogin');
    });

    it('configures assert=user on Mwn.init', async () => {
        mocks.init.mockClear();
        await getClient();
        expect(mocks.init).toHaveBeenCalledWith(
            expect.objectContaining({
                defaultParams: { assert: 'user' },
            }),
        );
    });

    it('retries MediaWiki ratelimited errors with backoff and respects retry-after', async () => {
        const waits: number[] = [];
        let attempts = 0;
        const result = await withRateLimitRetry(
            async () => {
                attempts += 1;
                if (attempts === 1) {
                    throw Object.assign(new Error('Rate limited'), {
                        code: 'ratelimited',
                        response: { headers: { 'retry-after': '3' } },
                    });
                }
                if (attempts === 2) {
                    throw Object.assign(new Error('Rate limited'), { code: 'ratelimited' });
                }
                return 'ok';
            },
            {
                baseDelayMs: 500,
                maxRetries: 3,
                sleep: async ms => {
                    waits.push(ms);
                },
            },
        );
        expect(result).toBe('ok');
        expect(waits).toEqual([3000, 1000]);
    });

    it('blocks dirty local working trees unless allowDirty is enabled', () => {
        expect(() => assertCleanWorkingTree(true, false)).not.toThrow();
        expect(() => assertCleanWorkingTree(false, false)).toThrow('uncommitted changes');
        expect(() => assertCleanWorkingTree(false, true)).not.toThrow();
    });
});
