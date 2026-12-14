import { getValueOf } from './options';
import { pg } from './state';
import { popupString, tprintf } from './strings';
import { Title, stubCount } from './titles';
import { parenSplit, upcaseFirst } from './tools';
import type { PopupDownload } from './types';

export type PageInfoFilter = (data: string, download: PopupDownload, article: Title) => string;

export const formatBytes = (num: number): string =>
    num > 949
        ? `${Math.round(num / 100) / 10}${popupString('kB')}`
        : `${num}&nbsp;${popupString('bytes')}`;

export const countLinks = (wikiText: string): number => wikiText.split('[[').length - 1;

export const countImages = (wikiText: string): number => {
    if (!pg.re.image || !pg.re.imageBracketCount) {
        return 0;
    }
    return (parenSplit(wikiText, pg.re.image).length - 1) / (pg.re.imageBracketCount + 1);
};

export const countCategories = (wikiText: string): number => {
    if (!pg.re.category || !pg.re.categoryBracketCount) {
        return 0;
    }
    return (parenSplit(wikiText, pg.re.category).length - 1) / (pg.re.categoryBracketCount + 1);
};

const addUnit = (num: number, str: string): string =>
    `${num} ${num !== 1 ? popupString(`${str}s`) : popupString(str)}`;

export const formatAge = (age: number): string => {
    let a = age;
    const seclen = 1000;
    const minlen = 60 * seclen;
    const hourlen = 60 * minlen;
    const daylen = 24 * hourlen;
    const weeklen = 7 * daylen;

    const numweeks = (a - (a % weeklen)) / weeklen;
    a -= numweeks * weeklen;
    const sweeks = addUnit(numweeks, 'week');

    const numdays = (a - (a % daylen)) / daylen;
    a -= numdays * daylen;
    const sdays = addUnit(numdays, 'day');

    const numhours = (a - (a % hourlen)) / hourlen;
    a -= numhours * hourlen;
    const shours = addUnit(numhours, 'hour');

    const nummins = (a - (a % minlen)) / minlen;
    a -= nummins * minlen;
    const smins = addUnit(nummins, 'minute');

    const numsecs = (a - (a % seclen)) / seclen;
    const ssecs = addUnit(numsecs, 'second');

    if (age > 4 * weeklen) {
        return sweeks;
    }
    if (age > weeklen) {
        return `${sweeks} ${sdays}`;
    }
    if (age > daylen) {
        return `${sdays} ${shours}`;
    }
    if (age > 6 * hourlen) {
        return shours;
    }
    if (age > hourlen) {
        return `${shours} ${smins}`;
    }
    if (age > 10 * minlen) {
        return smins;
    }
    if (age > minlen) {
        return `${smins} ${ssecs}`;
    }
    return ssecs;
};

export const popupFilterPageSize: PageInfoFilter = data => formatBytes(data.length);

export const popupFilterCountLinks: PageInfoFilter = data => {
    const num = countLinks(data);
    return `${num}&nbsp;${num !== 1 ? popupString('wikiLinks') : popupString('wikiLink')}`;
};

export const popupFilterCountImages: PageInfoFilter = data => {
    const num = countImages(data);
    return `${num}&nbsp;${num !== 1 ? popupString('images') : popupString('image')}`;
};

export const popupFilterCountCategories: PageInfoFilter = data => {
    const num = countCategories(data);
    return `${num}&nbsp;${num !== 1 ? popupString('categories') : popupString('category')}`;
};

export const popupFilterLastModified: PageInfoFilter = (_data, download) => {
    const lastmod = download.lastModified;
    if (lastmod && getValueOf<boolean>('popupLastModified')) {
        const age = Date.now() - lastmod.getTime();
        return tprintf('%s old', [formatAge(age)]).replace(/ /g, '&nbsp;');
    }
    return '';
};

export const popupFilterStubDetect: PageInfoFilter = (data, _download, article) => {
    const counts = stubCount(data, article);
    if (!counts) {
        return '';
    }
    if (counts.real) {
        return popupString('stub');
    }
    if (counts.sect) {
        return popupString('section stub');
    }
    return '';
};

export const defaultPopupFilters: Array<PageInfoFilter> = [
    popupFilterStubDetect,
    popupFilterPageSize,
    popupFilterCountLinks,
    popupFilterCountImages,
    popupFilterCountCategories,
    popupFilterLastModified,
];

export const getPageInfo = (data: string, download: PopupDownload): string => {
    if (!data || data.length === 0) {
        return popupString('Empty page');
    }
    const article = (download.owner?.article as Title | undefined) ?? new Title('');
    const popupFilters = getValueOf<Array<PageInfoFilter>>('popupFilters') ?? [];
    const extraPopupFilters = getValueOf<Array<PageInfoFilter>>('extraPopupFilters') ?? [];

    const pageInfoArray: Array<string> = [];
    for (const filter of [...popupFilters, ...extraPopupFilters]) {
        if (typeof filter === 'function') {
            const s = filter(data, download, article);
            if (s) {
                pageInfoArray.push(s);
            }
        }
    }

    const joined = pageInfoArray.join(', ');
    return joined ? upcaseFirst(joined) : '';
};
