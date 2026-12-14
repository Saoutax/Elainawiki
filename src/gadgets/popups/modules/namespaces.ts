import { pg } from './state';
import { upcaseFirst } from './tools';

export const setNamespaces = (): void => {
    pg.nsSpecialId = -1;
    pg.nsMainspaceId = 0;
    pg.nsImageId = 6;
    pg.nsUserId = 2;
    pg.nsUsertalkId = 3;
    pg.nsCategoryId = 14;
    pg.nsTemplateId = 10;
};

export const setRedirs = (): void => {
    const r = 'redirect';
    const R = 'REDIRECT';
    const redirLists: Record<string, Array<string>> = {
        en: [r, R],
        zh: [R, '重定向'],
    };
    const redirList = redirLists[pg.wiki.lang ?? ''] ?? [r, R];
    pg.re.redirect = new RegExp(
        `^\\s*[#](${redirList.join('|')}).*?\\[{2}([^\\|\\]]*)(|[^\\]]*)?\\]{2}\\s*(.*)`,
        'i',
    );
};

export const setInterwiki = (): void => {
    pg.wiki.interwiki = null;
    pg.re.interwiki = /^$/;
};

export const nsRe = (namespaceId: number): string => {
    const variants: Array<string> = [];
    const nsIds = mw.config.get('wgNamespaceIds') as Record<string, number>;
    for (const [localizedLc, nsId] of Object.entries(nsIds)) {
        if (nsId !== namespaceId) {
            continue;
        }
        const up = upcaseFirst(localizedLc);
        variants.push(mw.util.escapeRegExp(up).split(' ').join('[ _]'));
        variants.push(mw.util.escapeRegExp(encodeURI(up)));
    }
    return `(?:${variants.join('|')})`;
};

export const nsReImage = (): string => nsRe(pg.nsImageId);
