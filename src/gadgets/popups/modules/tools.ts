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
    return str.charAt(0).toUpperCase() + str.slice(1);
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

export const parenSplit = (str: string, re: RegExp): string[] => {
    if (!re.global) {
        return str.split(re);
    }
    const flags = (re.ignoreCase ? 'i' : '') + (re.multiline ? 'm' : '');
    const localRe = new RegExp(re.source, flags);
    const out: string[] = [];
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

export const simplePrintf = (str: string, subs: string[]): string => {
    if (!str || !subs.length) {
        return str;
    }
    const ret: string[] = [];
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
            const j = Number.parseInt(cmd.replace('$', ''), 10) - 1;
            ret.push(j > -1 && j < subs.length ? (subs[j] ?? '') : cmd);
        }
    } while (s.length > 0);
    return ret.join('');
};

export const repeatString = (s: string, mult: number): string => (mult > 0 ? s.repeat(mult) : '');

export const zeroFill = (s: number | string, min = 2): string => String(s).padStart(min, '0');

export const getJsObj = (json: string): Record<string, unknown> | null => {
    try {
        const parsed: unknown = JSON.parse(json);
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
            return null;
        }
        const record: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(parsed)) {
            record[key] = value;
        }
        const { warnings, error } = record;
        if (Array.isArray(warnings)) {
            for (const w of warnings) {
                if (typeof w === 'object' && w !== null) {
                    log(Reflect.get(w, '*') ?? Reflect.get(w, 'warnings'));
                }
            }
        } else if (typeof error === 'object' && error !== null) {
            const code = Reflect.get(error, 'code');
            const info = Reflect.get(error, 'info');
            errlog(
                `${typeof code === 'string' ? code : ''}: ${typeof info === 'string' ? info : ''}`,
            );
        }
        return record;
    } catch {
        errlog(`Something went wrong with getJsObj, json=${json}`);
        return null;
    }
};

export const joinPath = (parts: string[]): string => {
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
