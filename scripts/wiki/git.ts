import { simpleGit } from 'simple-git';
import type { LogOptions } from 'simple-git';

export interface CommitInfo {
    hash: string;
    message: string;
    author: string;
    coAuthors: Array<string>;
}

interface RawCommitFields {
    hash: string;
    message: string;
    author: string;
    coAuthors: string;
}

const LOG_FORMAT: RawCommitFields = {
    hash: '%H',
    message: '%s',
    author: '%an',
    coAuthors: '%(trailers:key=Co-authored-by,valueonly,separator=|)',
};

/**
 * Extract unique co-author names from Git trailer values, excluding the primary author.
 */
export const parseCoAuthors = (raw: string, primaryAuthor: string): Array<string> => {
    if (!raw.trim()) {
        return [];
    }

    const seen: Set<string> = new Set([primaryAuthor]);
    const result: Array<string> = [];

    for (const part of raw.split('|')) {
        const name = part.replace(/\s*<[^>]*>$/, '').trim();
        if (name && !seen.has(name)) {
            seen.add(name);
            result.push(name);
        }
    }

    return result;
};

/**
 * Format a MediaWiki edit summary from commit metadata and optional co-authors.
 */
export const formatCommitSummary = (info: CommitInfo | null): string => {
    if (!info) {
        return 'Git commit';
    }

    const base = `Git commit: [[git:commit/${info.hash}|${info.message}]], authored by ${info.author}`;
    if (info.coAuthors.length === 0) {
        return base;
    }

    return `${base} (co-authored by ${info.coAuthors.join(', ')})`;
};

export interface GitSummaryResolver {
    getSummaryForPaths: (paths: Array<string>) => Promise<string>;
    getHeadSummary: () => Promise<string>;
}

/**
 * Create a cached resolver that queries the latest Git commit per source pathspec.
 */
export const createGitSummaryResolver = (): GitSummaryResolver => {
    const git = simpleGit();
    const cache: Map<string, Promise<CommitInfo | null>> = new Map();

    const queryCommit = async (paths: Array<string>): Promise<CommitInfo | null> => {
        const pathArgs =
            paths.length > 0
                ? { '--': null, ...Object.fromEntries(paths.map(p => [p, null])) }
                : {};

        const options: LogOptions<RawCommitFields> & Record<string, unknown> = {
            maxCount: 1,
            format: LOG_FORMAT,
            ...pathArgs,
        };

        const result = await git.log<RawCommitFields>(options);
        const latest = result.latest;
        if (!latest) {
            return null;
        }

        return {
            hash: latest.hash,
            message: latest.message,
            author: latest.author,
            coAuthors: parseCoAuthors(latest.coAuthors, latest.author),
        };
    };

    const getCachedCommit = (paths: Array<string>): Promise<CommitInfo | null> => {
        const key = paths.join('\0');
        const existing = cache.get(key);
        if (existing) {
            return existing;
        }

        const pending = queryCommit(paths);
        cache.set(key, pending);
        return pending;
    };

    const getHeadSummary = async (): Promise<string> =>
        formatCommitSummary(await getCachedCommit([]));

    const getSummaryForPaths = async (paths: Array<string>): Promise<string> => {
        const info = (await getCachedCommit(paths)) ?? (await getCachedCommit([]));
        return formatCommitSummary(info);
    };

    return {
        getSummaryForPaths,
        getHeadSummary,
    };
};
