import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { type ComponentType, createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PATHS } from '../config/constants';

interface HtmlEntry {
    name: string;
    entry: string;
}

export const collectHtmlEntries = async (): Promise<HtmlEntry[]> => {
    const directories = await readdir(PATHS.html, { withFileTypes: true }).catch(
        (error: unknown) => {
            if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
                return [];
            }
            throw error;
        },
    );
    return Promise.all(
        directories
            .filter(directory => directory.isDirectory())
            .map(async ({ name }) => {
                if (
                    !/^[\p{L}\p{N}][\p{L}\p{N}_-]*$/u.test(name) ||
                    name !== name[0]?.toUpperCase() + name.slice(1)
                ) {
                    throw new Error(`Invalid Html page directory: ${name}`);
                }
                const entry = join(PATHS.html, name, 'index.tsx');
                const info = await stat(entry).catch((error: unknown) => {
                    throw new Error(`Cannot read Html page component: ${entry}`, { cause: error });
                });
                if (!info.isFile()) {
                    throw new Error(`Missing Html page component: ${entry}`);
                }
                return { name, entry };
            }),
    );
};

const isPageComponent = (value: unknown): value is ComponentType => typeof value === 'function';

export const renderHtmlPage = async (entry: string): Promise<string> => {
    const pageModule: unknown = await import(pathToFileURL(entry).href);
    if (
        !pageModule ||
        typeof pageModule !== 'object' ||
        !('default' in pageModule) ||
        !isPageComponent(pageModule.default)
    ) {
        throw new Error(`Html page component must have a default export: ${entry}`);
    }
    const markup = renderToStaticMarkup(createElement(pageModule.default));
    if (!markup) {
        throw new Error(`Html page rendered an empty fragment: ${entry}`);
    }
    return markup;
};
