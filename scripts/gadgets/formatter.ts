import type { GadgetList, GadgetSetting } from '../config/schemas';

/**
 * Format a single gadget's config into a `MediaWiki:Gadgets-definition` line.
 */
export const formatDefinitionLine = ({ name, config, files }: GadgetSetting): string => {
    const parts = Object.entries(config).flatMap(([key, value]) => {
        if (value === true) {
            return [key];
        }
        if (Array.isArray(value) && value.length > 0) {
            return [`${key}=${value.join(',')}`];
        }
        if (typeof value === 'string') {
            return [`${key}=${value}`];
        }
        return [];
    });

    const normalizedFiles = files
        .map(file => file.replace(/^Gadget-/, '').replace(/\.ts$/, '.js'))
        .join('|');
    return `* ${name}[${parts.join('|')}]|${normalizedFiles}`;
};

/**
 * Render the full `MediaWiki:Gadgets-definition` page content.
 */
export const renderGadgetsDefinition = (
    list: GadgetList,
    byName: ReadonlyMap<string, GadgetSetting>,
): string => {
    const lines: string[] = ['{{Gadgets-definition-top}}', ''];

    for (const section of list) {
        const enabledLines: string[] = [];

        for (const name of section.gadgets) {
            const setting = byName.get(name);
            if (setting?.enable) {
                enabledLines.push(formatDefinitionLine(setting));
            }
        }

        if (enabledLines.length === 0) {
            continue;
        }

        lines.push(`== ${section.section} ==`, ...enabledLines, '');
    }

    return `${lines.join('\n')}\n`;
};
