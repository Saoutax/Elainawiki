import { rolldown } from 'rolldown';
import { vuePlugin } from './vue';

export interface ScriptBundleOutput {
    code: string;
    moduleIds: string[];
}

/**
 * Bundle and minify a JS/TS entry file into a self-contained CommonJS module for MediaWiki.
 */
export const bundleScript = async (entryFile: string): Promise<ScriptBundleOutput> => {
    const bundle = await rolldown({
        input: entryFile,
        platform: 'browser',
        plugins: [vuePlugin],
        external: ['vue', '@wikimedia/codex'],
        transform: {
            target: 'es2017',
        },
    });

    try {
        const { output } = await bundle.generate({
            format: 'cjs',
            minify: true,
            codeSplitting: false,
        });
        const chunk = output[0];
        if (!chunk) {
            throw new Error(`Rolldown produced no output for ${entryFile}`);
        }
        return {
            code: chunk.code,
            moduleIds: chunk.moduleIds,
        };
    } finally {
        await bundle.close();
    }
};
