import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { consola } from 'consola';
import { parse } from 'smol-toml';
import { ZodError } from 'zod';
import { PATHS } from '../config/constants';
import {
    formatZodError,
    GadgetDefinitionSchema,
    type GadgetList,
    GadgetListSchema,
    type GadgetSetting,
} from '../config/schemas';
import { renderGadgetsDefinition } from './formatter';

export interface ResolvedGadget extends GadgetSetting {
    resolvedFiles: Array<{
        srcFile: string;
        outName: string;
    }>;
}

export interface GadgetBuildPlan {
    definitionText: string;
    sections: GadgetList;
    enabledGadgets: ResolvedGadget[];
    totalCount: number;
}

const GADGET_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]*$/u;
const SUPPORTED_FILE_EXT_PATTERN = /\.(?:js|ts|css|json)$/u;

/**
 * Resolve every file declared in `definition.toml` to a unique existing source file.
 */
const resolveGadgetSourceFiles = (
    name: string,
    dirPath: string,
    files: string[],
): Array<{ srcFile: string; outName: string }> => {
    const resolved: Array<{ srcFile: string; outName: string }> = [];

    for (const file of files) {
        const cleanName = file.replace(/^Gadget-/, '');
        if (!SUPPORTED_FILE_EXT_PATTERN.test(cleanName)) {
            throw new Error(
                `[Gadget:${name}] Unsupported file extension for "${file}" (expected .js, .ts, .css, or .json)`,
            );
        }
        const outName = `Gadget-${cleanName.replace(/\.ts$/, '.js')}`;

        const candidates = cleanName.endsWith('.js')
            ? [`Gadget-${cleanName}`, `Gadget-${cleanName.replace(/\.js$/, '.ts')}`]
            : [`Gadget-${cleanName}`];

        const existing = candidates.filter(candidate => existsSync(join(dirPath, candidate)));
        if (existing.length === 0) {
            throw new Error(
                `[Gadget:${name}] Missing source file for "${file}" (expected ${candidates.join(' or ')})`,
            );
        }
        if (existing.length > 1) {
            throw new Error(
                `[Gadget:${name}] Conflicting source files for "${file}": ${existing.join(', ')}`,
            );
        }

        resolved.push({
            srcFile: join(dirPath, existing[0]!),
            outName,
        });
    }

    return resolved;
};

const inferGadgetSourceFiles = (name: string, dirPath: string): ResolvedGadget['resolvedFiles'] => {
    const scriptFiles = ['index.ts', 'index.js'].filter(file => existsSync(join(dirPath, file)));
    if (scriptFiles.length > 1) {
        throw new Error('Use either index.ts or index.js, not both');
    }

    const scriptFile = scriptFiles[0];
    const scripts = scriptFile
        ? [{ srcFile: join(dirPath, scriptFile), outName: `Gadget-${name}.js` }]
        : [];
    const styles = existsSync(join(dirPath, 'index.css'))
        ? [{ srcFile: join(dirPath, 'index.css'), outName: `Gadget-${name}.css` }]
        : [];
    if (scripts.length === 0 && styles.length === 0) {
        throw new Error('Expected index.ts, index.js, or index.css when files is not set');
    }

    return [...scripts, ...styles];
};

const loadAllGadgets = async (): Promise<ResolvedGadget[]> => {
    const entries = await readdir(PATHS.gadgets, { withFileTypes: true });
    const dirs = entries.filter(entry => entry.isDirectory());

    return Promise.all(
        dirs.map(async dir => {
            const { name } = dir;
            if (!GADGET_ID_PATTERN.test(name) || name.startsWith('section-')) {
                throw new Error(
                    `[Gadget:${name}] Invalid gadget ID: must match ${GADGET_ID_PATTERN.source} and not start with "section-"`,
                );
            }
            const dirPath = join(PATHS.gadgets, name);

            try {
                const raw = parse(await readFile(join(dirPath, 'definition.toml'), 'utf8'));
                const { enable, files, description, ...config } = GadgetDefinitionSchema.parse(raw);

                const resolvedFiles = !enable
                    ? []
                    : files
                      ? resolveGadgetSourceFiles(name, dirPath, files)
                      : inferGadgetSourceFiles(name, dirPath);
                return {
                    name,
                    dirPath,
                    description,
                    config,
                    enable,
                    files: resolvedFiles.map(file => file.outName),
                    resolvedFiles,
                };
            } catch (error) {
                const detail =
                    error instanceof ZodError
                        ? formatZodError(error)
                        : error instanceof Error
                          ? error.message
                          : String(error);
                throw new Error(`[Gadget:${name}] Invalid definition: ${detail}`, { cause: error });
            }
        }),
    );
};

const loadGadgetList = async (): Promise<GadgetList> => {
    const listPath = join(PATHS.gadgets, 'Gadgets-definition-list.toml');
    try {
        const sections = GadgetListSchema.parse(parse(await readFile(listPath, 'utf8'))).sections;
        const seenSections = new Set<string>();
        for (const section of sections) {
            if (seenSections.has(section.section)) {
                throw new Error(`Duplicate section "${section.section}"`);
            }
            seenSections.add(section.section);
        }
        return sections;
    } catch (error) {
        const detail =
            error instanceof ZodError
                ? formatZodError(error)
                : error instanceof Error
                  ? error.message
                  : String(error);
        throw new Error(`[Gadgets-definition-list.toml] Invalid list: ${detail}`, { cause: error });
    }
};

/**
 * Load, validate, and cross-check all gadget definitions and section listings.
 */
export const resolveGadgetBuildPlan = async (): Promise<GadgetBuildPlan> => {
    const [definitions, list] = await Promise.all([loadAllGadgets(), loadGadgetList()]);
    const byName = new Map(definitions.map(def => [def.name, def]));
    const listedNames: Set<string> = new Set();

    for (const section of list) {
        for (const name of section.gadgets) {
            if (listedNames.has(name)) {
                throw new Error(
                    `[Gadgets-definition-list.toml] Duplicate gadget "${name}" in section "${section.section}"`,
                );
            }
            listedNames.add(name);
            if (!byName.has(name)) {
                throw new Error(
                    `[Gadgets-definition-list.toml] Gadget "${name}" does not exist in src/gadgets/`,
                );
            }
        }
    }

    for (const def of definitions) {
        if (!listedNames.has(def.name)) {
            if (def.enable) {
                throw new Error(
                    `[Gadgets-definition-list.toml] Enabled gadget "${def.name}" is not listed`,
                );
            }
            consola.warn(`Gadget "${def.name}" is not listed in Gadgets-definition-list.toml`);
        }
    }

    return {
        sections: list,
        definitionText: renderGadgetsDefinition(list, byName),
        enabledGadgets: definitions.filter(def => def.enable && listedNames.has(def.name)),
        totalCount: definitions.length,
    };
};
