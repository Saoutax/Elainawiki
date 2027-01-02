import { type Plugin, rolldown } from 'rolldown';
import { vuePlugin } from './vue';

const PACKAGE_EXTERNALS: readonly string[] = ['vue', '@wikimedia/codex'];
const PACKAGE_EXTERNAL_SET = new Set(PACKAGE_EXTERNALS);

export interface ScriptBundleOutput {
    code: string;
    moduleIds: string[];
}

export interface BundleScriptOptions {
    /**
     * Whether the target runs inside a MediaWiki ResourceLoader `package` module
     * (which provides `require` / `module.exports`). Defaults to `true` for
     * compatibility with package gadgets and component tests.
     */
    isPackage?: boolean | undefined;
    /**
     * Declared ResourceLoader dependencies from `definition.toml`. When set on a
     * package script, any external import (`vue`, `@wikimedia/codex`) must be listed.
     */
    dependencies?: readonly string[] | undefined;
}

const disallowPackageExternals = (entryFile: string): Plugin => ({
    name: 'disallow-package-externals',
    resolveId(source) {
        if (PACKAGE_EXTERNAL_SET.has(source)) {
            throw new Error(
                `Non-package script ${entryFile} imports "${source}", which requires package = true and dependencies in definition.toml`,
            );
        }
        return null;
    },
});

/**
 * Bundle and minify a JS/TS entry file for MediaWiki ResourceLoader or inline HTML scripts.
 */
export const bundleScript = async (
    entryFile: string,
    options: BundleScriptOptions = {},
): Promise<ScriptBundleOutput> => {
    const isPackage = options.isPackage ?? true;
    const bundle = await rolldown({
        input: entryFile,
        platform: 'browser',
        plugins: isPackage ? [vuePlugin] : [disallowPackageExternals(entryFile), vuePlugin],
        external: isPackage ? [...PACKAGE_EXTERNALS] : [],
        onLog(level, log, defaultHandler) {
            if (!isPackage && log.code === 'MISSING_NAME_OPTION_FOR_IIFE_EXPORT') {
                return;
            }
            defaultHandler(level, log);
        },
        transform: {
            target: 'es2017',
        },
    });

    try {
        const { output } = await bundle.generate({
            format: isPackage ? 'cjs' : 'iife',
            minify: true,
            codeSplitting: false,
        });
        const chunk = output[0];
        if (!chunk) {
            throw new Error(`Rolldown produced no output for ${entryFile}`);
        }
        if (!isPackage && chunk.exports.length > 0) {
            throw new Error(
                `Non-package script ${entryFile} must not export symbols (${chunk.exports.join(', ')})`,
            );
        }
        if (isPackage && options.dependencies) {
            const declared = new Set(options.dependencies);
            for (const imported of chunk.imports) {
                if (PACKAGE_EXTERNAL_SET.has(imported) && !declared.has(imported)) {
                    throw new Error(
                        `Package script ${entryFile} imports "${imported}" without declaring it in definition.toml dependencies`,
                    );
                }
            }
        }
        return {
            code: chunk.code,
            moduleIds: chunk.moduleIds,
        };
    } finally {
        await bundle.close();
    }
};
