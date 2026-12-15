import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { consola } from 'consola';
import { load } from 'js-yaml';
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
    enabledGadgets: ResolvedGadget[];
    totalCount: number;
}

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

const inferGadgetSourceFiles = (
    name: string,
    dirPath: string,
    entryOrder: 'style-first' | 'script-first',
): ResolvedGadget['resolvedFiles'] => {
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

    return entryOrder === 'script-first' ? [...scripts, ...styles] : [...styles, ...scripts];
};

const loadAllGadgets = async (): Promise<ResolvedGadget[]> => {
    const entries = await readdir(PATHS.gadgets, { withFileTypes: true });
    const dirs = entries.filter(entry => entry.isDirectory());

    return Promise.all(
        dirs.map(async dir => {
            const { name } = dir;
            const dirPath = join(PATHS.gadgets, name);

            try {
                const raw = parse(await readFile(join(dirPath, 'definition.toml'), 'utf8'));
                const {
                    enable,
                    files,
                    entryOrder = 'style-first',
                    ...config
                } = GadgetDefinitionSchema.parse(raw);

                const resolvedFiles = !enable
                    ? []
                    : files
                      ? resolveGadgetSourceFiles(name, dirPath, files)
                      : inferGadgetSourceFiles(name, dirPath, entryOrder);
                return {
                    name,
                    dirPath,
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
    const listPath = join(PATHS.gadgets, 'Gadgets-definition-list.yaml');
    try {
        return GadgetListSchema.parse(load(await readFile(listPath, 'utf8')));
    } catch (error) {
        const detail =
            error instanceof ZodError
                ? formatZodError(error)
                : error instanceof Error
                  ? error.message
                  : String(error);
        throw new Error(`[Gadgets-definition-list.yaml] Invalid list: ${detail}`, { cause: error });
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
                    `[Gadgets-definition-list.yaml] Duplicate gadget "${name}" in section "${section.section}"`,
                );
            }
            listedNames.add(name);
            if (!byName.has(name)) {
                throw new Error(
                    `[Gadgets-definition-list.yaml] Gadget "${name}" does not exist in src/gadgets/`,
                );
            }
        }
    }

    for (const def of definitions) {
        if (!listedNames.has(def.name)) {
            if (def.enable) {
                throw new Error(
                    `[Gadgets-definition-list.yaml] Enabled gadget "${def.name}" is not listed`,
                );
            }
            consola.warn(`Gadget "${def.name}" is not listed in Gadgets-definition-list.yaml`);
        }
    }

    return {
        definitionText: renderGadgetsDefinition(list, byName),
        enabledGadgets: definitions.filter(def => def.enable && listedNames.has(def.name)),
        totalCount: definitions.length,
    };
};
