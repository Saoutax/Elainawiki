import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bundleScript } from '../../scripts/bundler/script';

let root: string;

beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'elainawiki-script-'));
});

afterEach(async () => {
    await rm(root, { recursive: true, force: true });
});

describe('bundler/script', () => {
    it('bundles non-package scripts as IIFE without require or exports', async () => {
        const entry = join(root, 'plain.ts');
        await writeFile(entry, 'const msg = "hello"; console.log(msg);');

        const { code } = await bundleScript(entry, { isPackage: false });
        expect(code).not.toContain('require(');
        expect(code).not.toContain('exports.');
        expect(code).toContain('console.log');
    });

    it('rejects vue or codex imports in non-package scripts', async () => {
        const entry = join(root, 'bad-vue.ts');
        await writeFile(entry, 'import { ref } from "vue"; console.log(ref(1));');

        await expect(bundleScript(entry, { isPackage: false })).rejects.toThrow(
            'requires package = true',
        );
    });

    it('rejects entry exports in non-package scripts', async () => {
        const entry = join(root, 'bad-export.ts');
        await writeFile(entry, 'export const answer = 42;');

        await expect(bundleScript(entry, { isPackage: false })).rejects.toThrow(
            'must not export symbols',
        );
    });

    it('verifies package script externals against declared dependencies', async () => {
        const entry = join(root, 'pkg.ts');
        await writeFile(entry, 'import { ref } from "vue"; console.log(ref(1));');

        await expect(
            bundleScript(entry, { isPackage: true, dependencies: ['mediawiki.api'] }),
        ).rejects.toThrow('without declaring it in definition.toml dependencies');

        const result = await bundleScript(entry, { isPackage: true, dependencies: ['vue'] });
        expect(result.code).toContain('require("vue")');
    });
});
