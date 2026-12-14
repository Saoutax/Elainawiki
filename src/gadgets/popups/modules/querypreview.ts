import { errlog, log } from './debug';
import { getPageWithCaching } from './getpage';
import { setPopupTipsAndHTML, setPopupTrailer } from './htmloutput';
import { wikiLink } from './links';
import type { Navpopup } from './navpopup';
import { getValueOf } from './options';
import { Previewmaker } from './preview';
import { pg } from './state';
import { popupString, tprintf } from './strings';
import { Title } from './titles';
import { anyChild, getJsObj, zeroFill } from './tools';
import type { PopupDownload } from './types';

export type TaskHandlerFn = (navpop: Navpopup) => void;
export type InsertPreviewFn = (download: PopupDownload) => void;
export type GetApiFn = () => mw.Api;

let pendingTaskFn: TaskHandlerFn | null = null;
let completedTaskFn: TaskHandlerFn | null = null;
let insertPreviewFn: InsertPreviewFn | null = null;
let getApiFn: GetApiFn | null = null;
let getPageInfoFn: ((data: string, download: PopupDownload) => string) | null = null;

export const registerQueryPreviewDeps = (deps: {
    pendingTask: TaskHandlerFn;
    completedTask: TaskHandlerFn;
    insertPreview: InsertPreviewFn;
    getApi: GetApiFn;
    getPageInfo: (data: string, download: PopupDownload) => string;
}): void => {
    pendingTaskFn = deps.pendingTask;
    completedTaskFn = deps.completedTask;
    insertPreviewFn = deps.insertPreview;
    getApiFn = deps.getApi;
    getPageInfoFn = deps.getPageInfo;
};

const getTimeCorrection = (): string | null => {
    const raw: unknown = mw.user.options.get('timecorrection');
    return typeof raw === 'string' ? raw : null;
};

const getTimeOffset = (): number => {
    const tz = getTimeCorrection();
    if (tz?.includes('|')) {
        return Number.parseInt(tz.split('|')[1] ?? '0', 10) || 0;
    }
    return 0;
};

let cachedTimeZone: string | undefined;
const getTimeZone = (): string => {
    if (!cachedTimeZone) {
        const tz = getTimeCorrection();
        cachedTimeZone = 'UTC';
        if (tz) {
            const parts = tz.split('|');
            if (parts.length === 3 && parts[0] === 'ZoneInfo' && parts[2]) {
                cachedTimeZone = parts[2];
            } else {
                errlog(`Unexpected timezone information: ${tz}`);
            }
        }
    }
    return cachedTimeZone;
};

const useTimeOffset = (): boolean => {
    const tz = getTimeCorrection();
    return Boolean(tz && !tz.includes('ZoneInfo|'));
};

let cachedLocales: string[] | undefined;
const getLocales = (): string[] => {
    if (!cachedLocales) {
        let userLang = document.querySelector('html')?.getAttribute('lang') ?? '';
        const customLocale = getValueOf<string | false>('popupLocale');
        if (customLocale) {
            userLang = customLocale;
        } else if (userLang === 'en') {
            userLang = mw.user.options.get('date') === 'mdy' ? 'en-US' : 'en-GB';
        }
        cachedLocales = Intl.DateTimeFormat.supportedLocalesOf([userLang, navigator.language]);
    }
    return cachedLocales;
};

const adjustDate = (d: Date, offsetMinutes: number): Date =>
    new Date(d.getTime() + offsetMinutes * 60 * 1000);

const convertTimeZone = (date: Date, timeZone: string): Date =>
    new Date(date.toLocaleString('en-US', { timeZone }));

export const formattedDate = (date: Date): string => {
    if (useTimeOffset()) {
        const d2 = adjustDate(date, getTimeOffset());
        return [d2.getUTCFullYear(), d2.getUTCMonth() + 1, d2.getUTCDate()]
            .map(n => zeroFill(n))
            .join('-');
    }
    if (mw.user.options.get('date') === 'ISO 8601') {
        const d2 = convertTimeZone(date, getTimeZone());
        return [d2.getFullYear(), d2.getMonth() + 1, d2.getDate()].map(n => zeroFill(n)).join('-');
    }
    const options = { ...getValueOf<Intl.DateTimeFormatOptions>('popupDateFormatterOptions') };
    options.timeZone = getTimeZone();
    return date.toLocaleDateString(getLocales(), options);
};

export const formattedTime = (date: Date): string => {
    if (useTimeOffset()) {
        const d2 = adjustDate(date, getTimeOffset());
        return [d2.getUTCHours(), d2.getUTCMinutes(), d2.getUTCSeconds()]
            .map(n => zeroFill(n))
            .join(':');
    }
    if (mw.user.options.get('date') === 'ISO 8601') {
        const d2 = convertTimeZone(date, getTimeZone());
        return [d2.getHours(), d2.getMinutes(), d2.getSeconds()].map(n => zeroFill(n)).join(':');
    }
    const options = { ...getValueOf<Intl.DateTimeFormatOptions>('popupTimeFormatterOptions') };
    options.timeZone = getTimeZone();
    return date.toLocaleTimeString(getLocales(), options);
};

export const formattedDateTime = (date: Date): string => {
    if (useTimeOffset()) {
        return `${formattedDate(date)} ${formattedTime(date)}`;
    }
    if (mw.user.options.get('date') === 'ISO 8601') {
        const d2 = convertTimeZone(date, getTimeZone());
        const dPart = [d2.getFullYear(), d2.getMonth() + 1, d2.getDate()]
            .map(n => zeroFill(n))
            .join('-');
        const tPart = [d2.getHours(), d2.getMinutes(), d2.getSeconds()]
            .map(n => zeroFill(n))
            .join(':');
        return `${dPart}T${tPart}`;
    }
    const options = {
        ...getValueOf<Intl.DateTimeFormatOptions>('popupDateTimeFormatterOptions'),
    };
    options.timeZone = getTimeZone();
    return date.toLocaleString(getLocales(), options);
};

const linkList = (list: string[]): string => {
    const sorted = [...list].sort((x, y) => (x === y ? 0 : x < y ? -1 : 1));
    return sorted
        .map(
            item =>
                wikiLink({
                    article: new Title(item),
                    text: item.split(' ').join('&nbsp;'),
                    action: 'view',
                }) ?? '',
        )
        .join(', ');
};

interface ApiRevisionEntry {
    revid: number;
    title?: string;
    minor?: boolean;
    timestamp: string;
    user: string;
    userhidden?: boolean;
    comment?: string;
    commenthidden?: boolean;
    slots?: {
        main?: {
            contentmodel?: string;
            content?: string;
        };
    };
}

const editPreviewTable = (
    article: Title,
    h: ApiRevisionEntry[],
    reallyContribs = false,
): string => {
    const html: string[] = ['<table>'];
    let day: string | null = null;
    let curart = article;
    const firstRevid = h[0]?.revid ?? 0;

    const makeFirstColumnLinks = (rev: ApiRevisionEntry): string => {
        if (reallyContribs) {
            const u = new Title(rev.title ?? '').urlString();
            return (
                `(<a href="${pg.wiki.titlebase ?? ''}${u}&diff=prev&oldid=${rev.revid}">${popupString('diff')}</a>` +
                `&nbsp;|&nbsp;<a href="${pg.wiki.titlebase ?? ''}${u}&action=history">${popupString('hist')}</a>)`
            );
        }
        const u = new Title(curart.toString()).urlString();
        return (
            `(<a href="${pg.wiki.titlebase ?? ''}${u}&diff=${firstRevid}&oldid=${rev.revid}">${popupString('cur')}</a>` +
            `&nbsp;|&nbsp;<a href="${pg.wiki.titlebase ?? ''}${u}&diff=prev&oldid=${rev.revid}">${popupString('last')}</a>)`
        );
    };

    for (let i = 0; i < h.length; ++i) {
        const rev = h[i]!;
        let pageName = '';
        if (reallyContribs) {
            pageName = rev.title ?? '';
            curart = new Title(pageName);
        }
        const minor = rev.minor ? '<b>小 </b>' : '';
        const editDate = new Date(rev.timestamp);
        let thisDay = formattedDate(editDate);
        const thisTime = formattedTime(editDate);
        if (thisDay === day) {
            thisDay = '';
        } else {
            day = thisDay;
        }
        if (thisDay) {
            html.push(
                `<tr><td colspan=3><span class="popup_history_date">${thisDay}</span></td></tr>`,
            );
        }

        html.push(`<tr class="popup_history_row_${i % 2 ? 'odd' : 'even'}">`);
        html.push(`<td>${makeFirstColumnLinks(rev)}</td>`);
        html.push(
            `<td><a href="${pg.wiki.titlebase ?? ''}${new Title(curart.toString()).urlString()}&oldid=${rev.revid}">${thisTime}</a></td>`,
        );

        let col3url = '';
        let col3txt = '';
        const formattedNs = mw.config.get('wgFormattedNamespaces');
        if (!reallyContribs) {
            const user = rev.user ?? '';
            if (!rev.userhidden) {
                if (pg.re.ipUser?.test(user)) {
                    col3url = `${pg.wiki.titlebase ?? ''}${formattedNs[pg.nsSpecialId] ?? 'Special'}:Contributions&target=${new Title(user).urlString()}`;
                } else {
                    col3url = `${pg.wiki.titlebase ?? ''}${formattedNs[pg.nsUserId] ?? 'User'}:${new Title(user).urlString()}`;
                }
                col3txt = pg.escapeQuotesHTML(user);
            } else {
                col3url = '#';
                col3txt = pg.escapeQuotesHTML(popupString('revdel'));
            }
        } else {
            col3url = `${pg.wiki.titlebase ?? ''}${curart.urlString()}`;
            col3txt = pg.escapeQuotesHTML(pageName);
        }

        html.push(`<td>${reallyContribs ? minor : ''}<a href="${col3url}">${col3txt}</a></td>`);

        let comment = '';
        const c =
            rev.comment && rev.comment.length > 0
                ? rev.comment
                : (rev.slots?.main?.content ?? null);
        if (c) {
            comment = new Previewmaker(
                c,
                new Title(curart.toString()).toUrl(),
            ).editSummaryPreview();
        } else if (rev.commenthidden) {
            comment = popupString('revdel');
        }
        html.push(`<td>${!reallyContribs ? minor : ''}${comment}</td></tr>`);
    }

    html.push('</table>');
    return html.join('');
};

const fetchUserGroupNames = async (userinfoResponse: string): Promise<void> => {
    const parsed = getJsObj(userinfoResponse) as {
        query?: {
            users?: Record<string, { groups?: string[] }>;
            globaluserinfo?: { groups?: string[] };
        };
    } | null;
    const queryObj = parsed?.query;
    const user = anyChild(queryObj?.users);
    const messages: string[] = [];
    const ignored = new Set(['*', 'user', 'autoconfirmed', 'extendedconfirmed', 'named']);

    for (const groupName of user?.groups ?? []) {
        if (!ignored.has(groupName)) {
            messages.push(`group-${groupName}-member`);
        }
    }
    for (const groupName of queryObj?.globaluserinfo?.groups ?? []) {
        messages.push(`group-${groupName}-member`);
    }
    const api = getApiFn?.();
    if (api && messages.length > 0) {
        await api.loadMessagesIfMissing(messages);
    }
};

const showAPIPreview = (
    queryType: string,
    html: string,
    id: number,
    navpop: Navpopup,
    download: PopupDownload,
): void => {
    let target = 'popupPreview';
    completedTaskFn?.(navpop);

    switch (queryType) {
        case 'imagelinks':
        case 'category':
            target = 'popupPostPreview';
            break;
        case 'userinfo':
            target = 'popupUserData';
            break;
        case 'revision':
            insertPreviewFn?.(download);
            return;
    }
    setPopupTipsAndHTML(html, target, id);
};

const apiRevisionPreviewHTML = (_article: Title, download: PopupDownload): string => {
    try {
        const jsObj = getJsObj(download.data) as {
            query?: {
                pages?: Record<
                    string,
                    {
                        missing?: boolean;
                        revisions?: ApiRevisionEntry[];
                    }
                >;
            };
        } | null;
        const page = anyChild(jsObj?.query?.pages);
        if (!page || page.missing) {
            delete download.owner;
            return '';
        }
        const rev = page.revisions?.[0];
        const mainSlot = rev?.slots?.main;
        if (mainSlot?.contentmodel === 'wikitext' && typeof mainSlot.content === 'string') {
            download.data = mainSlot.content;
            download.lastModified = rev?.timestamp ? new Date(rev.timestamp) : null;
        }
        return '';
    } catch {
        return 'Revision preview failed :(';
    }
};

const apiBacklinksPreviewHTML = (_article: Title, download: PopupDownload): string => {
    try {
        const jsObj = getJsObj(download.data) as {
            query?: { backlinks?: Array<{ title: string }> };
            continue?: { blcontinue?: string };
        } | null;
        const list = jsObj?.query?.backlinks;
        if (!list || list.length === 0) {
            return popupString('No backlinks found');
        }
        let html = list
            .map(item => {
                const t = new Title(item.title);
                return `<a href="${pg.wiki.titlebase ?? ''}${t.urlString()}">${t.toString().replace(/&/g, '&amp;')}</a>`;
            })
            .join(', ');
        if (jsObj?.continue?.blcontinue) {
            html += popupString(' and more');
        }
        return html;
    } catch {
        return 'backlinksPreviewHTML went wonky';
    }
};

const apiImageLinksPreviewHTML = (_article: Title, download: PopupDownload): string => {
    try {
        const jsobj = getJsObj(download.data) as {
            query?: { imageusage?: Array<{ title: string }> };
        } | null;
        const list = jsobj?.query?.imageusage ?? [];
        if (list.length === 0) {
            return popupString('No image links found');
        }
        return `<h2>${popupString('File links')}</h2>${linkList(list.map(x => x.title))}`;
    } catch {
        return 'Image links preview generation failed :(';
    }
};

const apiImagepagePreviewHTML = (
    article: Title,
    download: PopupDownload,
    navpop: Navpopup,
): string => {
    try {
        const jsObj = getJsObj(download.data) as {
            query?: {
                pages?: Record<
                    string,
                    {
                        imagerepository?: string;
                        revisions?: ApiRevisionEntry[];
                    }
                >;
            };
        } | null;
        const page = anyChild(jsObj?.query?.pages);
        const mainSlot = page?.revisions?.[0]?.slots?.main;
        const content =
            mainSlot?.contentmodel === 'wikitext' && typeof mainSlot.content === 'string'
                ? mainSlot.content
                : null;

        let ret = '';
        const firstChild = navpop.parentAnchor?.childNodes[0];
        const alt = firstChild instanceof HTMLImageElement ? firstChild.alt : '';
        if (alt) {
            ret += `<hr /><b>${popupString('Alt text:')}</b> ${pg.escapeQuotesHTML(alt)}`;
        }
        if (typeof content === 'string') {
            const p = new Previewmaker(
                content,
                `${pg.wiki.articlebase ?? ''}/${article.urlString()}`,
                navpop,
            );
            p.makePreview();
            if (p.html) {
                ret += `<hr />${p.html}`;
            }
            if (getValueOf<boolean>('popupSummaryData') && getPageInfoFn) {
                const info = getPageInfoFn(content, download);
                setPopupTrailer(info, navpop.idNumber);
            }
        }
        if (page?.imagerepository === 'shared' && pg.wiki.commonsbase) {
            const encart = encodeURIComponent(`File:${article.stripNamespace()}`);
            ret += `<hr />${popupString('Image from Commons')}: <a href="${pg.wiki.commonsbase}?title=${encart}">${popupString('Description page')}</a>`;
        }
        showAPIPreview(
            'imagelinks',
            apiImageLinksPreviewHTML(article, download),
            navpop.idNumber,
            navpop,
            download,
        );
        return ret;
    } catch {
        return 'API imagepage preview failed :(';
    }
};

const apiCategoryPreviewHTML = (_article: Title, download: PopupDownload): string => {
    try {
        const jsobj = getJsObj(download.data) as {
            query?: { categorymembers?: Array<{ title: string }> };
            continue?: { cmcontinue?: string };
        } | null;
        const list = jsobj?.query?.categorymembers ?? [];
        if (list.length === 0) {
            return popupString('Empty category');
        }
        let ret = `<h2>${tprintf('Category members (%s shown)', [String(list.length)])}</h2>${linkList(list.map(x => x.title))}`;
        if (jsobj?.continue?.cmcontinue) {
            ret += popupString(' and more');
        }
        return ret;
    } catch {
        return 'Category preview failed :(';
    }
};

const apiUserInfoPreviewHTML = (_article: Title, download: PopupDownload): string => {
    const queryobj = (
        getJsObj(download.data) as {
            query?: {
                users?: Record<
                    string,
                    {
                        invalid?: string;
                        missing?: string;
                        blockedby?: string;
                        blockpartial?: boolean;
                        gender?: string;
                        groups?: string[];
                        registration?: string;
                        editcount?: number;
                    }
                >;
                globaluserinfo?: {
                    locked?: unknown;
                    hidden?: unknown;
                    unattached?: Array<{ wiki: string }>;
                    groups?: string[];
                };
                usercontribs?: Array<{ timestamp: string }>;
                blocks?: Array<{ rangestart: string; rangeend: string; restrictions?: unknown }>;
            };
        } | null
    )?.query;

    if (!queryobj) {
        return 'Userinfo preview failed :(';
    }

    const ret: string[] = [];
    const user = anyChild(queryobj.users);
    if (user) {
        const globaluserinfo = queryobj.globaluserinfo;
        if (user.invalid === '') {
            ret.push(popupString('Invalid user'));
        } else if (user.missing === '') {
            ret.push(popupString('Not a registered username'));
        }
        if (user.blockedby) {
            ret.push(`<b>${popupString(user.blockpartial ? 'Has blocks' : 'BLOCKED')}</b>`);
        }
        if (globaluserinfo && ('locked' in globaluserinfo || 'hidden' in globaluserinfo)) {
            const attached = !(globaluserinfo.unattached ?? []).some(
                u => u.wiki === mw.config.get('wgDBname'),
            );
            if (attached) {
                if ('locked' in globaluserinfo) {
                    ret.push(`<b><i>${popupString('LOCKED')}</i></b>`);
                }
                if ('hidden' in globaluserinfo) {
                    ret.push(`<b><i>${popupString('HIDDEN')}</i></b>`);
                }
            }
        }
        if (getValueOf<boolean>('popupShowGender') && user.gender) {
            if (user.gender === 'male') {
                ret.push(`${popupString('he/him')} · `);
            } else if (user.gender === 'female') {
                ret.push(`${popupString('she/her')} · `);
            }
        }
        const ignored = new Set(['*', 'user', 'autoconfirmed', 'extendedconfirmed', 'named']);
        for (const groupName of user.groups ?? []) {
            if (!ignored.has(groupName)) {
                ret.push(
                    pg.escapeQuotesHTML(
                        mw.message(`group-${groupName}-member`, user.gender ?? '').text(),
                    ),
                );
            }
        }
        for (const groupName of globaluserinfo?.groups ?? []) {
            ret.push(
                `<i>${pg.escapeQuotesHTML(mw.message(`group-${groupName}-member`, user.gender ?? '').text())}</i>`,
            );
        }
        if (user.registration) {
            ret.push(
                pg.escapeQuotesHTML(
                    `${user.editcount ?? 0}${popupString(' edits since: ')}${formattedDate(new Date(user.registration))}`,
                ),
            );
        }
    }

    const latestContrib = queryobj.usercontribs?.[0];
    if (latestContrib) {
        ret.push(
            `${popupString('last edit on ')}${formattedDate(new Date(latestContrib.timestamp))}`,
        );
    }

    if (queryobj.blocks) {
        ret.push(popupString('IP user'));
        for (const block of queryobj.blocks) {
            const kind = block.rangestart === block.rangeend ? 'BLOCK' : 'RANGEBLOCK';
            const label = !Array.isArray(block.restrictions)
                ? `Has ${kind.toLowerCase()}s`
                : `${kind}ED`;
            ret.push(`<b>${popupString(label)}</b>`);
        }
    }

    for (let m = 0; m < ret.length - 1; m++) {
        const curr = ret[m] ?? '';
        if (curr.endsWith(' · ')) {
            ret[m] = `${curr}${ret[m + 1] ?? ''}`;
            ret.splice(m + 1, 1);
            m--;
        }
    }

    return `<hr />${ret.join(', ')}`;
};

const apiHistoryPreviewHTML = (
    article: Title,
    download: PopupDownload,
    reallyContribs = false,
): string => {
    try {
        const jsobj = getJsObj(download.data) as {
            query?: {
                usercontribs?: ApiRevisionEntry[];
                pages?: Record<string, { revisions?: ApiRevisionEntry[] }>;
            };
        } | null;
        const edits = reallyContribs
            ? (jsobj?.query?.usercontribs ?? [])
            : (anyChild(jsobj?.query?.pages)?.revisions ?? []);
        return editPreviewTable(article, edits, reallyContribs);
    } catch {
        return popupString('History preview failed');
    }
};

const emptyHtmlGenerator = (): string => '';

export const loadAPIPreview = (
    queryType: string,
    article: Title,
    navpop: Navpopup,
    oldid?: string | null,
): void => {
    const art = article.urlString();
    let url = `${pg.wiki.apiwikibase ?? ''}?format=json&formatversion=2&action=query&`;
    let htmlGenerator: (a: Title, d: PopupDownload, n: Navpopup) => string = emptyHtmlGenerator;

    switch (queryType) {
        case 'history':
            url += `titles=${art}&prop=revisions&rvlimit=${getValueOf<number>('popupHistoryPreviewLimit')}`;
            htmlGenerator = (a, d) => apiHistoryPreviewHTML(a, d, false);
            break;
        case 'category':
            url += `list=categorymembers&cmtitle=${art}`;
            htmlGenerator = apiCategoryPreviewHTML;
            break;
        case 'userinfo': {
            const username = article.userName()?.toString() ?? '';
            const encoded = encodeURIComponent(username);
            if (pg.re.ipUser?.test(username)) {
                url += `list=blocks&bkprop=range|restrictions&bkip=${encoded}`;
            } else {
                url +=
                    `list=users|usercontribs&usprop=blockinfo|groups|editcount|registration|gender&ususers=${encoded}` +
                    `&meta=globaluserinfo&guiprop=groups|unattached&guiuser=${encoded}&uclimit=1&ucprop=timestamp&ucuser=${encoded}`;
            }
            htmlGenerator = apiUserInfoPreviewHTML;
            break;
        }
        case 'contribs': {
            const encoded = encodeURIComponent(article.userName()?.toString() ?? '');
            url += `list=usercontribs&ucuser=${encoded}&uclimit=${getValueOf<number>('popupContribsPreviewLimit')}`;
            htmlGenerator = (a, d) => apiHistoryPreviewHTML(a, d, true);
            break;
        }
        case 'imagepagepreview': {
            const trail = getValueOf<boolean>('popupImageLinks')
                ? `&list=imageusage&iutitle=${art}`
                : '';
            url += `titles=${art}&prop=revisions|imageinfo&rvslots=main&rvprop=content${trail}`;
            htmlGenerator = apiImagepagePreviewHTML;
            break;
        }
        case 'backlinks':
            url += `list=backlinks&bltitle=${art}`;
            htmlGenerator = apiBacklinksPreviewHTML;
            break;
        case 'revision':
            url += oldid ? `revids=${oldid}` : `titles=${article.removeAnchor().urlString()}`;
            url +=
                '&prop=revisions|pageprops|info|images|categories&rvslots=main&rvprop=ids|timestamp|flags|comment|user|content&cllimit=max&imlimit=max';
            htmlGenerator = apiRevisionPreviewHTML;
            break;
    }

    pendingTaskFn?.(navpop);
    const callback = (d: PopupDownload): void => {
        log(`callback of API ${queryType}`);
        if (queryType === 'userinfo') {
            void fetchUserGroupNames(d.data).then(() => {
                showAPIPreview(
                    queryType,
                    htmlGenerator(article, d, navpop),
                    navpop.idNumber,
                    navpop,
                    d,
                );
            });
            return;
        }
        showAPIPreview(queryType, htmlGenerator(article, d, navpop), navpop.idNumber, navpop, d);
    };

    const go = (): boolean => {
        getPageWithCaching(url, callback, navpop);
        return true;
    };

    if (navpop.visible || !getValueOf<boolean>('popupLazyDownloads')) {
        go();
    } else {
        navpop.addHook(go, 'unhide', 'before', `DOWNLOAD_${queryType}_QUERY_DATA`);
    }
};
