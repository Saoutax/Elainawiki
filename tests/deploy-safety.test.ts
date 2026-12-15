import { describe, expect, it, vi } from 'vitest';
import { createWikiClient, verifyRetiredRevision } from '../scripts/wiki/client';
import { requireCurrentMain } from '../scripts/wiki/deploy';
import { sha256, validateDistTitles } from '../scripts/wiki/diff';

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
    read: vi.fn<() => Promise<unknown>>(),
    deletePage: vi.fn<() => void>(),
}));
vi.mock('mwn', () => ({
    Mwn: { init: () => Promise.resolve({ read: mocks.read, delete: mocks.deletePage }) },
}));
