import 'dotenv/config';
import { consola } from 'consola';
import { ZodError } from 'zod';
import { buildAll } from '../bundler';
import { MEDIAWIKI } from '../config/constants';
import { DeployEnvSchema, formatZodError } from '../config/schemas';
import { createWikiClient } from './client';
import { diffDeploy, hashPages, loadDistPages } from './diff';
import { createGitSummaryResolver } from './git';

export interface DeployOptions {
    dryRun?: boolean | undefined;
    skipBuild?: boolean | undefined;
    allowDelete?: boolean | undefined;
}

const DEFINITION_PATHSPECS = [
    'src/gadgets/Gadgets-definition-list.yaml',
    ':(glob)src/gadgets/*/definition.yaml',
];

const inferFallbackPaths = (title: string): Array<string> => {
    if (title === MEDIAWIKI.gadgetsDefinition) {
        return DEFINITION_PATHSPECS;
    }
    if (title.startsWith(`${MEDIAWIKI.prefix}Gadget-`)) {
        return ['src/gadgets'];
    }
    return ['src/global'];
};

export const deploy = async (options: DeployOptions = {}): Promise<void> => {
    let pages: Record<string, string>;
    let sourcePathsByTitle: Record<string, Array<string>> = {};

    if (options.skipBuild) {
        pages = await loadDistPages();
    } else {
        const buildResult = await buildAll();
        pages = buildResult.pages;
        sourcePathsByTitle = buildResult.sourcePathsByTitle;
    }

    const currentHashes = hashPages(pages);

    const envResult = DeployEnvSchema.safeParse({
        USERAGENT: process.env['USERAGENT'],
        PASSWORD: process.env['PASSWORD'],
    });

    if (!envResult.success) {
        if (options.dryRun) {
            consola.info(
                `Dry-run: missing credentials (${formatZodError(envResult.error)}), skipping remote diff. Built ${Object.keys(currentHashes).length} deployable pages.`,
            );
            for (const title of Object.keys(currentHashes)) {
                consola.log(`  • ${title}`);
            }
            return;
        }
        const detail =
            envResult.error instanceof ZodError ? formatZodError(envResult.error) : 'Invalid env';
        throw new Error(`Missing or invalid deployment credentials: ${detail}`);
    }

    const client = await createWikiClient(envResult.data);
    const oldState = await client.fetchDeploymentState();
    const { toUpdate, toDelete } = diffDeploy(oldState, currentHashes, options.allowDelete ?? true);

    if (toUpdate.length === 0 && toDelete.length === 0) {
        consola.info('No changes detected, skipping deployment.');
        return;
    }

    const gitResolver = createGitSummaryResolver();
    const resolvePaths = (title: string): Array<string> =>
        sourcePathsByTitle[title] ?? inferFallbackPaths(title);

    const saveTasks = await Promise.all(
        toUpdate.map(async item => ({
            ...item,
            summary: await gitResolver.getSummaryForPaths(resolvePaths(item.title)),
        })),
    );
    const deleteTasks = await Promise.all(
        toDelete.map(async title => ({
            title,
            summary: await gitResolver.getSummaryForPaths(inferFallbackPaths(title)),
        })),
    );

    consola.info(`Deployment plan: ${saveTasks.length} to save, ${deleteTasks.length} to delete.`);
    for (const item of saveTasks) {
        const tag = item.action === 'create' ? '+' : '~';
        consola.log(`  ${tag} [${item.action}] ${item.title} — ${item.summary}`);
    }
    for (const item of deleteTasks) {
        consola.log(`  - [delete] ${item.title} — ${item.summary}`);
    }

    if (options.dryRun) {
        consola.info('Dry-run mode enabled, no changes were pushed to the wiki.');
        return;
    }

    const [saveFailures, deleteFailures] = await Promise.all([
        client.savePages(saveTasks),
        client.deletePages(deleteTasks),
    ]);

    const allFailures = [...saveFailures, ...deleteFailures];
    if (allFailures.length > 0) {
        throw new Error(
            `Deployment completed with ${allFailures.length} failure(s):\n${allFailures.join('\n')}`,
        );
    }

    const headSummary = await gitResolver.getHeadSummary();
    await client.saveDeploymentState(currentHashes, headSummary);
    consola.success(
        `Deployed ${saveTasks.length} saved and ${deleteTasks.length} deleted pages successfully.`,
    );
};
