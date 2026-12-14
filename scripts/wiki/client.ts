import { consola } from 'consola';
import { Mwn } from 'mwn';
import { MEDIAWIKI, WIKI_CONFIG } from '../config/constants';
import type { DeployEnv } from '../config/schemas';
import type { ContentHashMap, DeployUpdateItem } from './diff';

export interface DeploySaveTask extends DeployUpdateItem {
    summary: string;
}

export interface DeployDeleteTask {
    title: string;
    summary: string;
}

export interface WikiClient {
    fetchDeploymentState: () => Promise<Record<string, string>>;
    savePages: (items: Array<DeploySaveTask>) => Promise<Array<string>>;
    deletePages: (items: Array<DeployDeleteTask>) => Promise<Array<string>>;
    saveDeploymentState: (state: ContentHashMap, summary: string) => Promise<void>;
}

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

    const savePages = async (items: Array<DeploySaveTask>): Promise<Array<string>> => {
        if (items.length === 0) {
            return [];
        }
        const { failures } = await bot.batchOperation(items, async ({ title, content, summary }) =>
            bot.save(title, content, summary, { bot: true, tags: 'Bot' }),
        );
        return Object.entries(failures).map(([item, err]) => `save ${item}: ${err.message}`);
    };

    const deletePages = async (items: Array<DeployDeleteTask>): Promise<Array<string>> => {
        if (items.length === 0) {
            return [];
        }
        const { failures } = await bot.batchOperation(items, async ({ title, summary }) => {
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
        return Object.entries(failures).map(([item, err]) => `delete ${item}: ${err.message}`);
    };

    const saveDeploymentState = async (state: ContentHashMap, summary: string): Promise<void> => {
        const payload = JSON.stringify(
            Object.fromEntries(Object.entries(state).map(([key, { hash }]) => [key, hash])),
        );
        await bot.save(MEDIAWIKI.deploymentState, payload, summary, {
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
