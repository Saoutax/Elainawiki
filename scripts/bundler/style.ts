import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { bundleAsync, transform } from 'lightningcss';

export interface StyleBundleOutput {
    code: Uint8Array;
    importedFiles: string[];
}

interface CssImportRule {
    start: number;
    end: number;
    raw: string;
    remote: boolean;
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

const stripCssComments = (text: string): string => text.replaceAll(/\/\*[\s\S]*?\*\//gu, '').trim();

const findTopLevelImports = (source: string): CssImportRule[] => {
    const imports: CssImportRule[] = [];
    const len = source.length;
    let i = 0;
    let braceDepth = 0;

    const skipString = (quote: string): void => {
        i++;
        while (i < len) {
            if (source[i] === '\\') {
                i += 2;
                continue;
            }
            if (source[i] === quote) {
                i++;
                return;
            }
            i++;
        }
    };

    const skipComment = (): void => {
        const end = source.indexOf('*/', i + 2);
        i = end === -1 ? len : end + 2;
    };

    while (i < len) {
        const ch = source[i];
        if (ch === '/' && source[i + 1] === '*') {
            skipComment();
            continue;
        }
        if (ch === '"' || ch === "'") {
            skipString(ch);
            continue;
        }
        if (ch === '{') {
            braceDepth++;
            i++;
            continue;
        }
        if (ch === '}') {
            braceDepth = Math.max(0, braceDepth - 1);
            i++;
            continue;
        }
        if (
            braceDepth === 0 &&
            ch === '@' &&
            source.slice(i, i + 7).toLowerCase() === '@import' &&
            /[\s'"(]/u.test(source[i + 7] ?? '')
        ) {
            const start = i;
            i += 7;
            let parenDepth = 0;
            while (i < len) {
                const inner = source[i];
                if (inner === '/' && source[i + 1] === '*') {
                    skipComment();
                    continue;
                }
                if (inner === '"' || inner === "'") {
                    skipString(inner);
                    continue;
                }
                if (inner === '(') {
                    parenDepth++;
                    i++;
                    continue;
                }
                if (inner === ')') {
                    parenDepth = Math.max(0, parenDepth - 1);
                    i++;
                    continue;
                }
                if (parenDepth === 0 && inner === ';') {
                    i++;
                    break;
                }
                i++;
            }
            const raw = source.slice(start, i);
            const params = stripCssComments(raw.slice(7).replace(/;$/u, ''));
            imports.push({
                start,
                end: i,
                raw,
                remote: REMOTE_IMPORT_PATTERN.test(params),
            });
            continue;
        }
        i++;
    }

    return imports;
};

/**
 * Bundle CSS `@import`s and minify a stylesheet entry using LightningCSS.
 */
export const bundleStyle = async (entryFile: string): Promise<StyleBundleOutput> => {
    const resolvedEntry = resolve(entryFile);
    const source = await readFile(resolvedEntry, 'utf8');
    const imports = findTopLevelImports(source);
    const remoteImports = imports.filter(rule => rule.remote);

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
        const remoteCss = remoteImports.map(rule => rule.raw).join('\n');
        remotePrefix = transform({
            filename: resolvedEntry,
            code: Buffer.from(remoteCss),
            minify: true,
            sourceMap: false,
            targets: CSS_TARGETS,
        }).code;
        let cursor = 0;
        let stripped = '';
        for (const rule of remoteImports) {
            stripped += source.slice(cursor, rule.start);
            cursor = rule.end;
        }
        stripped += source.slice(cursor);
        entrySourceOverride = stripped;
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
