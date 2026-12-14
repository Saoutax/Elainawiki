import { glob, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative } from 'node:path';
import process from 'node:process';
import { consola } from 'consola';
import { MEDIAWIKI, PATHS } from '../config/constants';
import { resolveGadgetBuildPlan } from '../gadgets/loader';
import { bundleScript } from './script';
import { bundleStyle } from './style';
import { wrapCode } from './wrap';

interface BuildTask {
    srcFile: string;
    relOutFile: string;
    pageTitle: string;
    baseSourcePaths: Array<string>;
    kind: 'script' | 'css' | 'json';
}

export interface BuildResult {
    pages: Record<string, string>;
    sourcePathsByTitle: Record<string, Array<string>>;
    gadgetCount: number;
    fileCount: number;
}

const toRepoRelative = (filePath: string): string =>
    relative(process.cwd(), filePath).replaceAll('\\', '/');

const isUnderSrc = (moduleId: string): boolean => {
    if (!isAbsolute(moduleId)) {
        return false;
    }
    const rel = relative(PATHS.src, moduleId);
    return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
};

const collectGlobalTasks = async (): Promise<Array<BuildTask>> => {
    const tasks: Array<BuildTask> = [];

    for await (const relFile of glob(['*.js', '*.ts', '*.css'], { cwd: PATHS.global })) {
        const fileName = basename(relFile);
        const outName = fileName.replace(/\.ts$/, '.js');
        const srcFile = join(PATHS.global, relFile);
        tasks.push({
            srcFile,
            relOutFile: join('global', outName),
            pageTitle: `${MEDIAWIKI.prefix}${outName}`,
            baseSourcePaths: [toRepoRelative(srcFile)],
            kind: fileName.endsWith('.css') ? 'css' : 'script',
        });
    }

    return tasks;
};

const assertNoDuplicateTasks = (tasks: Array<BuildTask>): void => {
    const seenOutFiles: Set<string> = new Set();
    const seenTitles: Set<string> = new Set([MEDIAWIKI.gadgetsDefinition]);

    for (const task of tasks) {
        if (seenOutFiles.has(task.relOutFile)) {
            throw new Error(`Duplicate build output path: ${task.relOutFile}`);
        }
        if (seenTitles.has(task.pageTitle)) {
            throw new Error(`Duplicate target wiki page title: ${task.pageTitle}`);
        }
        seenOutFiles.add(task.relOutFile);
        seenTitles.add(task.pageTitle);
    }
};

const executeTask = async (
    stagingDir: string,
    { srcFile, relOutFile, pageTitle, baseSourcePaths, kind }: BuildTask,
): Promise<{
    pageEntry: readonly [string, string];
    sourceEntry: readonly [string, Array<string>];
}> => {
    let wrapped: Buffer;
    let extraModules: Array<string>;

    if (kind === 'json') {
        const parsed = JSON.parse(await readFile(srcFile, 'utf8')) as unknown;
        wrapped = Buffer.from(JSON.stringify(parsed));
        extraModules = [];
    } else if (kind === 'css') {
        const result = await bundleStyle(srcFile);
        wrapped = wrapCode(result.code);
        extraModules = result.importedFiles.filter(isUnderSrc).map(toRepoRelative);
    } else {
        const result = await bundleScript(srcFile);
        wrapped = wrapCode(result.code);
        extraModules = result.moduleIds.filter(isUnderSrc).map(toRepoRelative);
    }

    const outFile = join(stagingDir, relOutFile);
    await mkdir(dirname(outFile), { recursive: true });
    await writeFile(outFile, wrapped);

    const uniqueSources = [...new Set([...baseSourcePaths, ...extraModules])];
    return {
        pageEntry: [pageTitle, wrapped.toString('utf8').trim()],
        sourceEntry: [pageTitle, uniqueSources],
    };
};

/**
 * Build all enabled gadgets and global styles into a staging directory,
 * then promote atomically to `dist/` and return in-memory page contents.
 */
export const buildAll = async (): Promise<BuildResult> => {
    const start = performance.now();
    const { definitionText, enabledGadgets } = await resolveGadgetBuildPlan();

    const gadgetTasks: Array<BuildTask> = enabledGadgets.flatMap(gadget =>
        gadget.resolvedFiles.map(({ srcFile, outName }) => ({
            srcFile,
            relOutFile: join('gadgets', gadget.name, outName),
            pageTitle: `${MEDIAWIKI.prefix}${outName}`,
            baseSourcePaths: [toRepoRelative(gadget.dirPath)],
            kind: outName.endsWith('.css') ? 'css' : outName.endsWith('.json') ? 'json' : 'script',
        })),
    );
    const globalTasks = await collectGlobalTasks();
    const allTasks = [...gadgetTasks, ...globalTasks];
    assertNoDuplicateTasks(allTasks);

    const stagingName = `.tmp-${process.pid}`;
    const stagingDir = join(PATHS.dist, stagingName);
    await rm(stagingDir, { recursive: true, force: true });

    try {
        await mkdir(join(stagingDir, 'gadgets'), { recursive: true });
        await writeFile(join(stagingDir, 'gadgets', 'Gadgets-definition'), definitionText);

        const results = await Promise.all(allTasks.map(task => executeTask(stagingDir, task)));

        const pages: Record<string, string> = {
            [MEDIAWIKI.gadgetsDefinition]: definitionText.trim(),
            ...Object.fromEntries(results.map(r => r.pageEntry)),
        };

        const sourcePathsByTitle: Record<string, Array<string>> = {
            [MEDIAWIKI.gadgetsDefinition]: [
                'src/gadgets/Gadgets-definition-list.yaml',
                ':(glob)src/gadgets/*/definition.yaml',
            ],
            ...Object.fromEntries(results.map(r => r.sourceEntry)),
        };

        await writeFile(
            join(stagingDir, 'manifest.json'),
            JSON.stringify({ sourcePathsByTitle }, null, 2),
        );

        const existingEntries = await readdir(PATHS.dist);
        await Promise.all(
            existingEntries
                .filter(entry => !entry.startsWith('.tmp-'))
                .map(entry => rm(join(PATHS.dist, entry), { recursive: true, force: true })),
        );

        const stagedEntries = await readdir(stagingDir);
        await Promise.all(
            stagedEntries.map(entry => rename(join(stagingDir, entry), join(PATHS.dist, entry))),
        );
        await rm(stagingDir, { recursive: true, force: true });

        const elapsed = Math.round(performance.now() - start);
        consola.success(
            `Built ${enabledGadgets.length} gadgets and ${allTasks.length} files in ${elapsed}ms`,
        );

        return {
            pages,
            sourcePathsByTitle,
            gadgetCount: enabledGadgets.length,
            fileCount: allTasks.length,
        };
    } catch (err) {
        await rm(stagingDir, { recursive: true, force: true });
        throw err;
    }
};
