import { readFile } from 'node:fs/promises';
import { createServer, type ServerResponse } from 'node:http';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { consola } from 'consola';
import { z } from 'zod';
import { bundleScript } from '../scripts/bundler/script';
import { bundleGadgetStyle } from '../scripts/bundler/style';
import { PATHS } from '../scripts/config/constants';
import { resolveGadgetBuildPlan } from '../scripts/gadgets/loader';
import { collectHtmlEntries, renderHtmlPage } from '../scripts/html/render';
import { renderIndex, renderPreview } from './preview';

const parsePreviewPort = (raw: string | undefined): number => {
    if (raw === undefined || raw.trim() === '') {
        return 4173;
    }
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65_535) {
        throw new Error(`Invalid ELAINA_PREVIEW_PORT "${raw}": expected an integer in 1..65535`);
    }
    return parsed;
};

const host = '127.0.0.1';
const port = parsePreviewPort(process.env.ELAINA_PREVIEW_PORT);
const revision = String(Date.now());
const previewConfig = z.object({ gadgets: z.array(z.string()).default([]) }).strict();
const [entries, { enabledGadgets }, site, client, previewStyle] = await Promise.all([
    collectHtmlEntries(),
    resolveGadgetBuildPlan(),
    bundleGadgetStyle(join(PATHS.gadgets, 'SiteStyles', 'index.css')),
    bundleScript(fileURLToPath(new URL('./client.ts', import.meta.url)), { isPackage: false }),
    readFile(new URL('./preview.css', import.meta.url)),
]);

interface Asset {
    type: string;
    body: string | Uint8Array;
}

// ResourceLoader isolates each Wiki script. Give preview scripts the same scope.
const isolateScript = (code: string): string => `(() => {\n${code}\n})();`;

const assets = new Map<string, Asset>([
    ['/_dev/site.css', { type: 'text/css', body: site.code }],
    ['/_dev/preview.css', { type: 'text/css', body: previewStyle }],
    ['/_dev/client.js', { type: 'text/javascript', body: isolateScript(client.code) }],
    ['/_dev/revision', { type: 'text/plain', body: revision }],
]);
const gadgetsByName = new Map(enabledGadgets.map(gadget => [gadget.name, gadget]));
const routes = new Map(
    entries.map(({ name, entry }) => [`/${encodeURIComponent(name)}`, { name, entry }]),
);
const previews = new Map<string, Promise<string>>();

const buildPreview = async (name: string, entry: string): Promise<string> => {
    const raw = await readFile(join(dirname(entry), 'preview.json'), 'utf8').catch(
        (error: unknown) => {
            if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
                return '{}';
            }
            throw error;
        },
    );
    const config = previewConfig.parse(JSON.parse(raw));
    const files = config.gadgets.flatMap(gadgetName => {
        const gadget = gadgetsByName.get(gadgetName);
        if (!gadget) {
            throw new Error(`[Html:${name}] Unknown or disabled preview gadget: ${gadgetName}`);
        }
        return gadget.resolvedFiles
            .filter(
                ({ outName }) =>
                    outName.endsWith('.css') ||
                    (gadget.config.type === 'general' && outName.endsWith('.js')),
            )
            .map(file => ({
                ...file,
                isPackage: Boolean(gadget.config.package),
                dependencies: gadget.config.dependencies,
            }));
    });
    const [markup, bundled] = await Promise.all([
        renderHtmlPage(entry),
        Promise.all(
            files.map(async ({ srcFile, outName, isPackage, dependencies }, index) => {
                const stylesheet = outName.endsWith('.css');
                const { code } = stylesheet
                    ? await bundleGadgetStyle(srcFile)
                    : await bundleScript(srcFile, { isPackage, dependencies });
                const url = `/_dev/${encodeURIComponent(name)}/${index}/${encodeURIComponent(outName)}`;
                return { stylesheet, url, code };
            }),
        ),
    ]);

    const stylesheets: string[] = [];
    const scripts: string[] = [];
    for (const { stylesheet, url, code } of bundled) {
        if (stylesheet) {
            assets.set(url, { type: 'text/css', body: code });
            stylesheets.push(url);
        } else {
            assets.set(url, { type: 'text/javascript', body: isolateScript(String(code)) });
            scripts.push(url);
        }
    }
    return renderPreview(name, revision, markup, stylesheets, scripts);
};

const send = (response: ServerResponse, status: number, { type, body }: Asset): void => {
    response
        .writeHead(status, {
            'Content-Type': `${type}; charset=utf-8`,
            'Cache-Control': 'no-store',
        })
        .end(body);
};

const index = renderIndex(
    entries.map(({ name }) => name),
    revision,
);
const serve = async (path: string, response: ServerResponse): Promise<void> => {
    if (path === '/') {
        send(response, 200, { type: 'text/html', body: index });
        return;
    }
    const asset = assets.get(path);
    if (asset) {
        send(response, 200, asset);
        return;
    }
    const page = routes.get(path);
    if (!page) {
        send(response, 404, { type: 'text/plain', body: 'Page not found' });
        return;
    }
    let preview = previews.get(path);
    if (!preview) {
        const pending = buildPreview(page.name, page.entry);
        previews.set(path, pending);
        void pending.catch(() => {
            if (previews.get(path) === pending) {
                previews.delete(path);
            }
        });
        preview = pending;
    }
    send(response, 200, { type: 'text/html', body: await preview });
};

const server = createServer((request, response) => {
    const path = new URL(request.url ?? '/', `http://${host}`).pathname;
    void serve(path, response).catch((error: unknown) => {
        consola.error(error);
        send(response, 500, {
            type: 'text/plain',
            body: error instanceof Error ? error.message : String(error),
        });
    });
});

server.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EADDRINUSE') {
        consola.error(
            `预览端口 ${host}:${port} 已占用。若预览已启动，可直接打开 http://${host}:${port}/。`,
        );
        consola.info('如需另开实例，请设置 ELAINA_PREVIEW_PORT 为其他端口后再运行 pnpm dev。');
    } else {
        consola.error(error);
    }
    process.exitCode = 1;
});

server.listen(port, host, () => {
    consola.info(`Wiki HTML preview http://${host}:${port}`);
});
