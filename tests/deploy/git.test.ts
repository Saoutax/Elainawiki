import { describe, expect, it } from 'vitest';
import {
    formatCommitSummary,
    loadExcludedBots,
    parseCoAuthors,
    sanitizeSummaryText,
} from '../../scripts/wiki/git';

describe('wiki/git', () => {
    it('extracts unique co-authors excluding primary author', () => {
        const raw =
            'Alice <alice@example.com>|Saoutax <saoutax@example.com>|Bob <bob@example.com>|Alice <alice@other.com>';
        expect(parseCoAuthors(raw, 'Saoutax')).toEqual(['Alice', 'Bob']);
    });

    it('keeps only the first line and strips MediaWiki link markup', () => {
        expect(sanitizeSummaryText('feat: [popup]|{x}\n\nbody line 2')).toBe('feat: popup x');
    });

    it('formats edit summary with [[U:...]] links and excludes configured bots', () => {
        const excludedBots = loadExcludedBots();

        expect(
            formatCommitSummary(
                {
                    hash: 'abc123',
                    message: 'fix: popup',
                    author: 'Saoutax',
                    coAuthors: [],
                },
                excludedBots,
            ),
        ).toBe('Git commit: [[git:commit/abc123|fix: popup]], authored by [[U:Saoutax]]');

        expect(
            formatCommitSummary(
                {
                    hash: 'abc123',
                    message: 'chore: deps',
                    author: 'dependabot[bot]',
                    coAuthors: ['Saoutax', 'renovate[bot]'],
                },
                excludedBots,
            ),
        ).toBe(
            'Git commit: [[git:commit/abc123|chore: deps]], authored by dependabot[bot] (co-authored by [[U:Saoutax]], renovate[bot])',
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
            new Set(),
            140,
        );
        expect(summary.length).toBeLessThanOrEqual(140);
        expect(summary).toContain('...');
        expect(summary).toContain('authored by [[U:Saoutax]]');
        expect(summary).toContain(']]');
    });

    it('drops overflowing co-authors instead of slicing through [[U:...]] links', () => {
        const coAuthors = Array.from({ length: 12 }, (_, index) => `Contributor${index}`);
        const summary = formatCommitSummary(
            {
                hash: 'a'.repeat(40),
                message: 'feat(build): harden deployment summary truncation',
                author: 'Saoutax',
                coAuthors,
            },
            new Set(),
            180,
        );
        expect(summary.length).toBeLessThanOrEqual(180);
        expect(summary).toContain('authored by [[U:Saoutax]]');
        // Every opened wiki link must be closed.
        const opens = summary.match(/\[\[/g)?.length ?? 0;
        const closes = summary.match(/\]\]/g)?.length ?? 0;
        expect(opens).toBe(closes);
        expect(opens).toBeGreaterThanOrEqual(2);
    });
});
