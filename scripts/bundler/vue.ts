import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { compileScript, parse } from '@vue/compiler-sfc';
import type { Plugin } from 'rolldown';

// Keep styles in the gadget CSS entry so ResourceLoader can load them independently.
export const vuePlugin: Plugin = {
    name: 'gadget-vue',
    async load(id) {
        if (!id.endsWith('.vue')) {
            return null;
        }
        const { descriptor, errors } = parse(await readFile(id, 'utf8'), { filename: id });
        if (errors.length) {
            throw new Error(errors.map(String).join('\n'));
        }
        if (
            descriptor.styles.length ||
            descriptor.customBlocks.length ||
            descriptor.scriptSetup?.lang !== 'ts'
        ) {
            throw new Error(`${id} requires <script setup lang="ts"> and a separate CSS entry`);
        }
        return {
            code: compileScript(descriptor, {
                id: createHash('sha256').update(descriptor.source).digest('hex').slice(0, 10),
                inlineTemplate: true,
                isProd: true,
            }).content,
            moduleType: 'ts',
        };
    },
};
