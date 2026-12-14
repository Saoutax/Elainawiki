import { bundleAsync } from 'lightningcss';

/**
 * Bundle CSS `@import`s and minify a stylesheet entry using LightningCSS.
 */
export const bundleStyle = async (entryFile: string): Promise<Uint8Array> => {
    const { code } = await bundleAsync({
        filename: entryFile,
        minify: true,
        sourceMap: false,
    });
    return code;
};
