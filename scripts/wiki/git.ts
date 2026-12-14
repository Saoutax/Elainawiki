import { simpleGit } from 'simple-git';

export interface CommitInfo {
    hash: string;
    message: string;
    author: string;
    coAuthors: Array<string>;
}

const MAX_SUMMARY_LENGTH = 255;
const FIELD_SEPARATOR = '\x1f';
const GIT_LOG_FORMAT = `%H${FIELD_SEPARATOR}%s${FIELD_SEPARATOR}%an${FIELD_SEPARATOR}%(trailers:key=Co-authored-by,valueonly,separator=|)`;

/**
 * Strip MediaWiki link-breaking characters and collapse to a single first line.
 */
export const sanitizeSummaryText = (text: string): string => {
    const firstLine = text.split(/\r?\n/)[0] ?? '';
    return firstLine
        .replace(/[[\]|{}\r\n]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
};

/**
 * Extract unique co-author names from Git trailer values, excluding the primary author.
 */
export const parseCoAuthors = (raw: string, primaryAuthor: string): Array<string> => {
    if (!raw.trim()) {
        return [];
    }

    const normalizedPrimary = sanitizeSummaryText(primaryAuthor);
    const seen: Set<string> = new Set(normalizedPrimary ? [normalizedPrimary] : []);
    const result: Array<string> = [];

    for (const part of raw.split('|')) {
        const name = sanitizeSummaryText(part.replace(/\s*<[^>]*>$/, ''));
        if (name && !seen.has(name)) {
            seen.add(name);
            result.push(name);
        }
    }

    return result;
};

/**
 * Format a MediaWiki edit summary from commit metadata and optional co-authors,
 * keeping only the first line of the commit message and enforcing a safe length limit.
 */
export const formatCommitSummary = (
    info: CommitInfo | null,
    maxLength = MAX_SUMMARY_LENGTH,
): string => {
    if (!info) {
        return 'Git commit';
    }

    const author = sanitizeSummaryText(info.author) || 'unknown';
    const coAuthors = info.coAuthors.map(sanitizeSummaryText).filter(Boolean);
    const message = sanitizeSummaryText(info.message);

    const buildSummary = (msg: string, coList: Array<string>): string => {
        const coSuffix = coList.length > 0 ? ` (co-authored by ${coList.join(', ')})` : '';
        return `Git commit: [[git:commit/${info.hash}|${msg}]], authored by ${author}${coSuffix}`;
    };

    const full = buildSummary(message, coAuthors);
    if (full.length <= maxLength) {
        return full;
    }

    const withAuthorOnly = buildSummary(message, []);
    const activeCoAuthors = withAuthorOnly.length <= maxLength ? coAuthors : [];
    const suffix =
        activeCoAuthors.length > 0
            ? `]], authored by ${author} (co-authored by ${activeCoAuthors.join(', ')})`
            : `]], authored by ${author}`;
    const prefix = `Git commit: [[git:commit/${info.hash}|`;
    const availableForMsg = maxLength - prefix.length - suffix.length;

    if (availableForMsg >= message.length) {
        return `${prefix}${message}${suffix}`;
    }
    if (availableForMsg > 3) {
        return `${prefix}${message.slice(0, availableForMsg - 3).trimEnd()}...${suffix}`;
    }

    return `${prefix}...${suffix}`.slice(0, maxLength);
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
        const args = ['log', '-n', '1', `--format=${GIT_LOG_FORMAT}`];
        if (paths.length > 0) {
            args.push('--', ...paths);
        }

        const rawOutput = (await git.raw(args)).trim();
        if (!rawOutput) {
            return null;
        }

        const [hash = '', message = '', author = '', coAuthorsRaw = ''] =
            rawOutput.split(FIELD_SEPARATOR);
        if (!hash) {
            return null;
        }

        return {
            hash,
            message,
            author,
            coAuthors: parseCoAuthors(coAuthorsRaw, author),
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
