import { type ApiPage, Mwn } from 'mwn';
import { MEDIAWIKI, WIKI_CONFIG } from '../config/constants';
import { type DeploymentState, parseState } from './state';

const options = { rvprop: 'ids|content|contentmodel', redirects: false };

const capitalizeFirst = (value: string): string =>
    value ? `${value[0]!.toUpperCase()}${value.slice(1)}` : value;

/**
 * Compute a MediaWiki-normalized lookup key for a page title so underscores,
 * repeated spaces, and first-character casing differences match API responses.
 */
export const canonicalTitleKey = (title: string): string => {
    const normalized = title.trim().replaceAll('_', ' ').replaceAll(/\s+/gu, ' ');
    const colon = normalized.indexOf(':');
    if (colon === -1) {
        return capitalizeFirst(normalized);
    }
    const namespace = normalized.slice(0, colon).trim().toLowerCase();
    const rest = capitalizeFirst(normalized.slice(colon + 1).trim());
    return `${namespace}:${rest}`;
};

const readRevision = (page: ApiPage) => {
    if ('missing' in page) {
        return undefined;
    }
    const revision = page.revisions?.[0];
    if (revision?.revid === undefined || revision.content === undefined) {
        throw new Error(
            `Cannot verify the current revision of ${page.title}; manual review required.`,
        );
    }
    return {
        content: revision.content,
        revision: revision.revid,
        contentModel: revision.contentmodel,
    };
};

type LivePage = ReturnType<typeof readRevision>;
export interface WikiReader {
    readCurrent: (title: string) => Promise<LivePage>;
    readPages: (titles: string[]) => Promise<Map<string, LivePage>>;
    fetchDeploymentState: () => Promise<DeploymentState>;
}

export interface ReadCapableBot {
    read: {
        (
            titles: string,
            options?: { rvprop: string; redirects: boolean },
        ): Promise<ApiPage | ApiPage[]>;
        (
            titles: string[],
            options?: { rvprop: string; redirects: boolean },
        ): Promise<ApiPage | ApiPage[]>;
    };
}

export const createReader = (
    bot: ReadCapableBot = new Mwn({
        apiUrl: WIKI_CONFIG.apiUrl,
        userAgent: WIKI_CONFIG.userAgent,
        maxRetries: WIKI_CONFIG.maxRetries,
    }),
): WikiReader => {
    const readCurrent = async (title: string) => {
        const page = await bot.read(title, options);
        return readRevision(Array.isArray(page) ? page[0]! : page);
    };
    const fetchDeploymentState = async (): Promise<DeploymentState> => {
        const current = await readCurrent(MEDIAWIKI.deploymentState);
        return current
            ? parseState(current.content, current.revision)
            : { pages: {}, revision: undefined };
    };
    const readPages = async (titles: string[]) => {
        const result = new Map<string, ReturnType<typeof readRevision>>();
        for (let start = 0; start < titles.length; start += 40) {
            const batch = titles.slice(start, start + 40);
            const response = await bot.read(batch, options);
            const byExact = new Map<string, ReturnType<typeof readRevision>>();
            const byCanonical = new Map<string, ReturnType<typeof readRevision>>();
            // mwn unwraps single-page responses even when passed an array.
            for (const page of Array.isArray(response) ? response : [response]) {
                const live = readRevision(page);
                byExact.set(page.title, live);
                byCanonical.set(canonicalTitleKey(page.title), live);
            }
            for (const title of batch) {
                if (byExact.has(title)) {
                    result.set(title, byExact.get(title));
                    continue;
                }
                const canonical = canonicalTitleKey(title);
                if (byCanonical.has(canonical)) {
                    result.set(title, byCanonical.get(canonical));
                    continue;
                }
                throw new Error(`Missing API response for ${title}`);
            }
        }
        return result;
    };
    return { readCurrent, fetchDeploymentState, readPages };
};
