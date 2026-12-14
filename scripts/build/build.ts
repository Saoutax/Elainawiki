import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { transformFile } from '@swc/core';
import { transform } from 'lightningcss';
import { DEFINITION_FILE } from '../artifacts';
import { generateDefinition } from './definition';
import { planAssets } from './plan';

const banner = `/**
 * -------------------------------------------------------------------------
 * !!! DON'T MODIFY THIS PAGE MANUALLY, YOUR CHANGES WILL BE OVERWRITTEN !!!
 * !!!       Repository URL: https://github.com/Saoutax/Elainawiki       !!!
 * -------------------------------------------------------------------------
 */`;

const compile = async (file: string) => {
    if (file.endsWith('.css')) {
        const { code } = transform({ filename: file, code: await readFile(file), minify: true });
        return Buffer.from(code).toString('utf8');
    }
    return (await transformFile(file)).code;
};

export const build = async (src = 'src', dist = 'dist') => {
    const srcDir = resolve(src);
    const distDir = resolve(dist);
    const assets = await planAssets(srcDir);
    const definition = await generateDefinition(join(srcDir, 'gadgets'), assets);
    const outputs = await Promise.all(
        assets.map(async ({ input, output }) => {
            const code = await compile(input);
            return [output, `${banner}\n\n/* <nowiki> */\n\n${code}\n\n/* </nowiki> */`] as const;
        }),
    );
    await mkdir(dirname(distDir), { recursive: true });
    const staging = await mkdtemp(join(dirname(distDir), '.elaina-build-'));
    try {
        // Wait for all compilers before replacing the last successful output.
        for (const [file, content] of [
            [`gadgets/${DEFINITION_FILE}`, definition] as const,
            ...outputs,
        ]) {
            const target = join(staging, file);
            await mkdir(dirname(target), { recursive: true });
            await writeFile(target, content);
        }
        await rm(distDir, { recursive: true, force: true });
        await rename(staging, distDir);
    } finally {
        await rm(staging, { recursive: true, force: true });
    }
};
