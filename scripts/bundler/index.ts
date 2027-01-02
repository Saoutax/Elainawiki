import { glob, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative } from 'node:path';
import process from 'node:process';
import { consola } from 'consola';
import { HTML_PREFIX, MEDIAWIKI, PATHS } from '../config/constants';
import { resolveGadgetBuildPlan } from '../gadgets/loader';
import { renderDescription, renderMessage } from '../gadgets/messages';
import { collectHtmlEntries, renderHtmlPageWithSources } from '../html/render';
import { publishBuild } from './publish';
import { bundleScript } from './script';
import { bundleGadgetStyle, bundleStyle } from './style';
import { wrapCode } from './wrap';

interface BuildTarget {
    relOutFile: string;
    pageTitle: string;
    baseSourcePaths: string[];
}

interface FileTask extends BuildTarget {
    srcFile: string;
    kind: 'script' | 'css' | 'gadget-style' | 'json' | 'html';
    isPackage?: boolean | undefined;
    dependencies?: readonly string[] | undefined;
}

interface MessageTask extends BuildTarget {
    kind: 'message';
    content: string;
}

type BuildTask = FileTask | MessageTask;

export interface ArtifactTarget {
    title: string;
    contentModel?: 'html';
}

export interface BuildResult {
    pages: Record<string, string>;
    sourcePathsByTitle: Record<string, string[]>;
    contentModelsByTitle: Record<string, 'html'>;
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

const collectGlobalTasks = async (): Promise<BuildTask[]> => {
    const tasks: BuildTask[] = [];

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
            isPackage: false,
        });
    }

    return tasks;
};

const assertNoDuplicateTasks = (tasks: BuildTask[]): void => {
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
    task: BuildTask,
): Promise<{
    pageEntry: readonly [string, string];
    sourceEntry: readonly [string, string[]];
}> => {
    const { relOutFile, pageTitle, baseSourcePaths, kind } = task;
    let wrapped: Buffer;
    let extraModules: string[];

    if (kind === 'message') {
        wrapped = Buffer.from(task.content);
        extraModules = [];
    } else if (kind === 'html') {
        const result = await renderHtmlPageWithSources(task.srcFile);
        wrapped = Buffer.from(result.html);
        extraModules = result.extraSources.filter(isUnderSrc).map(toRepoRelative);
    } else if (kind === 'json') {
        const parsed = JSON.parse(await readFile(task.srcFile, 'utf8')) as unknown;
        wrapped = Buffer.from(JSON.stringify(parsed));
        extraModules = [];
    } else if (kind === 'css' || kind === 'gadget-style') {
        const bundle = kind === 'gadget-style' ? bundleGadgetStyle : bundleStyle;
        const result = await bundle(task.srcFile);
        wrapped = wrapCode(result.code, 'css');
        extraModules = result.importedFiles.filter(isUnderSrc).map(toRepoRelative);
    } else {
        const result = await bundleScript(task.srcFile, {
            isPackage: task.isPackage ?? false,
            dependencies: task.dependencies,
        });
        wrapped = wrapCode(result.code, 'js');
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

const gadgetFileKind = (filename: string): FileTask['kind'] => {
    if (filename.endsWith('.css')) {
        return 'gadget-style';
    }
    return filename.endsWith('.json') ? 'json' : 'script';
};

export const planBuild = async (): Promise<{
    definitionText: string;
    gadgetCount: number;
    totalCount: number;
    htmlCount: number;
    allTasks: BuildTask[];
}> => {
    const [{ definitionText, sections, enabledGadgets, totalCount }, globalTasks, htmlEntries] =
        await Promise.all([resolveGadgetBuildPlan(), collectGlobalTasks(), collectHtmlEntries()]);

    const gadgetTasks: BuildTask[] = enabledGadgets.flatMap(gadget =>
        gadget.resolvedFiles.map(({ srcFile, outName }) => ({
            srcFile,
            relOutFile: join('gadgets', gadget.name, outName),
            pageTitle: `${MEDIAWIKI.prefix}${outName}`,
            baseSourcePaths: [toRepoRelative(gadget.dirPath)],
            kind: gadgetFileKind(outName),
            isPackage: Boolean(gadget.config.package),
            dependencies: gadget.config.dependencies,
        })),
    );
    const htmlTasks: BuildTask[] = htmlEntries.map(({ name, entry }) => ({
        srcFile: entry,
        relOutFile: join('html', `${name}.html`),
        pageTitle: `${HTML_PREFIX}${name}`,
        baseSourcePaths: [toRepoRelative(dirname(entry))],
        kind: 'html',
    }));
    const messages = [
        ...sections.map(({ section, title }) => ({
            name: `section-${section}`,
            message: renderMessage({ 'zh-cn': title }),
            source: 'src/gadgets/Gadgets-definition-list.toml',
        })),
        ...enabledGadgets.flatMap(({ name, description, dirPath, config }) =>
            description
                ? [
                      {
                          name,
                          message: renderDescription(description, config.default),
                          source: toRepoRelative(join(dirPath, 'definition.toml')),
                      },
                  ]
                : [],
        ),
    ];
    const messageTasks: MessageTask[] = messages.flatMap(({ name, message, source }) =>
        Object.entries(message).map(([variant, content]): MessageTask => ({
            kind: 'message',
            pageTitle: `${MEDIAWIKI.prefix}Gadget-${name}${variant === 'main' ? '' : `/${variant}`}`,
            relOutFile: join('messages', `Gadget-${name}`, `${variant}.wiki`),
            baseSourcePaths: [source, 'scripts/gadgets/messages.ts'],
            content,
        })),
    );
    const allTasks = [...gadgetTasks, ...globalTasks, ...htmlTasks, ...messageTasks];
    assertNoDuplicateTasks(allTasks);

    return {
        definitionText,
        gadgetCount: enabledGadgets.length,
        totalCount,
        htmlCount: htmlEntries.length,
        allTasks,
    };
};

/**
 * Build all enabled gadgets and global styles into a staging directory,
 * then publish to `dist/` with rollback on failure and return in-memory page contents.
 */
export const buildAll = async (): Promise<BuildResult> => {
    const start = performance.now();
    const { definitionText, gadgetCount, allTasks } = await planBuild();
    const stagingDir = await mkdtemp(`${PATHS.dist}.tmp-`);

    try {
        await mkdir(join(stagingDir, 'gadgets'), { recursive: true });
        await writeFile(join(stagingDir, 'gadgets', 'Gadgets-definition'), definitionText);

        const tasks = await Promise.allSettled(allTasks.map(task => executeTask(stagingDir, task)));
        const results = tasks.map(task => {
            if (task.status === 'rejected') {
                throw task.reason;
            }
            return task.value;
        });

        const pages: Record<string, string> = {
            [MEDIAWIKI.gadgetsDefinition]: definitionText.trim(),
            ...Object.fromEntries(results.map(r => r.pageEntry)),
        };

        const sourcePathsByTitle: Record<string, string[]> = {
            [MEDIAWIKI.gadgetsDefinition]: [
                'src/gadgets/Gadgets-definition-list.toml',
                ':(glob)src/gadgets/*/definition.toml',
            ],
            ...Object.fromEntries(results.map(r => r.sourceEntry)),
        };

        const artifactTargets: Record<string, ArtifactTarget> = {
            'gadgets/Gadgets-definition': { title: MEDIAWIKI.gadgetsDefinition },
            ...Object.fromEntries(
                allTasks.map(({ relOutFile, pageTitle, kind }) => [
                    relOutFile.replaceAll('\\', '/'),
                    { title: pageTitle, ...(kind === 'html' ? { contentModel: 'html' } : {}) },
                ]),
            ),
        };
        const contentModelsByTitle = Object.fromEntries(
            allTasks.flatMap(({ pageTitle, kind }) =>
                kind === 'html' ? [[pageTitle, 'html'] as const] : [],
            ),
        );
        await writeFile(
            join(stagingDir, 'manifest.json'),
            JSON.stringify({ sourcePathsByTitle, artifactTargets }, null, 2),
        );

        await publishBuild(stagingDir, PATHS.dist);

        const elapsed = Math.round(performance.now() - start);
        consola.success(
            `Built ${gadgetCount} gadgets and ${allTasks.length} files in ${elapsed}ms`,
        );

        return {
            pages,
            sourcePathsByTitle,
            contentModelsByTitle,
            gadgetCount,
            fileCount: allTasks.length,
        };
    } finally {
        await rm(stagingDir, { recursive: true, force: true });
    }
};
