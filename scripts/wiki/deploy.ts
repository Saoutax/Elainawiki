import 'dotenv/config';
import { consola } from 'consola';
import { ZodError } from 'zod';
import { buildAll } from '../bundler';
import { DeployEnvSchema, formatZodError } from '../config/schemas';
import { createWikiClient } from './client';
import { diffDeploy, hashPages, loadDistPages } from './diff';

export interface DeployOptions {
    message?: string | undefined;
    id?: string | undefined;
    author?: string | undefined;
    dryRun?: boolean | undefined;
    skipBuild?: boolean | undefined;
    allowDelete?: boolean | undefined;
}

const formatSummary = ({ message, id, author }: DeployOptions): string =>
    `Git commit${message ? `: [[git:commit/${id ?? ''}|${message}]], authored by ${author ?? 'unknown'}` : ''}`;

export const deploy = async (options: DeployOptions = {}): Promise<void> => {
    const pages = options.skipBuild ? await loadDistPages() : (await buildAll()).pages;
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

    consola.info(`Deployment plan: ${toUpdate.length} to save, ${toDelete.length} to delete.`);
    for (const item of toUpdate) {
        const tag = item.action === 'create' ? '+' : '~';
        consola.log(`  ${tag} [${item.action}] ${item.title}`);
    }
    for (const title of toDelete) {
        consola.log(`  - [delete] ${title}`);
    }

    if (options.dryRun) {
        consola.info('Dry-run mode enabled, no changes were pushed to the wiki.');
        return;
    }

    const summary = formatSummary(options);
    const [saveFailures, deleteFailures] = await Promise.all([
        client.savePages(toUpdate, summary),
        client.deletePages(toDelete, summary),
    ]);

    const allFailures = [...saveFailures, ...deleteFailures];
    if (allFailures.length > 0) {
        throw new Error(
            `Deployment completed with ${allFailures.length} failure(s):\n${allFailures.join('\n')}`,
        );
    }

    await client.saveDeploymentState(currentHashes, summary);
    consola.success(
        `Deployed ${toUpdate.length} saved and ${toDelete.length} deleted pages successfully.`,
    );
};
