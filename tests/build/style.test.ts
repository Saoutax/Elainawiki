import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bundleStyle } from '../../scripts/bundler/style';

let root: string;

beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'elainawiki-style-'));
});

afterEach(async () => {
    await rm(root, { recursive: true, force: true });
});

describe('bundler/style', () => {
    it('preserves remote-only @import rules and lowers CSS nesting for configured targets', async () => {
        const entry = join(root, 'remote.css');
        await writeFile(
            entry,
            [
                '@import url("https://fonts.googleapis.com/css2?family=Noto+Serif+SC");',
                '.card { color: red; &:hover { color: blue; } }',
            ].join('\n'),
        );

        const { code } = await bundleStyle(entry);
        const css = Buffer.from(code).toString('utf8');
        expect(css).toContain('https://fonts.googleapis.com/css2?family=Noto+Serif+SC');
        expect(css).toContain('.card:hover');
        expect(css).not.toContain('&:hover');
    });

    it('bundles local @imports while preserving remote @imports', async () => {
        const tokens = join(root, 'tokens.css');
        const entry = join(root, 'mixed.css');
        await writeFile(tokens, ':root { --accent: #664756; }');
        await writeFile(
            entry,
            [
                '@import url("https://fonts.googleapis.com/css2?family=Cinzel");',
                '@import "./tokens.css";',
                '.box { color: var(--accent); &:focus { outline: 2px solid; } }',
            ].join('\n'),
        );

        const { code, importedFiles } = await bundleStyle(entry);
        const css = Buffer.from(code).toString('utf8');
        expect(css.startsWith('@import')).toBe(true);
        expect(css).toContain('https://fonts.googleapis.com/css2?family=Cinzel');
        expect(css).toContain('--accent:#664756');
        expect(css).toContain('.box:focus');
        expect(css).not.toContain('&:focus');
        expect(importedFiles.some(file => file.endsWith('tokens.css'))).toBe(true);
    });

    it('ignores commented-out @import rules and bundles local imports cleanly with LightningCSS', async () => {
        const partial = join(root, 'partial.css');
        const entry = join(root, 'commented.css');
        await writeFile(partial, '.demo { color: green; &:hover { color: blue; } }');
        await writeFile(
            entry,
            [
                '/* @import url("https://example.invalid/ignored.css"); */',
                '@import "./partial.css";',
            ].join('\n'),
        );

        const { code, importedFiles } = await bundleStyle(entry);
        const css = Buffer.from(code).toString('utf8');
        expect(css).not.toContain('ignored.css');
        expect(css).toContain('.demo{color:green}');
        expect(css).toContain('.demo:hover{color:#00f}');
        expect(importedFiles.some(file => file.endsWith('partial.css'))).toBe(true);
    });
});
