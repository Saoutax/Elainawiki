import { BANNER } from '../config/constants';

const PREFIX_BUF = Buffer.from(`${BANNER}\n\n/* <nowiki> */\n\n`);
const SUFFIX_BUF = Buffer.from('\n\n/* </nowiki> */');
const CLOSING_NOWIKI_PATTERN = /<\/nowiki/iu;
const CLOSING_NOWIKI_GLOBAL = /<(\/nowiki)/giu;

const escapeNowikiInSegment = (segment: string): string =>
    segment.replaceAll(CLOSING_NOWIKI_GLOBAL, '<\\$1');

/**
 * Safely escape `</nowiki` inside JavaScript string literals, template literal
 * chunks, and comments so bundled JS never prematurely closes the outer
 * `/* <nowiki> *\/` envelope while keeping runtime string values identical.
 */
const escapeJsClosingNowiki = (source: string): string => {
    if (!CLOSING_NOWIKI_PATTERN.test(source)) {
        return source;
    }

    let out = '';
    let i = 0;
    const len = source.length;
    const templateBraceDepths: number[] = [];

    const readQuoted = (quote: string): void => {
        let segment = quote;
        i += 1;
        while (i < len) {
            const ch = source[i]!;
            segment += ch;
            i += 1;
            if (ch === '\\' && i < len) {
                segment += source[i]!;
                i += 1;
                continue;
            }
            if (ch === quote) {
                break;
            }
        }
        out += escapeNowikiInSegment(segment);
    };

    const readTemplateChunk = (): void => {
        let segment = '';
        while (i < len) {
            const ch = source[i]!;
            if (ch === '\\' && i + 1 < len) {
                segment += ch + source[i + 1]!;
                i += 2;
                continue;
            }
            if (ch === '`') {
                segment += ch;
                i += 1;
                out += escapeNowikiInSegment(segment);
                return;
            }
            if (ch === '$' && source[i + 1] === '{') {
                segment += '${';
                i += 2;
                out += escapeNowikiInSegment(segment);
                templateBraceDepths.push(1);
                return;
            }
            segment += ch;
            i += 1;
        }
        out += escapeNowikiInSegment(segment);
    };

    while (i < len) {
        const ch = source[i]!;
        const next = source[i + 1];

        if (ch === "'" || ch === '"') {
            readQuoted(ch);
            continue;
        }

        if (ch === '`') {
            out += '`';
            i += 1;
            readTemplateChunk();
            continue;
        }

        if (ch === '/' && next === '/') {
            const end = source.indexOf('\n', i + 2);
            const stop = end === -1 ? len : end + 1;
            out += escapeNowikiInSegment(source.slice(i, stop));
            i = stop;
            continue;
        }

        if (ch === '/' && next === '*') {
            const end = source.indexOf('*/', i + 2);
            const stop = end === -1 ? len : end + 2;
            out += escapeNowikiInSegment(source.slice(i, stop));
            i = stop;
            continue;
        }

        if (templateBraceDepths.length > 0) {
            if (ch === '{') {
                const current = templateBraceDepths.at(-1)!;
                templateBraceDepths[templateBraceDepths.length - 1] = current + 1;
            } else if (ch === '}') {
                const depth = templateBraceDepths.at(-1)! - 1;
                if (depth === 0) {
                    templateBraceDepths.pop();
                    out += '}';
                    i += 1;
                    readTemplateChunk();
                    continue;
                }
                templateBraceDepths[templateBraceDepths.length - 1] = depth;
            }
        }

        out += ch;
        i += 1;
    }

    return out;
};

/**
 * Wrap built JS/CSS content with repository warning banner and `<nowiki>` tags.
 */
export const wrapCode = (code: Uint8Array | string, kind: 'js' | 'css' = 'js'): Buffer => {
    const raw = typeof code === 'string' ? code : Buffer.from(code).toString('utf8');
    const body = kind === 'js' ? escapeJsClosingNowiki(raw) : raw;
    if (CLOSING_NOWIKI_PATTERN.test(body)) {
        throw new Error(
            `Built ${kind.toUpperCase()} output contains an unescaped "</nowiki" sequence that would break the /* <nowiki> */ wrapper.`,
        );
    }
    return Buffer.concat([PREFIX_BUF, Buffer.from(body, 'utf8'), SUFFIX_BUF]);
};
