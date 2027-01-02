import { readdir, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { type ComponentType, createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { bundleScript } from '../bundler/script';
import { bundleGadgetStyle } from '../bundler/style';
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

export interface RenderedHtmlPage {
    html: string;
    extraSources: string[];
}

export const renderHtmlPageWithSources = async (entry: string): Promise<RenderedHtmlPage> => {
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
    if (markup.includes('{{')) {
        throw new Error(`Rendered HTML markup contains a Mustache delimiter: ${entry}`);
    }
    // Html: pages are Mustache fragments. Keep optional page assets local to the fragment.
    const dir = dirname(entry);
    const files = await readdir(dir);
    const [style, script] = await Promise.all([
        files.includes('index.css') ? bundleGadgetStyle(join(dir, 'index.css')) : undefined,
        files.includes('client.ts')
            ? bundleScript(join(dir, 'client.ts'), { isPackage: false })
            : undefined,
    ]);
    const css = style ? Buffer.from(style.code).toString('utf8') : '';
    const js = script?.code ?? '';
    if (/<\/style|\{\{/i.test(css) || /<\/script|\{\{/i.test(js)) {
        throw new Error(`Inline asset contains a closing tag or Mustache delimiter: ${entry}`);
    }
    const html = [
        css && `<style>${css}</style>`,
        markup,
        js && `<script>(() => {\n${js}\n})();</script>`,
    ]
        .filter(Boolean)
        .join('\n');
    const extraSources = [...(style?.importedFiles ?? []), ...(script?.moduleIds ?? [])];
    return { html, extraSources };
};

export const renderHtmlPage = async (entry: string): Promise<string> =>
    (await renderHtmlPageWithSources(entry)).html;
