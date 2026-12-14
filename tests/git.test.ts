import { describe, expect, it } from 'vitest';
import { formatCommitSummary, parseCoAuthors, sanitizeSummaryText } from '../scripts/wiki/git';

describe('wiki/git', () => {
    it('extracts unique co-authors excluding primary author', () => {
        const raw =
            'Alice <alice@example.com>|Saoutax <saoutax@example.com>|Bob <bob@example.com>|Alice <alice@other.com>';
        expect(parseCoAuthors(raw, 'Saoutax')).toEqual(['Alice', 'Bob']);
    });

    it('keeps only the first line and strips MediaWiki link markup', () => {
        expect(sanitizeSummaryText('feat: [popup]|{x}\n\nbody line 2')).toBe('feat: popup x');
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

    it('truncates long commit messages to stay within maxLength', () => {
        const summary = formatCommitSummary(
            {
                hash: 'abc1234567890',
                message: 'a'.repeat(300),
                author: 'Saoutax',
                coAuthors: ['Alice'],
            },
            140,
        );
        expect(summary.length).toBeLessThanOrEqual(140);
        expect(summary).toContain('...');
        expect(summary).toContain('authored by Saoutax');
        expect(summary).toContain(']]');
    });
});
