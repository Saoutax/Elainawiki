import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const files = new Map([
    ['/', 'dev/popups.html'],
    ['/vue.js', 'node_modules/vue/dist/vue.runtime.global.prod.js'],
    ['/codex.js', 'node_modules/@wikimedia/codex/dist/codex.umd.cjs'],
    ['/codex.css', 'node_modules/@wikimedia/codex/dist/codex.style.css'],
    ['/popups.js', 'dist/gadgets/Popups/Gadget-Popups.js'],
    ['/popups.css', 'dist/gadgets/Popups/Gadget-Popups.css'],
]);
const server = createServer(async (req, res) => {
    const { pathname } = new URL(req.url ?? '/', 'http://127.0.0.1');
    const relPath = files.get(pathname);
    if (!relPath) {
        res.writeHead(404).end();
        return;
    }
    try {
        const body = await readFile(resolve(root, relPath));
        res.writeHead(200, {
            'Content-Type': `${relPath.endsWith('css') ? 'text/css' : relPath.endsWith('html') ? 'text/html' : 'text/javascript'}; charset=utf-8`,
            'Cache-Control': 'no-store',
        }).end(body);
    } catch {
        res.writeHead(500).end('Run pnpm build first');
    }
});
server.on('error', err => {
    console.error(err);
    process.exitCode = 1;
});
server.listen(4186, '127.0.0.1', () => console.info('http://127.0.0.1:4186/'));
