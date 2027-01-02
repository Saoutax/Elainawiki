import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from 'js-yaml';
import { simpleGit } from 'simple-git';
import { z } from 'zod';

export interface CommitInfo {
    hash: string;
    message: string;
    author: string;
    coAuthors: string[];
}

const MAX_SUMMARY_LENGTH = 255;
const FIELD_SEPARATOR = '\x1f';
const GIT_LOG_FORMAT = `%H${FIELD_SEPARATOR}%s${FIELD_SEPARATOR}%aN${FIELD_SEPARATOR}%(trailers:key=Co-authored-by,valueonly,separator=|)`;
const BOT_AUTHORS_PATH = resolve('scripts/config/bot-authors.yaml');
const BotAuthorsSchema = z.array(z.string().min(1));

/**
 * Load excluded bot usernames from `scripts/config/bot-authors.yaml` (lowercased).
 */
export const loadExcludedBots = (filePath = BOT_AUTHORS_PATH): ReadonlySet<string> => {
    const raw = load(readFileSync(filePath, 'utf8'));
    const list = BotAuthorsSchema.parse(raw);
    return new Set(list.map(name => name.trim().toLowerCase()));
};

/**
 * Strip MediaWiki link-breaking characters and collapse to a single first line.
 */
export const sanitizeSummaryText = (text: string): string => {
    const firstLine = text.split(/\r?\n/)[0] ?? '';
    return firstLine
        .replaceAll(/[[\]|{}\r\n]/g, ' ')
        .replaceAll(/\s+/g, ' ')
        .trim();
};

/**
 * Extract unique co-author names from Git trailer values, excluding the primary author.
 */
export const parseCoAuthors = (raw: string, primaryAuthor: string): string[] => {
    if (!raw.trim()) {
        return [];
    }

    const normalizedPrimary = sanitizeSummaryText(primaryAuthor);
    const seen: Set<string> = new Set(normalizedPrimary ? [normalizedPrimary] : []);
    const result: string[] = [];

    for (const part of raw.split('|')) {
        const name = sanitizeSummaryText(part.replace(/\s*<[^>]*>$/, ''));
        if (name && !seen.has(name)) {
            seen.add(name);
            result.push(name);
        }
    }

    return result;
};

const formatAuthorMention = (rawName: string, excludedBots: ReadonlySet<string>): string => {
    const trimmed = rawName.trim();
    if (trimmed && excludedBots.has(trimmed.toLowerCase())) {
        return trimmed.replaceAll(/[\r\n]+/g, ' ');
    }
    const safeName = sanitizeSummaryText(trimmed) || 'unknown';
    return `[[U:${safeName}]]`;
};

/**
 * Format a MediaWiki edit summary from commit metadata and optional co-authors,
 * keeping only the first line of the commit message, linking non-bot users with `[[U:...]]`,
 * and enforcing a safe length limit.
 */
export const formatCommitSummary = (
    info: CommitInfo | null,
    excludedBots: ReadonlySet<string> = new Set(),
    maxLength = MAX_SUMMARY_LENGTH,
): string => {
    if (!info) {
        return 'Git commit';
    }

    const authorMention = formatAuthorMention(info.author || 'unknown', excludedBots);
    const coAuthorMentions = info.coAuthors
        .map(name => name.trim())
        .filter(Boolean)
        .map(name => formatAuthorMention(name, excludedBots));
    const message = sanitizeSummaryText(info.message);

    const buildSummary = (msg: string, coList: string[]): string => {
        const coSuffix = coList.length > 0 ? ` (co-authored by ${coList.join(', ')})` : '';
        return `Git commit: [[git:commit/${info.hash}|${msg}]], authored by ${authorMention}${coSuffix}`;
    };

    const full = buildSummary(message, coAuthorMentions);
    if (full.length <= maxLength) {
        return full;
    }

    const prefix = `Git commit: [[git:commit/${info.hash}|`;
    const formatSuffix = (coList: string[]): string =>
        coList.length > 0
            ? `]], authored by ${authorMention} (co-authored by ${coList.join(', ')})`
            : `]], authored by ${authorMention}`;

    const minMessageBudget = Math.min(message.length, 4);
    const activeCoAuthors: string[] = [];
    for (const mention of coAuthorMentions) {
        const candidate = [...activeCoAuthors, mention];
        if (prefix.length + minMessageBudget + formatSuffix(candidate).length <= maxLength) {
            activeCoAuthors.push(mention);
        } else {
            break;
        }
    }

    const suffix = formatSuffix(activeCoAuthors);
    const availableForMsg = maxLength - prefix.length - suffix.length;

    if (availableForMsg >= message.length) {
        return `${prefix}${message}${suffix}`;
    }
    if (availableForMsg > 3) {
        const budget = availableForMsg - 3;
        const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
        let truncated = '';
        for (const { segment } of segmenter.segment(message)) {
            if (truncated.length + segment.length > budget) {
                break;
            }
            truncated += segment;
        }
        return `${prefix}${truncated.trimEnd()}...${suffix}`;
    }
    if (availableForMsg >= 1) {
        return `${prefix}${'.'.repeat(Math.min(3, availableForMsg))}${suffix}`;
    }

    const fallbackLink = `${prefix}...]]`;
    if (fallbackLink.length <= maxLength) {
        return fallbackLink;
    }
    return `Git commit: ${info.hash.slice(0, 7)}`.slice(0, maxLength);
};

export interface GitSummaryResolver {
    getSummaryForPaths: (paths: string[]) => Promise<string>;
    getHeadSummary: () => Promise<string>;
}

/**
 * Create a cached resolver that queries the latest Git commit per source pathspec
 * using `.mailmap` and `scripts/config/bot-authors.yaml`.
 */
export const createGitSummaryResolver = (): GitSummaryResolver => {
    const git = simpleGit();
    const excludedBots = loadExcludedBots();
    const cache: Map<string, Promise<CommitInfo | null>> = new Map();

    const mapCoAuthorsViaMailmap = async (raw: string): Promise<string> => {
        const entries = raw
            .split('|')
            .map(entry => entry.trim())
            .filter(Boolean);
        if (entries.length === 0) {
            return '';
        }
        try {
            const mapped = await git.raw(['check-mailmap', '--', ...entries]);
            return mapped
                .split(/\r?\n/)
                .map(line => line.trim())
                .filter(Boolean)
                .join('|');
        } catch {
            return raw;
        }
    };

    const queryCommit = async (paths: string[]): Promise<CommitInfo | null> => {
        const args = ['log', '-n', '1', '--use-mailmap', `--format=${GIT_LOG_FORMAT}`];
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

        const mappedCoAuthors = await mapCoAuthorsViaMailmap(coAuthorsRaw);

        return {
            hash,
            message,
            author,
            coAuthors: parseCoAuthors(mappedCoAuthors, author),
        };
    };

    const getCachedCommit = (paths: string[]): Promise<CommitInfo | null> => {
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
        formatCommitSummary(await getCachedCommit([]), excludedBots);

    const getSummaryForPaths = async (paths: string[]): Promise<string> => {
        const info = (await getCachedCommit(paths)) ?? (await getCachedCommit([]));
        return formatCommitSummary(info, excludedBots);
    };

    return {
        getSummaryForPaths,
        getHeadSummary,
    };
};
