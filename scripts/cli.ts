import process from 'node:process';
import { defineCommand, runMain } from 'citty';
import { consola } from 'consola';
import { buildAll } from './bundler';
import { resolveGadgetBuildPlan } from './gadgets/loader';
import { deploy } from './wiki/deploy';

const validateCommand = defineCommand({
    meta: {
        name: 'validate',
        description: 'Validate gadget definitions, section list, and source files',
    },
    run: async () => {
        const { enabledGadgets, totalCount } = await resolveGadgetBuildPlan();
        consola.success(
            `Validated ${totalCount} gadgets (${enabledGadgets.length} enabled, ${totalCount - enabledGadgets.length} disabled).`,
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
        message: {
            type: 'string',
            description: 'Git commit message for edit summary',
        },
        id: {
            type: 'string',
            description: 'Git commit SHA for edit summary',
        },
        author: {
            type: 'string',
            description: 'Git commit author for edit summary',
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
    },
    run: async ({ args }) => {
        await deploy({
            message: args.message,
            id: args.id,
            author: args.author,
            dryRun: args['dry-run'],
            skipBuild: !args.build,
            allowDelete: args.delete,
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

void runMain(main).catch((err: unknown) => {
    consola.error(err);
    process.exitCode = 1;
});
