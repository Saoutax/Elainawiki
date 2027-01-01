import { type ApiPage, Mwn } from 'mwn';
import { MEDIAWIKI, WIKI_CONFIG } from '../config/constants';
import { type DeploymentState, parseState } from './state';

const options = { rvprop: 'ids|content|contentmodel', redirects: false };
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

export const createReader = (
    bot = new Mwn({ apiUrl: WIKI_CONFIG.apiUrl, userAgent: WIKI_CONFIG.userAgent }),
): WikiReader => {
    const readCurrent = async (title: string) => readRevision(await bot.read(title, options));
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
            // mwn unwraps single-page responses even when passed an array.
            for (const page of Array.isArray(response) ? response : [response]) {
                result.set(page.title, readRevision(page));
            }
            for (const title of batch) {
                if (!result.has(title)) {
                    throw new Error(`Missing API response for ${title}`);
                }
            }
        }
        return result;
    };
    return { readCurrent, fetchDeploymentState, readPages };
};
