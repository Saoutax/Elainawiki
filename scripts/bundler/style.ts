import { readFile } from 'node:fs/promises';
import { bundleAsync } from 'lightningcss';

export interface StyleBundleOutput {
    code: Uint8Array;
    importedFiles: Array<string>;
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
