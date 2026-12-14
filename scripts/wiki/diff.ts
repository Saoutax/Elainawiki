import { createHash } from 'node:crypto';
import { glob, readFile, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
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
    toUpdate: Array<DeployUpdateItem>;
    toDelete: Array<string>;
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
 * Load all built pages from `dist/` (used when `--no-build` is specified).
 */
export const loadDistPages = async (): Promise<Record<string, string>> => {
    const filePaths: Array<string> = [];
    for await (const relPath of glob('**/*', { cwd: PATHS.dist })) {
        const fullPath = join(PATHS.dist, relPath);
        if ((await stat(fullPath)).isFile()) {
            filePaths.push(fullPath);
        }
    }

    const entries = await Promise.all(
        filePaths.map(async file => {
            const content = (await readFile(file, 'utf8')).trim();
            const title = `${MEDIAWIKI.prefix}${basename(file)}`;
            return [title, content] as const;
        }),
    );

    return Object.fromEntries(entries);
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
    const toUpdate: Array<DeployUpdateItem> = [];
    const toDelete: Array<string> = [];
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
