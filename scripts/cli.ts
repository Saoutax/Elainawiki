import process from 'node:process';
import { defineCommand, runMain } from 'citty';
import { consola } from 'consola';
import { buildAll, planBuild } from './bundler';
import { sanitizeError } from './error';
import { deploy } from './wiki/deploy';

const validateCommand = defineCommand({
    meta: {
        name: 'validate',
        description: 'Validate gadget definitions, section list, and source files',
    },
    run: async () => {
        const { gadgetCount, totalCount, htmlCount } = await planBuild();
        consola.success(
            `Validated ${totalCount} gadgets (${gadgetCount} enabled, ${totalCount - gadgetCount} disabled) and ${htmlCount} HTML pages.`,
        );
    },
});

const buildCommand = defineCommand({
    meta: {
        name: 'build',
        description: 'Build gadgets and global styles into dist/',
    },
    run: async () => {
        await buildAll();
    },
});

const deployCommand = defineCommand({
    meta: {
        name: 'deploy',
        description: 'Build and deploy changed pages to the wiki',
    },
    args: {
        audit: {
            type: 'boolean',
            default: false,
            description: 'Check live pages and deployment state without editing the wiki',
        },
        'dry-run': {
            type: 'boolean',
            default: false,
            description: 'Preview changes without pushing to the wiki',
        },
        build: {
            type: 'boolean',
            default: true,
            description: 'Run build before deploying (use --no-build to skip)',
        },
        delete: {
            type: 'boolean',
            default: true,
            description: 'Delete removed/disabled wiki pages (use --no-delete to skip)',
        },
        'allow-dirty': {
            type: 'boolean',
            default: false,
            description: 'Allow deploying from a dirty local git working tree',
        },
    },
    run: async ({ args }) => {
        await deploy({
            audit: args.audit,
            dryRun: args['dry-run'],
            skipBuild: !args.build,
            allowDelete: args.delete,
            allowDirty: args['allow-dirty'],
        });
    },
});

const main = defineCommand({
    meta: {
        name: 'elainawiki',
        description: 'Elainawiki gadget build, validation, and deployment CLI',
    },
    subCommands: {
        validate: validateCommand,
        build: buildCommand,
        deploy: deployCommand,
    },
});

void runMain(main).catch((error: unknown) => {
    consola.error(sanitizeError(error));
    process.exitCode = 1;
});
