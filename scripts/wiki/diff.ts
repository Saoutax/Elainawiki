import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { glob, readFile, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { z } from 'zod';
import { MEDIAWIKI, PATHS, PROTECTED_PAGES } from '../config/constants';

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
}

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
    if (!existsSync(PATHS.dist) || !existsSync(defFile)) {
        throw new Error(
            'Missing or incomplete dist/ build artifacts (Gadgets-definition not found). Run `pnpm run build` first.',
        );
    }

    const filePaths: string[] = [];
    for await (const relPath of glob('**/*', { cwd: PATHS.dist })) {
        if (relPath === 'manifest.json' || relPath.startsWith('.tmp-')) {
            continue;
        }
        const fullPath = join(PATHS.dist, relPath);
        if ((await stat(fullPath)).isFile()) {
            filePaths.push(fullPath);
        }
    }

    if (filePaths.length === 0) {
        throw new Error('dist/ contains no deployable files. Run `pnpm run build` first.');
    }

    const entries = await Promise.all(
        filePaths.map(async file => {
            const content = (await readFile(file, 'utf8')).trim();
            const title = `${MEDIAWIKI.prefix}${basename(file)}`;
            return [title, content] as const;
        }),
    );

    const { sourcePathsByTitle } = z
        .object({ sourcePathsByTitle: z.record(z.string(), z.array(z.string()).min(1)) })
        .parse(JSON.parse(await readFile(PATHS.manifest, 'utf8')));
    validateDistTitles(
        entries.map(([title]) => title),
        Object.keys(sourcePathsByTitle),
    );

    return {
        pages: Object.fromEntries(entries),
        sourcePathsByTitle,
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
            if (!(title in newHash) && !PROTECTED_PAGES.has(title)) {
                toDelete.push(title);
            }
        }
    }

    return { toUpdate, toDelete };
};
