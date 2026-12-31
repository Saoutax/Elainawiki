import { readFile } from 'node:fs/promises';
import tailwindcss from '@tailwindcss/postcss';
import { bundleAsync, transform } from 'lightningcss';
import postcss, { parse } from 'postcss';

export interface StyleBundleOutput {
    code: Uint8Array;
    importedFiles: string[];
}

/**
 * Bundle CSS `@import`s and minify a stylesheet entry using LightningCSS.
 */
export const bundleStyle = async (entryFile: string): Promise<StyleBundleOutput> => {
    const source = await readFile(entryFile, 'utf8');
    // Remote CSS imports must remain browser-side rather than be resolved as local files.
    const imports = parse(source).nodes.filter(
        node => node.type === 'atrule' && node.name === 'import',
    );
    if (
        imports.length > 0 &&
        imports.every(
            node =>
                node.type === 'atrule' && /^(?:url\(\s*)?['"]?(?:https?:)?\/\//i.test(node.params),
        )
    ) {
        const { code } = transform({
            filename: entryFile,
            code: Buffer.from(source),
            minify: true,
            sourceMap: false,
        });
        return { code, importedFiles: [entryFile] };
    }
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
