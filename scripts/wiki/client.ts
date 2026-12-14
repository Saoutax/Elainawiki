import { consola } from 'consola';
import { Mwn } from 'mwn';
import { MEDIAWIKI, WIKI_CONFIG } from '../config/constants';
import type { DeployEnv } from '../config/schemas';
import type { DeployUpdateItem } from './diff';

export interface DeploySaveTask extends DeployUpdateItem {
    summary: string;
}

export interface DeployDeleteTask {
    title: string;
    summary: string;
}

export interface BatchResult {
    succeeded: Array<string>;
    failures: Array<string>;
}

export interface WikiClient {
    fetchDeploymentState: () => Promise<Record<string, string>>;
    savePages: (items: Array<DeploySaveTask>) => Promise<BatchResult>;
    deletePages: (items: Array<DeployDeleteTask>) => Promise<BatchResult>;
    saveDeploymentState: (state: Record<string, string>, summary: string) => Promise<void>;
}

const DEFAULT_CONCURRENCY = 5;

const runBounded = async <T extends { title: string }>(
    items: Array<T>,
    concurrency: number,
    worker: (item: T) => Promise<void>,
): Promise<BatchResult> => {
    if (items.length === 0) {
        return { succeeded: [], failures: [] };
    }

    const succeeded: Array<string> = [];
    const failures: Array<string> = [];
    let cursor = 0;

    const runWorker = async (): Promise<void> => {
        while (cursor < items.length) {
            const index = cursor++;
            const item = items[index];
            if (!item) {
                continue;
            }
            try {
                await worker(item);
                succeeded.push(item.title);
            } catch (err) {
                const message = err instanceof Error ? err.message : String(err);
                failures.push(`${item.title}: ${message}`);
            }
        }
    };

    const workerCount = Math.min(concurrency, items.length);
    await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
    return { succeeded, failures };
};

/**
 * Initialize an authenticated `Mwn` client with validated credentials.
 */
export const createWikiClient = async (env: DeployEnv): Promise<WikiClient> => {
    const bot = await Mwn.init({
        apiUrl: WIKI_CONFIG.apiUrl,
        userAgent: `${env.USERAGENT} (Github Actions; Saoutax-bot)`,
        username: WIKI_CONFIG.username,
        password: env.PASSWORD,
        maxRetries: WIKI_CONFIG.maxRetries,
    });

    const fetchDeploymentState = async (): Promise<Record<string, string>> => {
        const data = await bot.read(MEDIAWIKI.deploymentState, {
            rvprop: ['content'],
        });
        const content = 'missing' in data ? '' : (data.revisions?.[0]?.content ?? '');
        return content ? (JSON.parse(content) as Record<string, string>) : {};
    };

    const savePages = async (items: Array<DeploySaveTask>): Promise<BatchResult> => {
        const result = await runBounded(
            items,
            DEFAULT_CONCURRENCY,
            async ({ title, content, summary }) => {
                await bot.save(title, content, summary, { bot: true, tags: 'Bot' });
            },
        );
        return {
            succeeded: result.succeeded,
            failures: result.failures.map(msg => `save ${msg}`),
        };
    };

    const deletePages = async (items: Array<DeployDeleteTask>): Promise<BatchResult> => {
        const result = await runBounded(items, DEFAULT_CONCURRENCY, async ({ title, summary }) => {
            try {
                await bot.delete(title, summary, { tags: 'Bot' });
            } catch (err) {
                const code = (err as { code?: string }).code;
                if (code === 'missingtitle') {
                    consola.warn(`Page ${title} was already missing on wiki, skipping delete.`);
                    return;
                }
                throw err;
            }
        });
        return {
            succeeded: result.succeeded,
            failures: result.failures.map(msg => `delete ${msg}`),
        };
    };

    const saveDeploymentState = async (
        state: Record<string, string>,
        summary: string,
    ): Promise<void> => {
        await bot.save(MEDIAWIKI.deploymentState, JSON.stringify(state), summary, {
            bot: true,
            tags: 'Bot',
        });
    };

    return {
        fetchDeploymentState,
        savePages,
        deletePages,
        saveDeploymentState,
    };
};
