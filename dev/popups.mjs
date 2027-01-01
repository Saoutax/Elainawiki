import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';

const files = new Map([
    ['/', 'dev/popups.html'],
    ['/vue.js', 'node_modules/vue/dist/vue.runtime.global.prod.js'],
    ['/codex.js', 'node_modules/@wikimedia/codex/dist/codex.umd.cjs'],
    ['/codex.css', 'node_modules/@wikimedia/codex/dist/codex.style.css'],
    ['/popups.js', 'dist/gadgets/Popups/Gadget-Popups.js'],
    ['/popups.css', 'dist/gadgets/Popups/Gadget-Popups.css'],
]);
createServer(async (req, res) => {
    const path = files.get(req.url);
    if (!path) {
        res.writeHead(404).end();
        return;
    }
    try {
        const body = await readFile(path);
        res.writeHead(200, {
            'Content-Type': `${path.endsWith('css') ? 'text/css' : path.endsWith('html') ? 'text/html' : 'text/javascript'}; charset=utf-8`,
            'Cache-Control': 'no-store',
        }).end(body);
    } catch {
        res.writeHead(500).end('Run pnpm build first');
    }
}).listen(4186, '127.0.0.1', () => console.info('http://127.0.0.1:4186/'));
