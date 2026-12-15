import { readFile } from 'node:fs/promises';
import tailwindcss from '@tailwindcss/postcss';
import { bundleAsync } from 'lightningcss';
import postcss from 'postcss';

export interface StyleBundleOutput {
    code: Uint8Array;
    importedFiles: string[];
}

/**
 * Bundle CSS `@import`s and minify a stylesheet entry using LightningCSS.
 */
export const bundleStyle = async (entryFile: string): Promise<StyleBundleOutput> => {
    const importedFiles: Set<string> = new Set();

    const { code } = await bundleAsync({
        filename: entryFile,
        minify: true,
        sourceMap: false,
        resolver: {
            read: async file => {
                importedFiles.add(file);
                return readFile(file, 'utf8');
            },
        },
    });

    return {
        code,
        importedFiles: [...importedFiles],
    };
};

export const bundleGadgetStyle = async (entryFile: string): Promise<StyleBundleOutput> => {
    const source = await readFile(entryFile, 'utf8');
    if (!/@import\s+['"]tailwindcss(?:\/[^'"]*)?['"]/.test(source)) {
        return bundleStyle(entryFile);
    }
    const result = await postcss([tailwindcss({ optimize: { minify: true } })]).process(source, {
        from: entryFile,
    });
    return {
        code: Buffer.from(result.css),
        importedFiles: result.messages.flatMap(message => {
            const file: unknown = message.file;
            return message.type === 'dependency' && typeof file === 'string' ? [file] : [];
        }),
    };
};
