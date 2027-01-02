import { Converter, CustomConverter } from 'opencc-js';
import { type GadgetDefinition, type GadgetMessage, GadgetMessageSchema } from '../config/schemas';

const variants = GadgetMessageSchema.keyof().options;

// Project terminology is applied to converted text, before page overrides.
const taiwan = Converter({ from: 'cn', to: 'twp' });
const hongKong = Converter({ from: 'cn', to: 'hk' });
const twTerms = CustomConverter([
    ['名稱空間', '命名空間'],
    ['記憶體', '內存'],
]);
const hkTerms = CustomConverter([['户', '戶']]);

// Leave markup, link destinations, template names and named argument keys intact.
// Unlabelled links keep their original target. Convert only visible text between tokens.
const protectedSyntax =
    /<!--[\s\S]*?-->|<(nowiki|code|syntaxhighlight|pre)\b[^>]*>[\s\S]*?<\/\1\s*>|<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s+[^<>]*)?\/?>|-\{[\s\S]*?\}-|\[\[[^\]|]*|\]\]|\{\{[^{}|]*|\}\}|\|[^|{}[\]\n=]+=|(?:https?:)?\/\/[^\s\]]+|&(?:#?\w+);/giu;

const convertText = (text: string, convert: (value: string) => string): string => {
    let start = 0;
    let result = '';
    const contextStack: Array<'template' | 'link'> = [];

    for (const match of text.matchAll(protectedSyntax)) {
        const token = match[0];
        result += convert(text.slice(start, match.index));

        if (token.startsWith('{{')) {
            contextStack.push('template');
            result += token;
        } else if (token === '}}') {
            if (contextStack.at(-1) === 'template') {
                contextStack.pop();
            }
            result += token;
        } else if (token.startsWith('[[')) {
            contextStack.push('link');
            result += token;
        } else if (token === ']]') {
            if (contextStack.at(-1) === 'link') {
                contextStack.pop();
            }
            result += token;
        } else if (token.startsWith('|') && token.endsWith('=')) {
            // Only protect `|key=` as a template parameter key when directly inside a template,
            // not inside piped wikilink labels like `[[Help:Gadgets|?withgadget=1 启用]]`.
            result += contextStack.at(-1) === 'template' ? token : convert(token);
        } else {
            result += token;
        }

        start = match.index + token.length;
    }
    return result + convert(text.slice(start));
};

const assertSafeTemplateValue = (field: string, value: string): void => {
    let templateDepth = 0;
    let linkDepth = 0;
    let i = 0;

    while (i < value.length) {
        if (value.startsWith('<nowiki>', i)) {
            const close = value.indexOf('</nowiki>', i + 8);
            if (close === -1) {
                throw new Error(
                    `Gadget description field "${field}" contains an unclosed "<nowiki>" tag`,
                );
            }
            i = close + 9;
            continue;
        }
        if (value.startsWith('-{', i)) {
            const close = value.indexOf('}-', i + 2);
            if (close === -1) {
                throw new Error(
                    `Gadget description field "${field}" contains an unclosed "-{" conversion marker`,
                );
            }
            i = close + 2;
            continue;
        }
        if (value.startsWith('{{', i)) {
            templateDepth += 1;
            i += 2;
            continue;
        }
        if (value.startsWith('}}', i)) {
            if (templateDepth === 0) {
                throw new Error(
                    `Gadget description field "${field}" contains unescaped "}}" that would break {{Gadget|...}}`,
                );
            }
            templateDepth -= 1;
            i += 2;
            continue;
        }
        if (value.startsWith('[[', i)) {
            linkDepth += 1;
            i += 2;
            continue;
        }
        if (value.startsWith(']]', i)) {
            if (linkDepth > 0) {
                linkDepth -= 1;
            }
            i += 2;
            continue;
        }
        if (value[i] === '|' && templateDepth === 0 && linkDepth === 0) {
            throw new Error(
                `Gadget description field "${field}" contains unescaped "|" that would break {{Gadget|...}}`,
            );
        }
        i += 1;
    }

    if (templateDepth > 0 || linkDepth > 0) {
        throw new Error(
            `Gadget description field "${field}" has unclosed wiki brackets that would break {{Gadget|...}}`,
        );
    }
};

export const renderMessage = (message: GadgetMessage): Record<keyof GadgetMessage, string> => {
    const source = message['zh-cn'];
    const tw = message['zh-tw'] ?? convertText(source, text => twTerms(taiwan(text)));
    return {
        main: message.main ?? source,
        'zh-cn': source,
        'zh-hans': message['zh-hans'] ?? source,
        'zh-tw': tw,
        'zh-hant': message['zh-hant'] ?? tw,
        'zh-hk': message['zh-hk'] ?? convertText(source, text => hkTerms(hongKong(text))),
    };
};

export const renderDescription = (
    description: NonNullable<GadgetDefinition['description']>,
    enabledByDefault: boolean,
): Record<keyof GadgetMessage, string> => {
    if (description.doc) {
        assertSafeTemplateValue('doc', description.doc);
    }
    const translate = (key: 'name' | 'desc' | 'warn' | 'remind') =>
        renderMessage({
            'zh-cn': description[key] ?? '',
            main: description.main?.[key],
            'zh-hans': description['zh-hans']?.[key],
            'zh-tw': description['zh-tw']?.[key],
            'zh-hant': description['zh-hant']?.[key],
            'zh-hk': description['zh-hk']?.[key],
        });
    const names = translate('name');
    const shared = [
        enabledByDefault && '|default=1',
        description.external && '|external=1',
        description.doc && `|doc=${description.doc}`,
    ]
        .filter(Boolean)
        .join('');
    const fields = (['desc', 'warn', 'remind'] as const).map(key => ({
        key,
        labels: translate(key),
    }));
    for (const variant of variants) {
        assertSafeTemplateValue(`name (${variant})`, names[variant]);
        const extra = fields
            .map(({ key, labels }) => {
                if (!labels[variant]) {
                    return '';
                }
                assertSafeTemplateValue(`${key} (${variant})`, labels[variant]);
                return `|${key}=${labels[variant]}`;
            })
            .join('');
        names[variant] = `{{Gadget|name=${names[variant]}${shared}${extra}}}`;
    }
    return names;
};
