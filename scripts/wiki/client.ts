import { Mwn } from 'mwn';
import { z } from 'zod';
import { MEDIAWIKI, WIKI_CONFIG } from '../config/constants';
import type { DeployEnv } from '../config/schemas';
import { type DeployUpdateItem, sha256 } from './diff';
import { createReader, type WikiReader } from './reader';
import { type Manifest, serializeState } from './state';

export interface DeploySaveTask extends DeployUpdateItem {
    summary: string;
    previousHash?: string | undefined;
    contentModel?: 'html' | undefined;
}

export interface DeployDeleteTask {
    title: string;
    expectedHash: string;
    summary: string;
}

export interface BatchResult {
    succeeded: string[];
    failures: string[];
}

export interface WikiClient extends WikiReader {
    savePages: (
        items: DeploySaveTask[],
    ) => Promise<BatchResult & { revisions: Map<string, number> }>;
    deletePages: (items: DeployDeleteTask[]) => Promise<BatchResult>;
    saveDeploymentState: (
        state: Manifest,
        summary: string,
        revision: number | undefined,
    ) => Promise<void>;
}

const DEFAULT_CONCURRENCY = 5;
// Only generated descriptions can take over legacy wikitext on first publication.
const descriptionTitle =
    /^MediaWiki:Gadget-(?!section-)[A-Za-z0-9_-]+(?:\/zh-(?:cn|hans|tw|hant|hk))?$/u;
export const canAdoptDescription = (
    title: string,
    content: string,
    model: string | undefined,
): boolean =>
    model === 'wikitext' &&
    descriptionTitle.test(title) &&
    content.startsWith('{{Gadget|name=') &&
    content.endsWith('}}');

const EditSuccessSchema = z.object({
    edit: z.object({
        result: z.literal('Success'),
        newrevid: z.number().int().positive().optional(),
    }),
});

const runBounded = async <T extends { title: string }>(
    items: T[],
    concurrency: number,
    worker: (item: T) => Promise<void>,
): Promise<BatchResult> => {
    if (items.length === 0) {
        return { succeeded: [], failures: [] };
    }

    const succeeded: string[] = [];
    const failures: string[] = [];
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
            } catch (error) {
                const message = error instanceof Error ? error.message : String(error);
                failures.push(`${item.title}: ${message}`);
            }
        }
    };

    const workerCount = Math.min(concurrency, items.length);
    await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
    return { succeeded, failures };
};

export const verifyRetiredRevision = (
    expectedHash: string,
    content: string | undefined,
    revision: number | undefined,
): number => {
    if (
        revision === undefined ||
        content === undefined ||
        sha256(content.trim()) !== expectedHash
    ) {
        throw new Error('Current page differs from its deployed content; manual review required.');
    }
    return revision;
};

/**
 * Initialize an authenticated `Mwn` client with validated credentials.
 */
export const createWikiClient = async (env: DeployEnv): Promise<WikiClient> => {
    const bot = await Mwn.init({
        apiUrl: WIKI_CONFIG.apiUrl,
        userAgent: `${WIKI_CONFIG.userAgent} ${env.USERAGENT}`,
        username: WIKI_CONFIG.username,
        password: env.PASSWORD,
        maxRetries: WIKI_CONFIG.maxRetries,
    });

    const reader = createReader(bot);
    const { readCurrent } = reader;

    const guardedEdit = async (
        title: string,
        text: string,
        summary: string,
        revision: number | undefined,
        contentModel?: 'html',
    ): Promise<number | undefined> => {
        const response = await bot.request({
            action: 'edit',
            title,
            text,
            summary,
            token: bot.csrfToken,
            bot: true,
            tags: 'Bot',
            ...(revision === undefined
                ? { createonly: true }
                : { nocreate: true, baserevid: revision }),
            ...(contentModel ? { contentmodel: contentModel } : {}),
        });
        const parsed = EditSuccessSchema.safeParse(response);
        if (!parsed.success) {
            throw new Error(`MediaWiki did not report a successful edit for ${title}.`);
        }
        return parsed.data.edit.newrevid;
    };

    const savePages = async (items: DeploySaveTask[]) => {
        const revisions = new Map<string, number>();
        const result = await runBounded(
            items,
            DEFAULT_CONCURRENCY,
            async ({ title, content, summary, previousHash, contentModel, action }) => {
                const current = await readCurrent(title);
                if (current) {
                    if (contentModel && current.contentModel !== contentModel) {
                        throw new Error(
                            'Current page has an unexpected content model; manual review required.',
                        );
                    }
                    const liveHash = sha256(current.content.trim());
                    if (liveHash === sha256(content.trim())) {
                        revisions.set(title, current.revision);
                        return;
                    }
                    if (
                        liveHash !== previousHash &&
                        !(
                            action === 'create' &&
                            previousHash === undefined &&
                            canAdoptDescription(title, content, current.contentModel)
                        )
                    ) {
                        throw new Error(
                            'Current page differs from its deployed content; manual review required.',
                        );
                    }
                } else if (previousHash !== undefined) {
                    throw new Error('Previously deployed page is missing; manual review required.');
                }
                const revision = await guardedEdit(
                    title,
                    content,
                    summary,
                    current?.revision,
                    contentModel,
                );
                if (revision !== undefined) {
                    revisions.set(title, revision);
                }
            },
        );
        return {
            revisions,
            succeeded: result.succeeded,
            failures: result.failures.map(msg => `save ${msg}`),
        };
    };

    const readRetiredRevision = async ({
        title,
        expectedHash,
    }: DeployDeleteTask): Promise<number | undefined> => {
        const page = await bot.read(title, { rvprop: ['ids', 'content'], redirects: false });
        if ('missing' in page) {
            return undefined;
        }
        const revision = page.revisions?.[0];
        return verifyRetiredRevision(expectedHash, revision?.content, revision?.revid);
    };

    const deletePages = async (items: DeployDeleteTask[]): Promise<BatchResult> => {
        const revisions = new Map<string, number | undefined>();
        const checked = await runBounded(items, DEFAULT_CONCURRENCY, async item => {
            revisions.set(item.title, await readRetiredRevision(item));
        });
        const result = await runBounded(
            items.filter(item => revisions.has(item.title)),
            DEFAULT_CONCURRENCY,
            async item => {
                const current = await readRetiredRevision(item);
                if (current === undefined) {
                    return;
                }
                if (current !== revisions.get(item.title)) {
                    throw new Error(
                        'Revision changed after deletion preflight; manual review required.',
                    );
                }
                // MediaWiki deletion does not offer an atomic base revision check.
                await bot.delete(item.title, item.summary, { tags: 'Bot' });
            },
        );
        return {
            succeeded: result.succeeded,
            failures: [...checked.failures, ...result.failures].map(msg => `delete ${msg}`),
        };
    };

    const saveDeploymentState = async (
        state: Manifest,
        summary: string,
        revision: number | undefined,
    ): Promise<void> => {
        if ((await readCurrent(MEDIAWIKI.deploymentState))?.revision !== revision) {
            throw new Error('Deployment manifest changed; review the live state before retrying.');
        }
        await guardedEdit(MEDIAWIKI.deploymentState, serializeState(state), summary, revision);
    };

    return {
        ...reader,
        savePages,
        deletePages,
        saveDeploymentState,
    };
};
