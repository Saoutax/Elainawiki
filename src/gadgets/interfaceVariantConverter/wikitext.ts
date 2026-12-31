const REGEXP = {
    lcMarker: /-{([\s\S]*?)}-/g,
    lcMarkerEsc: /-\\{([\s\S]*?)}\\-/g,
    nowiki: /<nowiki>([\s\S]*?)<\/nowiki>/g,
    link: /\[\[([\s\S]*?)(?:#([\s\S]*?))?(\|[\s\S]*?)?\]\]/g,
    extLink: /(?<!\[)\[(?!\[)([^[\]\s]+)( [^\]]*)?\](?!\])/g,
    template: /\{\{((?:(?!\{\{|\}\})[\s\S])*)\}\}/g,
    htmlEntity: /&([a-zA-Z0-9#]+);/g,
    noOCC: /<!--noOCC-->([\s\S]*?)<!--\/noOCC-->/gi,
};

// Hide inner templates while transforming the outer template's own delimiters.
// Placeholders are expanded before the text is sent to the conversion API.
const mapTemplates = (
    original: string,
    transform: (params: string, marker: string) => string,
): string => {
    let marker = '\uE000';
    while (original.includes(marker)) {
        marker += '\uE000';
    }
    const templates: string[] = [];
    let text = original;
    if (text.includes('{{{')) {
        throw new Error('Template parameter syntax is not supported');
    }
    while (true) {
        const next = text.replace(REGEXP.template, (_, params: string) => {
            const id = templates.push(transform(params, marker)) - 1;
            return `${marker}${id}${marker}`;
        });
        if (next === text) {
            break;
        }
        text = next;
    }
    for (let i = templates.length - 1; i >= 0; i--) {
        text = text.replace(`${marker}${i}${marker}`, () => templates[i]!);
    }
    return text;
};

const escapeWikitext = (original: string): { replaced: string; mappings: string[] } => {
    const nowikis: string[] = [];
    const mappings: string[] = [];
    const push = (val: string): number => mappings.push(val) - 1;

    let t = original;

    // Preserve LC markers (including those within nowiki)
    t = t.replace(REGEXP.lcMarker, (_, c: string) => `-\\{${c}}\\-`);

    // Strip nowiki temporarily
    t = t.replace(REGEXP.nowiki, (_, c: string) => `<nowiki>${nowikis.push(c) - 1}</nowiki>`);

    // Replace link targets / anchors with IDs
    t = t.replace(
        REGEXP.link,
        (match, target: string, anchor: string | undefined, text: string | undefined) =>
            anchor || text
                ? `[[${text ? push(target) : target}${anchor ? `#${push(anchor)}` : ''}${text ?? ''}]]`
                : match,
    );

    // Replace external link targets with IDs
    t = t.replace(
        REGEXP.extLink,
        (_, target: string, text: string | undefined) => `[${push(target)}${text ?? ''}]`,
    );

    // Replace template names and named-parameter keys with IDs
    t = mapTemplates(t, (params, marker) => {
        const [name = '', ...parts] = params.split('|');
        if (name.includes(marker)) {
            throw new Error('Dynamic template name is not supported');
        }
        push(name);
        const restored = parts.reduce(
            (acc, param) => {
                const eqIdx = param.indexOf('=');
                if (eqIdx !== -1 && param.slice(0, eqIdx).includes(marker)) {
                    throw new Error('Dynamic template parameter key is not supported');
                }
                return eqIdx === -1
                    ? `${acc}|${param}`
                    : `${acc}|${push(param.slice(0, eqIdx))}=${param.slice(eqIdx + 1)}`;
            },
            `{{${mappings.length - 1}`,
        );
        return `${restored}}}`;
    });

    // Replace LC markers with IDs
    t = t.replace(REGEXP.lcMarkerEsc, (_, c: string | undefined) => `-\\{${push(c ?? '')}}\\-`);

    // Replace HTML entities with IDs
    t = t.replace(REGEXP.htmlEntity, (_, e: string) => `&${push(e)};`);

    // Restore nowiki
    t = t.replace(
        REGEXP.nowiki,
        (_, i: string) => `<nowiki><nowiki>${nowikis[Number(i)] ?? ''}</nowiki></nowiki>`,
    );

    return { replaced: t, mappings };
};

const restoreWikitext = (original: string, mappings: string[]): string => {
    const nowikis: string[] = [];
    let t = original;

    // Strip nowiki temporarily
    t = t.replace(REGEXP.nowiki, (_, c: string) => `<nowiki>${nowikis.push(c) - 1}</nowiki>`);

    // Restore HTML entities
    t = t.replace(REGEXP.htmlEntity, (_, i: string) => `&${mappings[Number(i)] ?? i};`);

    // Restore template names and named-parameter keys
    t = mapTemplates(t, params => {
        const [nameIdx = '', ...parts] = params.split('|');
        const restored = parts.reduce(
            (acc, param) => {
                const eqIdx = param.indexOf('=');
                return eqIdx === -1
                    ? `${acc}|${param}`
                    : `${acc}|${mappings[Number(param.slice(0, eqIdx))] ?? ''}=${param.slice(eqIdx + 1)}`;
            },
            `{{${mappings[Number(nameIdx)] ?? ''}`,
        );
        return `${restored}}}`;
    });

    // Restore external link targets
    t = t.replace(
        REGEXP.extLink,
        (_, target: string, text: string | undefined) =>
            `[${mappings[Number(target)] ?? target}${text ?? ''}]`,
    );

    // Restore link targets
    t = t.replace(
        REGEXP.link,
        (match, target: string, anchor: string | undefined, text: string | undefined) =>
            anchor || text
                ? `[[${text ? (mappings[Number(target)] ?? target) : target}${anchor && mappings[Number(anchor)] ? `#${mappings[Number(anchor)]}` : ''}${text ?? ''}]]`
                : match,
    );

    // Restore nowiki
    t = t.replace(REGEXP.nowiki, (_, i: string) => `<nowiki>${nowikis[Number(i)] ?? ''}</nowiki>`);

    // Restore LC markers
    t = t.replace(REGEXP.lcMarkerEsc, (_, i: string) => `-{${mappings[Number(i)] ?? i}}-`);

    return t;
};

const extractParsedStar = (result: unknown, key: 'wikitext' | 'text'): string => {
    if (typeof result !== 'object' || result === null || !('parse' in result)) {
        return '';
    }
    const { parse } = result;
    if (typeof parse !== 'object' || parse === null || !(key in parse)) {
        return '';
    }
    const field = Reflect.get(parse, key);
    if (typeof field !== 'object' || field === null || !('*' in field)) {
        return '';
    }
    const star = Reflect.get(field, '*');
    return typeof star === 'string' ? star : '';
};

export { REGEXP, escapeWikitext, restoreWikitext, extractParsedStar };
