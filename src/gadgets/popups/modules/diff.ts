import { entify, parenSplit } from './tools';

type DiffToken = string | { text: string; row: number; paired: true };

const isPaired = (
    token: DiffToken | undefined,
): token is { text: string; row: number; paired: true } =>
    typeof token === 'object' && token !== null && token.paired;

const delFmt = (items: Array<DiffToken>): string => {
    if (!items.length) {
        return '';
    }
    return `<del class='popupDiff'>${items.map(t => (typeof t === 'string' ? t : t.text)).join('')}</del>`;
};

const insFmt = (items: Array<DiffToken>): string => {
    if (!items.length) {
        return '';
    }
    return `<ins class='popupDiff'>${items.map(t => (typeof t === 'string' ? t : t.text)).join('')}</ins>`;
};

export const shortenDiffString = (str: string, context: number): Array<string> => {
    const re = /(<del[\s\S]*?<\/del>|<ins[\s\S]*?<\/ins>)/;
    const splitted = parenSplit(str, re);
    let ret: Array<string> = [''];

    for (let i = 0; i < splitted.length; i += 2) {
        const chunk = splitted[i] ?? '';
        const nextDiff = i + 1 < splitted.length ? (splitted[i + 1] ?? '') : '';

        if (chunk.length < 2 * context) {
            ret[ret.length - 1] = `${ret[ret.length - 1] ?? ''}${chunk}${nextDiff}`;
            continue;
        }
        if (i > 0) {
            ret[ret.length - 1] = `${ret[ret.length - 1] ?? ''}${chunk.substring(0, context)}`;
        }
        if (i + 1 < splitted.length) {
            ret.push(`${chunk.substring(chunk.length - context)}${nextDiff}`);
        }
    }

    while (ret.length > 0 && !ret[0]) {
        ret = ret.slice(1);
    }
    return ret;
};

const makeDiffHashtable = (src: Array<DiffToken>): Map<string, Array<number>> => {
    const map: Map<string, Array<number>> = new Map();
    for (let i = 0; i < src.length; i++) {
        const key = String(src[i]);
        const list = map.get(key);
        if (list) {
            list.push(i);
        } else {
            map.set(key, [i]);
        }
    }
    return map;
};

const diffArrays = (
    o: Array<DiffToken>,
    n: Array<DiffToken>,
): { o: Array<DiffToken>; n: Array<DiffToken> } => {
    const ns = makeDiffHashtable(n);
    const os = makeDiffHashtable(o);

    for (const [key, nIndices] of ns.entries()) {
        const oIndices = os.get(key);
        if (nIndices.length === 1 && oIndices && oIndices.length === 1) {
            const ni = nIndices[0]!;
            const oi = oIndices[0]!;
            const nVal = n[ni];
            const oVal = o[oi];
            if (typeof nVal === 'string' && typeof oVal === 'string') {
                n[ni] = { text: nVal, row: oi, paired: true };
                o[oi] = { text: oVal, row: ni, paired: true };
            }
        }
    }

    for (let i = 0; i < n.length - 1; i++) {
        const curr = n[i];
        const next = n[i + 1];
        if (isPaired(curr) && typeof next === 'string' && curr.row + 1 < o.length) {
            const oNext = o[curr.row + 1];
            if (typeof oNext === 'string' && next === oNext) {
                n[i + 1] = { text: next, row: curr.row + 1, paired: true };
                o[curr.row + 1] = { text: oNext, row: i + 1, paired: true };
            }
        }
    }

    for (let i = n.length - 1; i > 0; i--) {
        const curr = n[i];
        const prev = n[i - 1];
        if (isPaired(curr) && typeof prev === 'string' && curr.row > 0) {
            const oPrev = o[curr.row - 1];
            if (typeof oPrev === 'string' && prev === oPrev) {
                n[i - 1] = { text: prev, row: curr.row - 1, paired: true };
                o[curr.row - 1] = { text: oPrev, row: i - 1, paired: true };
            }
        }
    }

    return { o, n };
};

export const diffString = (o: string, n: string, simpleSplit = false): string => {
    const splitRe = /([[]{2}|[\]]{2}|[{]{2,3}|[}]{2,3}|[|]|=|<|>|[*:]+|\s|\b)/;
    const oSplitted: Array<DiffToken> = (simpleSplit ? o.split(/\b/) : parenSplit(o, splitRe)).map(
        entify,
    );
    const nSplitted: Array<DiffToken> = (simpleSplit ? n.split(/\b/) : parenSplit(n, splitRe)).map(
        entify,
    );

    const out = diffArrays(oSplitted, nSplitted);
    let str = '';
    let acc: Array<DiffToken> = [];

    let maxOutputPair = 0;
    for (let i = 0; i < out.n.length; ++i) {
        const item = out.n[i];
        if (isPaired(item)) {
            if (maxOutputPair > item.row) {
                const oItem = out.o[item.row];
                if (isPaired(oItem)) {
                    out.o[item.row] = oItem.text;
                }
                out.n[i] = item.text;
            } else if (maxOutputPair < item.row) {
                maxOutputPair = item.row;
            }
        }
    }

    let oIdx = 0;
    while (oIdx < out.o.length && !isPaired(out.o[oIdx])) {
        acc.push(out.o[oIdx++]!);
    }
    str += delFmt(acc);
    acc = [];

    for (let i = 0; i < out.n.length; ++i) {
        while (i < out.n.length && !isPaired(out.n[i])) {
            acc.push(out.n[i++]!);
        }
        str += insFmt(acc);
        acc = [];
        const current = out.n[i];
        if (i < out.n.length && isPaired(current)) {
            str += current.text;
            let m = current.row + 1;
            while (m < out.o.length && !isPaired(out.o[m])) {
                acc.push(out.o[m++]!);
            }
            str += delFmt(acc);
            acc = [];
        }
    }

    return str;
};
