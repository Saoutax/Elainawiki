import { Converter, CustomConverter } from 'opencc-js';
import type { GadgetMessage } from '../config/schemas';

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
// The Gadget template turns its doc argument into a link target.
const protectedSyntax =
    /<!--[\s\S]*?-->|<(nowiki|code|syntaxhighlight|pre)\b[^>]*>[\s\S]*?<\/\1\s*>|<[^<>]+>|-\{[\s\S]*?\}-|\[\[[^\]|]*|\{\{[^{}|]*|\|\s*doc\s*=[^|{}]*|\|[^|{}[\]\n=]+=|(?:https?:)?\/\/[^\s\]]+|&(?:#?\w+);/giu;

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
