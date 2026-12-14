import { glob, mkdir, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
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
    kind: 'script' | 'css';
}

export interface BuildResult {
    pages: Record<string, string>;
    gadgetCount: number;
    fileCount: number;
}

const collectDirTasks = async (
    srcDir: string,
    outDir: string,
    patterns: Array<string>,
): Promise<Array<BuildTask>> => {
    const tasks: Array<BuildTask> = [];

    for await (const relFile of glob(patterns, { cwd: srcDir })) {
        const fileName = basename(relFile);
        const outName = fileName.replace(/\.ts$/, '.js');
        tasks.push({
            srcFile: join(srcDir, relFile),
            outFile: join(outDir, outName),
            pageTitle: `${MEDIAWIKI.prefix}${outName}`,
            kind: fileName.endsWith('.css') ? 'css' : 'script',
        });
    }

    return tasks;
};

const executeTask = async ({
    srcFile,
    outFile,
    pageTitle,
    kind,
}: BuildTask): Promise<readonly [string, string]> => {
    const raw = kind === 'css' ? await bundleStyle(srcFile) : await bundleScript(srcFile);
    const wrapped = wrapCode(raw);
    await mkdir(dirname(outFile), { recursive: true });
    await writeFile(outFile, wrapped);
    return [pageTitle, wrapped.toString('utf8').trim()];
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
            collectDirTasks(gadget.dirPath, join(PATHS.distGadgets, gadget.name), [
                'Gadget-*.js',
                'Gadget-*.ts',
                'Gadget-*.css',
            ]),
        ),
    );
    const globalTasks = await collectDirTasks(PATHS.global, PATHS.distGlobal, [
        '*.js',
        '*.ts',
        '*.css',
    ]);

    const allTasks = [...gadgetTaskGroups.flat(), ...globalTasks];
    const builtEntries = await Promise.all(allTasks.map(executeTask));

    const pages: Record<string, string> = {
        [MEDIAWIKI.gadgetsDefinition]: definitionText.trim(),
        ...Object.fromEntries(builtEntries),
    };

    const elapsed = Math.round(performance.now() - start);
    consola.success(
        `Built ${enabledGadgets.length} gadgets and ${allTasks.length} files in ${elapsed}ms`,
    );

    return {
        pages,
        gadgetCount: enabledGadgets.length,
        fileCount: allTasks.length,
    };
};
