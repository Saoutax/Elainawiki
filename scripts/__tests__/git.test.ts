import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatCommitSummary, parseCoAuthors } from '../wiki/git';

void describe('wiki/git', () => {
    void it('extracts unique co-authors excluding primary author', () => {
        const raw =
            'Alice <alice@example.com>|Saoutax <saoutax@example.com>|Bob <bob@example.com>|Alice <alice@other.com>';
        assert.deepEqual(parseCoAuthors(raw, 'Saoutax'), ['Alice', 'Bob']);
    });

    void it('formats edit summary with and without co-authors', () => {
        assert.equal(
            formatCommitSummary({
                hash: 'abc123',
                message: 'fix: popup',
                author: 'Saoutax',
                coAuthors: [],
            }),
            'Git commit: [[git:commit/abc123|fix: popup]], authored by Saoutax',
        );

        assert.equal(
            formatCommitSummary({
                hash: 'abc123',
                message: 'fix: popup',
                author: 'Saoutax',
                coAuthors: ['Alice', 'Bob'],
            }),
            'Git commit: [[git:commit/abc123|fix: popup]], authored by Saoutax (co-authored by Alice, Bob)',
        );
    });
});
