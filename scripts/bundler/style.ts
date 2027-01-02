import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/postcss';
import { bundleAsync, transform } from 'lightningcss';
import postcss, { type AtRule, parse } from 'postcss';

export interface StyleBundleOutput {
    code: Uint8Array;
    importedFiles: string[];
}

const cssVersion = (major: number, minor = 0, patch = 0): number =>
    (major << 16) | (minor << 8) | patch;

/**
 * Browser floor aligned with Citizen/MediaWiki modern browsers so CSS Nesting
 * is lowered cleanly for older Safari/WebViews.
 */
export const CSS_TARGETS = {
    chrome: cssVersion(109),
    edge: cssVersion(109),
    firefox: cssVersion(115),
    safari: cssVersion(16, 4),
} as const;

const REMOTE_IMPORT_PATTERN = /^(?:url\(\s*)?['"]?(?:https?:)?\/\//iu;
const TAILWIND_IMPORT_PATTERN = /^(?:url\(\s*)?['"]?tailwindcss(?:\/[^'")\s]*)?['"]?\)?/iu;

const isImportRule = (node: { type: string; name?: string }): node is AtRule =>
    node.type === 'atrule' && node.name === 'import';

const isRemoteImport = (rule: AtRule): boolean => REMOTE_IMPORT_PATTERN.test(rule.params.trim());

/**
 * Bundle CSS `@import`s and minify a stylesheet entry using LightningCSS.
 */
export const bundleStyle = async (entryFile: string): Promise<StyleBundleOutput> => {
    const resolvedEntry = resolve(entryFile);
    const source = await readFile(resolvedEntry, 'utf8');
    const root = parse(source);
    const imports = root.nodes.filter(isImportRule);
    const remoteImports = imports.filter(isRemoteImport);

    // Remote CSS imports must remain browser-side rather than be resolved as local files.
    if (imports.length > 0 && remoteImports.length === imports.length) {
        const { code } = transform({
            filename: resolvedEntry,
            code: Buffer.from(source),
            minify: true,
            sourceMap: false,
            targets: CSS_TARGETS,
        });
        return { code, importedFiles: [entryFile] };
    }

    let entrySourceOverride: string | undefined;
    let remotePrefix: Uint8Array = new Uint8Array();
    if (remoteImports.length > 0) {
        const remoteCss = remoteImports.map(rule => `${rule.toString()};`).join('\n');
        remotePrefix = transform({
            filename: resolvedEntry,
            code: Buffer.from(remoteCss),
            minify: true,
            sourceMap: false,
            targets: CSS_TARGETS,
        }).code;
        for (const rule of remoteImports) {
            rule.remove();
        }
        entrySourceOverride = root.toString();
    }

    const importedFiles: Set<string> = new Set();
    const { code } = await bundleAsync({
        filename: resolvedEntry,
        minify: true,
        sourceMap: false,
        targets: CSS_TARGETS,
        resolver: {
            read: async file => {
                importedFiles.add(file);
                if (entrySourceOverride !== undefined && resolve(file) === resolvedEntry) {
                    return entrySourceOverride;
                }
                return readFile(file, 'utf8');
            },
        },
    });

    return {
        code: remotePrefix.length > 0 ? Buffer.concat([remotePrefix, code]) : code,
        importedFiles: [...importedFiles],
    };
};

export const bundleGadgetStyle = async (entryFile: string): Promise<StyleBundleOutput> => {
    const source = await readFile(entryFile, 'utf8');
    const hasTailwindImport = parse(source).nodes.some(
        node => isImportRule(node) && TAILWIND_IMPORT_PATTERN.test(node.params.trim()),
    );
    if (!hasTailwindImport) {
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
