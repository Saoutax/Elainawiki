import { join } from 'node:path';
import FastGlob from 'fast-glob';
import { assertUniqueOutputs, DEFINITION_FILE } from '../artifacts';

export interface SourceAsset {
    input: string;
    output: string;
}

export const planAssets = async (srcDir: string): Promise<Array<SourceAsset>> => {
    const files = (
        await FastGlob(['gadgets/*/Gadget-*.{js,ts,css}', 'global/*.{js,ts,css}'], {
            cwd: srcDir,
            followSymbolicLinks: false,
        })
    ).sort();
    const assets = files.map(file => ({
        input: join(srcDir, file),
        output: file.replace(/\.ts$/, '.js'),
    }));
    assertUniqueOutputs([...assets.map(({ output }) => output), `gadgets/${DEFINITION_FILE}`]);
    return assets;
};
