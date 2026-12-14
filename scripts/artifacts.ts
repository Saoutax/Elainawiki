import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import FastGlob from 'fast-glob';

export const DEFINITION_FILE = 'Gadgets-definition';
export const MANIFEST_TITLE = 'MediaWiki:Deployment.json';

export interface Artifact {
    title: string;
    content: string;
    hash: string;
}

export const toWikiTitle = (file: string) => {
    const name = basename(file);
    if (name !== DEFINITION_FILE && !/^[\p{L}\p{N}_. -]+\.(?:js|css)$/u.test(name)) {
        throw new Error(`Unsupported artifact name: ${file}`);
    }
    return `MediaWiki:${name}`;
};

export const assertUniqueOutputs = (files: Array<string>) => {
    const titles: Map<string, string> = new Map();
    for (const file of files) {
        const key = toWikiTitle(file).replaceAll('_', ' ').replace(/ +/g, ' ').toLowerCase();
        const previous = titles.get(key);
        if (previous) {
            throw new Error(`Artifact name collision: ${previous} and ${file}`);
        }
        titles.set(key, file);
    }
};

export const readArtifacts = async (distDir: string): Promise<Array<Artifact>> => {
    const files = (
        await FastGlob(
            ['gadgets/Gadgets-definition', 'gadgets/*/*.{js,css}', 'global/*.{js,css}'],
            {
                cwd: distDir,
                absolute: true,
                followSymbolicLinks: false,
            },
        )
    ).sort();
    if (!files.some(file => basename(file) === DEFINITION_FILE)) {
        throw new Error('Missing Gadgets-definition in build output');
    }
    assertUniqueOutputs(files);
    return Promise.all(
        files.map(async file => {
            const content = (await readFile(file, 'utf8')).trim();
            return {
                title: toWikiTitle(file),
                content,
                hash: createHash('sha256').update(content).digest('hex'),
            };
        }),
    );
};
