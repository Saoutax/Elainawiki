import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { glob, readFile, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { z } from 'zod';
import { HTML_PREFIX, MEDIAWIKI, PATHS, PROTECTED_PAGES } from '../config/constants';

export interface HashEntry {
    content: string;
    hash: string;
}

export type ContentHashMap = Record<string, HashEntry>;

export interface DeployUpdateItem {
    title: string;
    content: string;
    action: 'create' | 'update';
}

export interface DeployDiff {
    toUpdate: DeployUpdateItem[];
    toDelete: string[];
}

export interface DistArtifacts {
    pages: Record<string, string>;
    sourcePathsByTitle: Record<string, string[]>;
    contentModelsByTitle: Record<string, 'html'>;
}

const ManifestSchema = z.object({
    sourcePathsByTitle: z.record(z.string(), z.array(z.string()).min(1)),
    artifactTargets: z
        .record(
            z.string(),
            z.object({
                title: z.string().min(1),
                contentModel: z.literal('html').optional(),
            }),
        )
        .optional(),
});

export const sha256 = (content: string): string =>
    createHash('sha256').update(content, 'utf8').digest('hex');

/**
 * Compute SHA-256 hashes from an in-memory map of `title -> content`.
 */
export const hashPages = (pages: Record<string, string>): ContentHashMap =>
    Object.fromEntries(
        Object.entries(pages).map(([title, raw]) => {
            const content = raw.trim();
            return [title, { content, hash: sha256(content) }] as const;
        }),
    );

/**
 * Load and validate built pages and manifest from `dist/` (used when `--no-build` is specified).
 */
export const loadDistArtifacts = async (): Promise<DistArtifacts> => {
    const defFile = join(PATHS.distGadgets, 'Gadgets-definition');
    if (!existsSync(PATHS.dist) || !existsSync(defFile) || !existsSync(PATHS.manifest)) {
        throw new Error('Missing or incomplete dist/ build artifacts. Run `pnpm run build` first.');
    }

    const filePaths: string[] = [];
    for await (const relPath of glob('**/*', { cwd: PATHS.dist })) {
        if (relPath === 'manifest.json') {
            continue;
        }
        if ((await stat(join(PATHS.dist, relPath))).isFile()) {
            filePaths.push(relPath.replaceAll('\\', '/'));
        }
    }

    if (filePaths.length === 0) {
        throw new Error('dist/ contains no deployable files. Run `pnpm run build` first.');
    }

    const { artifactTargets, sourcePathsByTitle } = ManifestSchema.parse(
        JSON.parse(await readFile(PATHS.manifest, 'utf8')),
    );
    if (artifactTargets) {
        validateDistTitles(filePaths, Object.keys(artifactTargets));
    }
    const entries = await Promise.all(
        filePaths.map(async path => {
            const target = artifactTargets?.[path];
            const title = target?.title ?? `${MEDIAWIKI.prefix}${basename(path)}`;
            if (
                title.startsWith(HTML_PREFIX) !== (target?.contentModel === 'html') ||
                (path.startsWith('html/') && !title.startsWith(HTML_PREFIX))
            ) {
                throw new Error(`Invalid HTML title or content model for artifact: ${path}`);
            }
            const content = (await readFile(join(PATHS.dist, path), 'utf8')).trim();
            return { title, content, contentModel: target?.contentModel };
        }),
    );
    validateDistTitles(
        entries.map(({ title }) => title),
        Object.keys(sourcePathsByTitle),
    );

    return {
        pages: Object.fromEntries(entries.map(({ title, content }) => [title, content])),
        sourcePathsByTitle,
        contentModelsByTitle: Object.fromEntries(
            entries.flatMap(({ title, contentModel }) =>
                contentModel ? [[title, contentModel] as const] : [],
            ),
        ),
    };
};

export const validateDistTitles = (actual: string[], expected: string[]): void => {
    const titles = new Set(actual);
    if (
        titles.size !== actual.length ||
        titles.size !== expected.length ||
        expected.some(title => !titles.has(title))
    ) {
        throw new Error('dist/ files do not exactly match the deployment manifest. Rebuild first.');
    }
};

/**
 * Compare previous `MediaWiki:Deployment.json` hashes with current build hashes
 * to determine pages to create, update, or delete.
 */
export const diffDeploy = (
    oldHash: Record<string, string>,
    newHash: ContentHashMap,
    allowDelete = true,
): DeployDiff => {
    const toUpdate: DeployUpdateItem[] = [];
    const toDelete: string[] = [];
    const hasPreviousState = Object.keys(oldHash).length > 0;

    for (const [title, { content, hash }] of Object.entries(newHash)) {
        if (!(title in oldHash)) {
            toUpdate.push({ title, content, action: 'create' });
        } else if (oldHash[title] !== hash) {
            toUpdate.push({ title, content, action: 'update' });
        }
    }

    if (allowDelete && hasPreviousState) {
        for (const title of Object.keys(oldHash)) {
            if (
                !(title in newHash) &&
                !PROTECTED_PAGES.has(title) &&
                !title.startsWith(HTML_PREFIX)
            ) {
                toDelete.push(title);
            }
        }
    }

    return { toUpdate, toDelete };
};

/**
 * Find tracked `Html:` pages removed from the current build.
 * Removed `Html:` pages stay online on the wiki, so full deploys drop them from
 * `MediaWiki:Deployment.json` instead of deleting them.
 */
export const findRetiredHtmlPages = (
    oldHash: Record<string, string>,
    newHash: ContentHashMap,
): string[] =>
    Object.keys(oldHash).filter(title => title.startsWith(HTML_PREFIX) && !(title in newHash));
