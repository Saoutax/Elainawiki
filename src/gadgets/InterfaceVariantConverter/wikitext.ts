const SENTINEL = '\uE001';

const REGEXP = {
    lcMarker: /-{([\s\S]*?)}-/g,
    nowiki: /<nowiki>[\s\S]*?<\/nowiki>|<nowiki\s*\/>/gi,
    preClose: /<\/pre\s*>/gi,
    link: /\[\[([\s\S]*?)(?:#([\s\S]*?))?(\|[\s\S]*?)?\]\]/g,
    template: /\{\{((?:(?!\{\{|\}\})[\s\S])*)\}\}/g,
    htmlEntity: /&([a-zA-Z0-9#]+);/g,
    noOCC: /<!--noOCC-->([\s\S]*?)<!--\/noOCC-->/gi,
    placeholder: /\uE001(?:\uE001|([NPL])(\d+);)/g,
};

const unescapeSentinel = (value: string): string => value.replace(/\uE001\uE001/g, SENTINEL);

// ES2017-compatible single-bracket external link matcher (avoids ES2018 lookbehind).
const replaceExtLinks = (
    input: string,
    replacer: (target: string, text: string | undefined) => string,
): string => {
    let result = '';
    let cursor = 0;
    let index = input.indexOf('[');
    while (index !== -1) {
        const prevIsBracket = index > 0 && input[index - 1] === '[';
        const nextIsBracket = input[index + 1] === '[';
        if (!prevIsBracket && !nextIsBracket) {
            const closeIndex = input.indexOf(']', index + 1);
            if (closeIndex !== -1 && input[closeIndex + 1] !== ']') {
                const inside = input.slice(index + 1, closeIndex);
                const match = /^([^[\]\s]+)( [^\]]*)?$/.exec(inside);
                if (match?.[1]) {
                    result += input.slice(cursor, index);
                    result += replacer(match[1], match[2]);
                    cursor = closeIndex + 1;
                    index = input.indexOf('[', cursor);
                    continue;
                }
            }
        }
        index = input.indexOf('[', index + 1);
    }
    return result + input.slice(cursor);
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
    const mappings: string[] = [];
    const push = (val: string): number => mappings.push(val) - 1;

    // Escape any literal sentinel characters so placeholders are collision-free.
    let t = original.replace(/\uE001/g, `${SENTINEL}${SENTINEL}`);

    // Protect <nowiki> blocks BEFORE escaping -{...}- or other wikitext constructs.
    t = t.replace(REGEXP.nowiki, match => `${SENTINEL}N${push(unescapeSentinel(match))};`);

    // Protect </pre> closing tags so <pre id="converted">...</pre> never truncates.
    t = t.replace(REGEXP.preClose, match => `${SENTINEL}P${push(unescapeSentinel(match))};`);

    // Protect LanguageConverter -{...}- rules with opaque placeholders.
    t = t.replace(
        REGEXP.lcMarker,
        (_, content: string) => `${SENTINEL}L${push(unescapeSentinel(content))};`,
    );

    // Replace link targets / anchors with IDs
    t = t.replace(
        REGEXP.link,
        (match, target: string, anchor: string | undefined, text: string | undefined) =>
            anchor !== undefined || text !== undefined
                ? `[[${text !== undefined ? push(target) : target}${anchor !== undefined ? `#${push(anchor)}` : ''}${text ?? ''}]]`
                : match,
    );

    // Replace external link targets with IDs
    t = replaceExtLinks(t, (target, text) => `[${push(target)}${text ?? ''}]`);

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

    // Replace HTML entities with IDs
    t = t.replace(REGEXP.htmlEntity, (_, e: string) => `&${push(e)};`);

    return { replaced: t, mappings };
};

const restoreWikitext = (original: string, mappings: string[]): string => {
    let t = original;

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
    t = replaceExtLinks(
        t,
        (target, text) => `[${mappings[Number(target)] ?? target}${text ?? ''}]`,
    );

    // Restore link targets and anchors
    t = t.replace(
        REGEXP.link,
        (match, target: string, anchor: string | undefined, text: string | undefined) =>
            anchor !== undefined || text !== undefined
                ? `[[${text !== undefined ? (mappings[Number(target)] ?? target) : target}${anchor !== undefined ? `#${mappings[Number(anchor)] ?? anchor}` : ''}${text ?? ''}]]`
                : match,
    );

    // Single-pass restore of <nowiki>, </pre>, -{...}-, and escaped sentinels.
    t = t.replace(REGEXP.placeholder, (match, kind: string | undefined, id: string | undefined) => {
        if (!kind) {
            return SENTINEL;
        }
        const val = mappings[Number(id)];
        if (val === undefined) {
            return match;
        }
        return kind === 'L' ? `-{${val}}-` : val;
    });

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
