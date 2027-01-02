import { consola } from 'consola';
import { config as loadDotenv } from 'dotenv';
import { simpleGit } from 'simple-git';
import { ZodError } from 'zod';
import { buildAll } from '../bundler';
import { HTML_PREFIX, MEDIAWIKI } from '../config/constants';
import { DeployEnvSchema, formatZodError } from '../config/schemas';
import { auditDeployment } from './audit';
import { createWikiClient } from './client';
import { diffDeploy, findRetiredHtmlPages, hashPages, loadDistArtifacts, sha256 } from './diff';
import { createGitSummaryResolver } from './git';
import { type Manifest, stateHashes } from './state';

export interface DeployOptions {
    audit?: boolean | undefined;
    dryRun?: boolean | undefined;
    skipBuild?: boolean | undefined;
    allowDelete?: boolean | undefined;
    allowDirty?: boolean | undefined;
}

const DEFINITION_PATHSPECS = [
    'src/gadgets/Gadgets-definition-list.toml',
    ':(glob)src/gadgets/*/definition.toml',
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

export const assertCleanWorkingTree = (isClean: boolean, allowDirty: boolean): void => {
    if (isClean) {
        return;
    }
    if (allowDirty) {
        consola.warn(
            'Deploying from a dirty working tree; recorded commit metadata may not match deployed files.',
        );
        return;
    }
    throw new Error(
        'Working tree has uncommitted changes. Commit your changes or pass --allow-dirty to deploy.',
    );
};

export const deploy = async (options: DeployOptions = {}): Promise<void> => {
    loadDotenv({ quiet: true });
    const artifacts = options.skipBuild ? await loadDistArtifacts() : await buildAll();
    const { pages, sourcePathsByTitle, contentModelsByTitle } = artifacts;
    const currentHashes = hashPages(pages);

    if (options.audit) {
        return auditDeployment(currentHashes, contentModelsByTitle);
    }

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
    const state = await client.fetchDeploymentState();
    const oldState = stateHashes(state);
    const { toUpdate, toDelete: retired } = diffDeploy(oldState, currentHashes);
    const toDelete = allowDelete ? retired : [];
    const retiredHtml = options.skipBuild ? [] : findRetiredHtmlPages(oldState, currentHashes);
    const deferred = toDelete.length !== retired.length;

    if (
        toUpdate.length === 0 &&
        toDelete.length === 0 &&
        retiredHtml.length === 0 &&
        (state.deployment?.status === 'complete' || deferred || state.revision === undefined)
    ) {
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

    consola.info(
        `Deployment plan: ${saveTasks.length} to save, ${deleteTasks.length} to delete${retiredHtml.length ? `, ${retiredHtml.length} retired HTML to untrack` : ''}.`,
    );
    for (const item of saveTasks) {
        const tag = item.action === 'create' ? '+' : '~';
        consola.log(`  ${tag} [${item.action}] ${item.title} — ${item.summary}`);
    }
    for (const item of deleteTasks) {
        consola.log(`  - [delete] ${item.title} — ${item.summary}`);
    }
    for (const title of retiredHtml) {
        consola.log(`  ~ [untrack] ${title} (kept online)`);
    }

    if (options.dryRun) {
        consola.info('Dry-run mode enabled, no changes were pushed to the wiki.');
        return;
    }

    const git = simpleGit();
    const commit = (await git.revparse(['HEAD'])).trim();
    if (process.env.GITHUB_ACTIONS === 'true') {
        requireCurrentMain(
            process.env.GITHUB_REF,
            commit,
            await git.listRemote(['--exit-code', 'origin', 'refs/heads/main']),
        );
    } else {
        assertCleanWorkingTree((await git.status()).isClean(), Boolean(options.allowDirty));
    }

    const nextState = { ...state.pages };
    const headSummary = await gitResolver.getHeadSummary();
    const rawRunId = process.env.GITHUB_RUN_ID?.trim();
    const runId = rawRunId !== undefined && rawRunId.length > 0 ? rawRunId : undefined;
    const persist = async (status: Manifest['deployment']['status']) =>
        client.saveDeploymentState(
            {
                version: 2,
                pages: nextState,
                deployment: {
                    commit,
                    timestamp: new Date().toISOString(),
                    status,
                    runId,
                },
            },
            headSummary,
            state.revision,
        );
    // Backfill legacy entries only after checking the actual live text.
    const missingRevisions = Object.keys(nextState).filter(
        title =>
            nextState[title]?.revision === undefined &&
            currentHashes[title]?.hash === oldState[title],
    );
    if (missingRevisions.length) {
        for (const [title, current] of await client.readPages(missingRevisions)) {
            const entry = nextState[title];
            if (current && entry && sha256(current.content.trim()) === entry.hash) {
                entry.revision = current.revision;
            }
        }
    }
    const saveBatches = [
        saveTasks.filter(task => !task.contentModel && task.title !== MEDIAWIKI.gadgetsDefinition),
        saveTasks.filter(task => task.title === MEDIAWIKI.gadgetsDefinition),
        saveTasks.filter(task => task.contentModel === 'html'),
    ];

    for (const batch of saveBatches) {
        const result = await client.savePages(batch);
        for (const title of result.succeeded) {
            const entry = currentHashes[title];
            if (entry) {
                nextState[title] = { hash: entry.hash, revision: result.revisions.get(title) };
            }
        }

        if (result.failures.length > 0) {
            await persist('partial');
            throw new Error(
                `Deployment aborted after ${result.failures.length} save failure(s) (no pages were deleted):\n${result.failures.join('\n')}`,
            );
        }
    }

    const deleteResult = await client.deletePages(deleteTasks);
    for (const title of deleteResult.succeeded) {
        delete nextState[title];
    }
    for (const title of retiredHtml) {
        delete nextState[title];
    }

    await persist(deleteResult.failures.length || deferred ? 'partial' : 'complete');

    if (deleteResult.failures.length > 0) {
        throw new Error(
            `Deployment completed with ${deleteResult.failures.length} delete failure(s):\n${deleteResult.failures.join('\n')}`,
        );
    }

    consola.success(
        `Deployed ${saveTasks.length} saved and ${deleteTasks.length} deleted pages successfully.`,
    );
};
