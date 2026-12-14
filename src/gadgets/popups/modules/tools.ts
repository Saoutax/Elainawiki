import { errlog, log } from './debug';

export const anyChild = <T>(obj: Record<string, T> | null | undefined): T | null => {
    if (!obj) {
        return null;
    }
    for (const key of Object.keys(obj)) {
        return obj[key] ?? null;
    }
    return null;
};

export const upcaseFirst = (str: string): string => {
    if (!str) {
        return '';
    }
    return str.charAt(0).toUpperCase() + str.substring(1);
};

export const literalizeRegex = (str: string): string => mw.util.escapeRegExp(str);

export const entify = (str: string): string =>
    str
        .split('&')
        .join('&amp;')
        .split('<')
        .join('&lt;')
        .split('>')
        .join('&gt;')
        .split('"')
        .join('&quot;');

export const parenSplit = (str: string, re: RegExp): Array<string> => {
    if (!re.global) {
        return str.split(re);
    }
    const flags = (re.ignoreCase ? 'i' : '') + (re.multiline ? 'm' : '');
    const localRe = new RegExp(re.source, flags);
    const out: Array<string> = [];
    let rest = str;
    while (rest.length > 0) {
        const match = localRe.exec(rest);
        if (!match || match[0].length === 0) {
            out.push(rest);
            return out;
        }
        out.push(rest.slice(0, match.index));
        for (let i = 1; i < match.length; ++i) {
            out.push(match[i] ?? '');
        }
        rest = rest.slice(match.index + match[0].length);
    }
    out.push('');
    return out;
};

export const simplePrintf = (str: string, subs: Array<string>): string => {
    if (!str || !subs.length) {
        return str;
    }
    const ret: Array<string> = [];
    const s = parenSplit(str, /(%s|\$[0-9]+)/);
    let i = 0;
    do {
        ret.push(s.shift() ?? '');
        if (!s.length) {
            break;
        }
        const cmd = s.shift() ?? '';
        if (cmd === '%s') {
            ret.push(i < subs.length ? (subs[i] ?? '') : cmd);
            ++i;
        } else {
            const j = parseInt(cmd.replace('$', ''), 10) - 1;
            ret.push(j > -1 && j < subs.length ? (subs[j] ?? '') : cmd);
        }
    } while (s.length > 0);
    return ret.join('');
};

export const repeatString = (s: string, mult: number): string => (mult > 0 ? s.repeat(mult) : '');

export const zeroFill = (s: number | string, min = 2): string => String(s).padStart(min, '0');

export const getJsObj = (json: string): Record<string, unknown> | null => {
    try {
        const parsed = JSON.parse(json) as {
            warnings?: Array<{ '*'?: string; warnings?: unknown }>;
            error?: { code?: string; info?: string };
        } & Record<string, unknown>;
        if (Array.isArray(parsed.warnings)) {
            for (const w of parsed.warnings) {
                log(w['*'] ?? w.warnings);
            }
        } else if (parsed.error) {
            errlog(`${parsed.error.code ?? ''}: ${parsed.error.info ?? ''}`);
        }
        return parsed;
    } catch {
        errlog(`Something went wrong with getJsObj, json=${json}`);
        return null;
    }
};

export const joinPath = (parts: Array<string>): string => {
    const filtered = parts.filter(Boolean);
    return filtered
        .map((part, i) => {
            let s = part;
            if (i > 0) {
                s = s.replace(/^\/+/, '');
            }
            if (i < filtered.length - 1) {
                s = s.replace(/\/+$/, '');
            }
            return s;
        })
        .join('/');
};
