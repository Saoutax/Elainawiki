import { glob, mkdir, rm, writeFile } from 'node:fs/promises';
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
    outFile: string;
    pageTitle: string;
    baseSourcePaths: Array<string>;
    kind: 'script' | 'css';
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

const collectDirTasks = async (
    srcDir: string,
    outDir: string,
    patterns: Array<string>,
    baseSourceDir?: string,
): Promise<Array<BuildTask>> => {
    const tasks: Array<BuildTask> = [];

    for await (const relFile of glob(patterns, { cwd: srcDir })) {
        const fileName = basename(relFile);
        const outName = fileName.replace(/\.ts$/, '.js');
        const srcFile = join(srcDir, relFile);
        tasks.push({
            srcFile,
            outFile: join(outDir, outName),
            pageTitle: `${MEDIAWIKI.prefix}${outName}`,
            baseSourcePaths: [toRepoRelative(baseSourceDir ?? srcFile)],
            kind: fileName.endsWith('.css') ? 'css' : 'script',
        });
    }

    return tasks;
};

const executeTask = async ({
    srcFile,
    outFile,
    pageTitle,
    baseSourcePaths,
    kind,
}: BuildTask): Promise<{
    pageEntry: readonly [string, string];
    sourceEntry: readonly [string, Array<string>];
}> => {
    let raw: Uint8Array | string;
    let extraModules: Array<string> = [];

    if (kind === 'css') {
        raw = await bundleStyle(srcFile);
    } else {
        const result = await bundleScript(srcFile);
        raw = result.code;
        extraModules = result.moduleIds.filter(isUnderSrc).map(toRepoRelative);
    }

    const wrapped = wrapCode(raw);
    await mkdir(dirname(outFile), { recursive: true });
    await writeFile(outFile, wrapped);

    const uniqueSources = [...new Set([...baseSourcePaths, ...extraModules])];
    return {
        pageEntry: [pageTitle, wrapped.toString('utf8').trim()],
        sourceEntry: [pageTitle, uniqueSources],
    };
};

/**
 * Build all enabled gadgets and global styles into `dist/` and return in-memory page contents.
 */
export const buildAll = async (): Promise<BuildResult> => {
    const start = performance.now();
    await rm(PATHS.dist, { recursive: true, force: true });
    await mkdir(PATHS.distGadgets, { recursive: true });

    const { definitionText, enabledGadgets } = await resolveGadgetBuildPlan();
    await writeFile(join(PATHS.distGadgets, 'Gadgets-definition'), definitionText);

    const gadgetTaskGroups = await Promise.all(
        enabledGadgets.map(gadget =>
            collectDirTasks(
                gadget.dirPath,
                join(PATHS.distGadgets, gadget.name),
                ['Gadget-*.js', 'Gadget-*.ts', 'Gadget-*.css'],
                gadget.dirPath,
            ),
        ),
    );
    const globalTasks = await collectDirTasks(PATHS.global, PATHS.distGlobal, [
        '*.js',
        '*.ts',
        '*.css',
    ]);

    const allTasks = [...gadgetTaskGroups.flat(), ...globalTasks];
    const results = await Promise.all(allTasks.map(executeTask));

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
};
