import { consola } from 'consola';
import { config as loadDotenv } from 'dotenv';
import { simpleGit } from 'simple-git';
import { ZodError } from 'zod';
import { buildAll } from '../bundler';
import { HTML_PREFIX, MEDIAWIKI } from '../config/constants';
import { DeployEnvSchema, formatZodError } from '../config/schemas';
import { createWikiClient } from './client';
import { diffDeploy, hashPages, loadDistArtifacts } from './diff';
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

const inferFallbackPaths = (title: string): string[] => {
    if (title === MEDIAWIKI.gadgetsDefinition) {
        return DEFINITION_PATHSPECS;
    }
    if (title.startsWith(`${MEDIAWIKI.prefix}Gadget-`)) {
        return ['src/gadgets'];
    }
    if (title.startsWith(HTML_PREFIX)) {
        return ['src/html'];
    }
    return ['src/global'];
};

export const requireCurrentMain = (ref: string | undefined, head: string, remote: string): void => {
    const upstream = remote.trim().split(/\s+/u);
    if (ref !== 'refs/heads/main' || upstream[1] !== ref || head !== upstream[0]) {
        throw new Error('Deployment requires the current main commit.');
    }
};

export const deploy = async (options: DeployOptions = {}): Promise<void> => {
    loadDotenv({ quiet: true });
    const artifacts = options.skipBuild ? await loadDistArtifacts() : await buildAll();
    const { pages, sourcePathsByTitle, contentModelsByTitle } = artifacts;
    const currentHashes = hashPages(pages);

    const envResult = DeployEnvSchema.safeParse({
        USERAGENT: process.env.USERAGENT,
        PASSWORD: process.env.PASSWORD,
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

    const allowDelete = !options.skipBuild && (options.allowDelete ?? true);
    const client = await createWikiClient(envResult.data);
    const { hashes: oldState, revision: stateRevision } = await client.fetchDeploymentState();
    const { toUpdate, toDelete } = diffDeploy(oldState, currentHashes, allowDelete);

    if (toUpdate.length === 0 && toDelete.length === 0) {
        consola.info('No changes detected, skipping deployment.');
        return;
    }

    const gitResolver = createGitSummaryResolver();
    const resolvePaths = (title: string): string[] =>
        sourcePathsByTitle[title] ?? inferFallbackPaths(title);

    const saveTasks = await Promise.all(
        toUpdate.map(async item => ({
            ...item,
            previousHash: oldState[item.title],
            summary: await gitResolver.getSummaryForPaths(resolvePaths(item.title)),
            contentModel: contentModelsByTitle[item.title],
        })),
    );
    const deleteTasks = await Promise.all(
        toDelete.map(async title => ({
            title,
            expectedHash: oldState[title] ?? '',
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

    if (process.env.GITHUB_ACTIONS === 'true') {
        const git = simpleGit();
        requireCurrentMain(
            process.env.GITHUB_REF,
            (await git.revparse(['HEAD'])).trim(),
            await git.listRemote(['--exit-code', 'origin', 'refs/heads/main']),
        );
    }

    const nextState: Record<string, string> = { ...oldState };
    const headSummary = await gitResolver.getHeadSummary();
    const saveBatches = [
        saveTasks.filter(task => !task.contentModel && task.title !== MEDIAWIKI.gadgetsDefinition),
        saveTasks.filter(task => task.title === MEDIAWIKI.gadgetsDefinition),
        saveTasks.filter(task => task.contentModel === 'html'),
    ];
    let saved = 0;
    for (const batch of saveBatches) {
        const result = await client.savePages(batch);
        for (const title of result.succeeded) {
            const entry = currentHashes[title];
            if (entry) {
                nextState[title] = entry.hash;
            }
        }
        saved += result.succeeded.length;
        if (result.failures.length > 0) {
            if (saved > 0) {
                await client.saveDeploymentState(nextState, headSummary, stateRevision);
            }
            throw new Error(
                `Deployment aborted after ${result.failures.length} save failure(s) (no pages were deleted):\n${result.failures.join('\n')}`,
            );
        }
    }

    const deleteResult = await client.deletePages(deleteTasks);
    for (const title of deleteResult.succeeded) {
        delete nextState[title];
    }

    if (saved > 0 || deleteResult.succeeded.length > 0) {
        await client.saveDeploymentState(nextState, headSummary, stateRevision);
    }

    if (deleteResult.failures.length > 0) {
        throw new Error(
            `Deployment completed with ${deleteResult.failures.length} delete failure(s):\n${deleteResult.failures.join('\n')}`,
        );
    }

    consola.success(
        `Deployed ${saveTasks.length} saved and ${deleteTasks.length} deleted pages successfully.`,
    );
};
