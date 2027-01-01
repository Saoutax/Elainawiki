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
    /<!--[\s\S]*?-->|<(nowiki|code|syntaxhighlight|pre)\b[^>]*>[\s\S]*?<\/\1\s*>|<[^<>]+>|-\{[\s\S]*?\}-|\[\[[^\]|]*|\{\{[^{}|]*|\|[^|{}[\]\n=]+=|(?:https?:)?\/\/[^\s\]]+|&(?:#?\w+);/giu;

const convertText = (text: string, convert: (value: string) => string): string => {
    let start = 0;
    let result = '';
    for (const match of text.matchAll(protectedSyntax)) {
        result += convert(text.slice(start, match.index)) + match[0];
        start = match.index + match[0].length;
    }
    return result + convert(text.slice(start));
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
        const extra = fields
            .map(({ key, labels }) => (labels[variant] ? `|${key}=${labels[variant]}` : ''))
            .join('');
        names[variant] = `{{Gadget|name=${names[variant]}${shared}${extra}}}`;
    }
    return names;
};
