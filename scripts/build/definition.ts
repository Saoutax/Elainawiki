import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { load } from 'js-yaml';
import type { SourceAsset } from './plan';

const readYaml = async (file: string): Promise<unknown> => {
    try {
        return load(await readFile(file, 'utf8'));
    } catch (cause) {
        throw new Error(`Cannot read ${file}`, { cause });
    }
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const isToken = (value: unknown): value is string =>
    typeof value === 'string' && value.trim().length > 0 && !/[|\r\n[\]]/.test(value);

const formatOption = (name: string, value: unknown): Array<string> => {
    if (value === true) {
        return [name];
    }
    if (value === false) {
        return [];
    }
    if (isToken(value)) {
        return [`${name}=${value}`];
    }
    if (Array.isArray(value) && value.every(item => isToken(item) || Number.isInteger(item))) {
        return value.length ? [`${name}=${value.join(',')}`] : [];
    }
    throw new Error(`Invalid Gadget option: ${name}`);
};

const renderGadget = (name: string, definition: unknown, outputs: Set<string>) => {
    if (!isRecord(definition)) {
        throw new Error(`Gadget ${name}: expected a definition object`);
    }
    const { enable, files, ...options } = definition;
    if (
        typeof enable !== 'boolean' ||
        !Array.isArray(files) ||
        !files.every(
            file => typeof file === 'string' && /^Gadget-[^/\\|\r\n]+\.(?:js|css)$/.test(file),
        ) ||
        new Set(files).size !== files.length
    ) {
        throw new Error(`Gadget ${name}: invalid enable/files`);
    }
    if (!enable) {
        return null;
    }
    if (files.length === 0 || files.some(file => !outputs.has(`gadgets/${name}/${file}`))) {
        throw new Error(`Gadget ${name}: a declared file is missing from the build`);
    }
    const config = Object.entries(options).flatMap(([key, value]) => formatOption(key, value));
    return `* ${name}[${config.join('|')}]|${files.map(file => file.slice('Gadget-'.length)).join('|')}\n`;
};

export const generateDefinition = async (gadgetsDir: string, assets: Array<SourceAsset>) => {
    const entries = await readdir(gadgetsDir, { withFileTypes: true });
    const outputs = new Set(assets.map(({ output }) => output));
    const definitions = new Map(
        await Promise.all(
            entries
                .filter(entry => entry.isDirectory())
                .map(
                    async ({ name }) =>
                        [
                            name,
                            renderGadget(
                                name,
                                await readYaml(join(gadgetsDir, name, 'definition.yaml')),
                                outputs,
                            ),
                        ] as const,
                ),
        ),
    );
    const sections = await readYaml(join(gadgetsDir, 'Gadgets-definition-list.yaml'));
    if (!Array.isArray(sections)) {
        throw new Error('Gadgets-definition-list.yaml must contain sections');
    }

    const listed: Set<string> = new Set();
    let result = '{{Gadgets-definition-top}}\n\n';
    for (const group of sections) {
        if (
            !isRecord(group) ||
            !isToken(group['section']) ||
            group['section'].includes('=') ||
            !Array.isArray(group['gadgets']) ||
            !group['gadgets'].every(isToken)
        ) {
            throw new Error('Invalid gadget section');
        }
        result += `== ${group['section']} ==\n`;
        for (const name of group['gadgets']) {
            if (listed.has(name) || !definitions.has(name)) {
                throw new Error(`Duplicate or unknown gadget: ${name}`);
            }
            listed.add(name);
            result += definitions.get(name) ?? '';
        }
        result += '\n';
    }
    for (const [name, line] of definitions) {
        if (line && !listed.has(name)) {
            throw new Error(`Enabled gadget not present in Gadgets-definition-list.yaml: ${name}`);
        }
    }
    return result;
};
