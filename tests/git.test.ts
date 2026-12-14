import { describe, expect, it } from 'vitest';
import { formatCommitSummary, parseCoAuthors } from '../scripts/wiki/git';

describe('wiki/git', () => {
    it('extracts unique co-authors excluding primary author', () => {
        const raw =
            'Alice <alice@example.com>|Saoutax <saoutax@example.com>|Bob <bob@example.com>|Alice <alice@other.com>';
        expect(parseCoAuthors(raw, 'Saoutax')).toEqual(['Alice', 'Bob']);
    });

    it('formats edit summary with and without co-authors', () => {
        expect(
            formatCommitSummary({
                hash: 'abc123',
                message: 'fix: popup',
                author: 'Saoutax',
                coAuthors: [],
            }),
        ).toBe('Git commit: [[git:commit/abc123|fix: popup]], authored by Saoutax');

        expect(
            formatCommitSummary({
                hash: 'abc123',
                message: 'fix: popup',
                author: 'Saoutax',
                coAuthors: ['Alice', 'Bob'],
            }),
        ).toBe(
            'Git commit: [[git:commit/abc123|fix: popup]], authored by Saoutax (co-authored by Alice, Bob)',
        );
    });
});
