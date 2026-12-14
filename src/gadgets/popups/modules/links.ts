import { errlog } from './debug';
import { abortAllDownloads, startDownload } from './downloader';
import { getValueOf } from './options';
import { pg } from './state';
import { popupString, tprintf } from './strings';
import { parseParams, safeDecodeURI, Title } from './titles';
import { anyChild, getJsObj, simplePrintf } from './tools';
import type { PopupDownload } from './types';

export type GetMwApiFn = () => mw.Api;
let getMwApiHandler: GetMwApiFn | null = null;
let disablePopupsHandler: (() => void) | null = null;

export const registerLinkHelpers = (getMwApi: GetMwApiFn, disablePopups: () => void): void => {
    getMwApiHandler = getMwApi;
    disablePopupsHandler = disablePopups;
};

export interface GeneralLinkOptions {
    url?: string | undefined;
    text?: string | null | undefined;
    title?: string | null | undefined;
    newWin?: boolean | null | undefined;
    noPopup?: number | null | undefined;
    className?: string | null | undefined;
    onclick?: string | null | undefined;
    dataAttributes?: Record<string, string> | undefined;
}

export interface NavlinkTagData {
    id: string;
    article: Title;
    text?: string;
    title?: string;
    oldid?: string | null;
    rcid?: string | null;
    diff?: string | null;
    newWin?: boolean | null;
    noPopup?: number | null;
    className?: string | null;
    onclick?: string | null;
    action?: string;
    actionName?: string;
    specialpage?: string;
    sep?: string;
    from?: string;
    to?: string;
    shortcut?: string;
    dataAttributes?: Record<string, string> | undefined;
}

export const generalLink = (link: GeneralLinkOptions): string | null => {
    if (!link.url) {
        return null;
    }

    const elem = document.createElement('a');
    elem.href = link.url;
    if (link.title) {
        elem.title = link.title;
    }
    if (link.onclick) {
        elem.setAttribute('onclick', link.onclick);
    }
    if (link.dataAttributes) {
        for (const [key, value] of Object.entries(link.dataAttributes)) {
            elem.setAttribute(`data-${key}`, value);
        }
    }
    if (link.noPopup) {
        elem.setAttribute('noPopup', '1');
    }

    const newWin =
        typeof link.newWin === 'undefined' || link.newWin === null
            ? getValueOf<boolean>('popupNewWindows')
            : link.newWin;
    if (newWin) {
        elem.target = '_blank';
    }
    if (link.className) {
        elem.className = link.className;
    }
    elem.innerText = pg.unescapeQuotesHTML(link.text ?? '');
    return elem.outerHTML;
};

export const generalNavLink = (l: GeneralLinkOptions): string | null => {
    const className = l.className === null ? 'popupNavLink' : l.className;
    return generalLink({ ...l, className });
};

export const titledWikiLink = (l: {
    article?: Title | undefined;
    action?: string | undefined;
    text?: string | null | undefined;
    title?: string | null | undefined;
    oldid?: string | null | undefined;
    actionName?: string | undefined;
    className?: string | null | undefined;
    noPopup?: number | null | undefined;
    newWin?: boolean | null | undefined;
    onclick?: string | null | undefined;
    dataAttributes?: Record<string, string> | undefined;
}): string | null => {
    if (!l.article || !l.action) {
        errlog('got undefined article or action in titledWikiLink');
        return null;
    }

    const base = `${pg.wiki.titlebase ?? ''}${l.article.urlString()}`;
    let url = base;
    const actionName = l.actionName || 'action';

    if (l.action !== 'view') {
        url = `${base}&${actionName}=${l.action}`;
    }
    if (l.oldid) {
        url += `&oldid=${l.oldid}`;
    }

    return generalNavLink({
        url,
        newWin: l.newWin,
        title: l.title ?? null,
        text: l.text ?? null,
        className: l.className ?? null,
        noPopup: l.noPopup,
        onclick: l.onclick,
        dataAttributes: l.dataAttributes,
    });
};

export const titledDiffLink = (l: NavlinkTagData): string | null =>
    titledWikiLink({
        article: l.article,
        action: `${l.to ?? ''}&oldid=${l.from ?? ''}`,
        newWin: l.newWin,
        noPopup: l.noPopup,
        text: l.text,
        title: l.title,
        actionName: 'diff',
    });

const revertSummary = (
    oldid: string | null | undefined,
    diff: string | null | undefined,
): string => {
    const ret =
        diff === 'prev'
            ? getValueOf<string>('popupQueriedRevertToPreviousSummary')
            : getValueOf<string>('popupQueriedRevertSummary');
    return `${ret}&autorv=${oldid ?? ''}`;
};

export const wikiLink = (l: Partial<NavlinkTagData>): string | null => {
    if (!l.article || typeof l.action !== 'string' || typeof l.text !== 'string') {
        return null;
    }
    let oldid = l.oldid ?? null;
    const savedOldid = oldid;
    let action = l.action;

    if (!/^(edit|view|revert|render)$|^raw/.test(action)) {
        oldid = null;
    }

    let hint = popupString(`${action}Hint`);
    const decodedArticle = safeDecodeURI(l.article.toString());
    const oldidData = [oldid ?? '', decodedArticle];
    let revisionString = tprintf('revision %s of %s', oldidData);

    switch (action) {
        case 'edit&section=new':
            hint = popupString('newSectionHint');
            break;
        case 'edit&undo=':
            if (l.diff && l.diff !== 'prev' && savedOldid) {
                action += `${l.diff}&undoafter=${savedOldid}`;
            } else if (savedOldid) {
                action += savedOldid;
            }
            hint = popupString('undoHint');
            break;
        case 'raw&ctype=text/css':
            hint = popupString('rawHint');
            break;
        case 'revert': {
            const p = pg.current.link ? parseParams(pg.current.link.href) : {};
            action = `edit&autoclick=wpSave&autoimpl=popups&autosummary=${revertSummary(oldid, p['diff'])}`;
            if (p['diff'] === 'prev') {
                action += '&direction=prev';
                revisionString = tprintf('the revision prior to revision %s of %s', oldidData);
            }
            if (getValueOf<boolean>('popupRevertSummaryPrompt')) {
                action += '&autosummaryprompt=true';
            }
            if (getValueOf<boolean>('popupMinorReverts')) {
                action += '&autominor=true';
            }
            break;
        }
        case 'nullEdit':
            action = 'edit&autoclick=wpSave&autoimpl=popups&autosummary=null';
            break;
        case 'historyfeed':
            action = 'history&feed=rss';
            break;
        case 'markpatrolled':
            action = `markpatrolled&rcid=${l.rcid ?? ''}`;
            break;
    }

    if (hint) {
        hint = simplePrintf(hint, [oldid ? revisionString : decodedArticle]);
    } else {
        hint = safeDecodeURI(
            `${l.article.toString()}&action=${action}${oldid ? `&oldid=${oldid}` : ''}`,
        );
    }

    return titledWikiLink({
        article: l.article,
        action,
        text: l.text,
        newWin: l.newWin,
        title: hint,
        oldid,
        noPopup: l.noPopup,
        onclick: l.onclick,
        dataAttributes: l.dataAttributes,
    });
};

export const specialLink = (l: NavlinkTagData): string | null => {
    if (!l.specialpage) {
        return null;
    }
    const formattedNs = mw.config.get('wgFormattedNamespaces') as Record<number, string>;
    const base = `${pg.wiki.titlebase ?? ''}${formattedNs[pg.nsSpecialId] ?? 'Special'}:${l.specialpage}`;
    const sep = l.sep ?? '&target=';
    let article = l.article.urlString({ keepSpaces: l.specialpage === 'Search' });
    let hint = popupString(`${l.specialpage}Hint`);

    if (l.specialpage === 'Log') {
        switch (sep) {
            case '&user=':
                hint = popupString('userLogHint');
                break;
            case '&type=block&page=':
                hint = popupString('blockLogHint');
                break;
            case '&page=':
                hint = popupString('pageLogHint');
                break;
            case '&type=protect&page=':
                hint = popupString('protectLogHint');
                break;
            case '&type=delete&page=':
                hint = popupString('deleteLogHint');
                break;
            default:
                hint = 'Log';
        }
    } else if (l.specialpage === 'PrefixIndex') {
        article += '/';
    }

    hint = hint
        ? simplePrintf(hint, [safeDecodeURI(l.article.toString())])
        : safeDecodeURI(`${l.specialpage}:${l.article.toString()}`);

    return generalNavLink({
        url: `${base}${sep}${article}`,
        title: hint,
        text: l.text,
        newWin: l.newWin,
        noPopup: l.noPopup,
    });
};

const displayUrl = (url: string, newWin?: boolean | null): void => {
    if (newWin) {
        window.open(url);
    } else {
        document.location.href = url;
    }
};

interface HistoryEditEntry {
    oldid: number;
    editor: string;
}

interface HistoryInfo {
    edits: Array<HistoryEditEntry>;
    userName: string | null;
    myLastEdit?: { index: number; oldid: number; previd: number | null };
    firstNewEditor?: { index: number; oldid: number; previd: number | null };
}

const finishProcessHistory = (
    edits: Array<HistoryEditEntry>,
    userName: string | null,
): HistoryInfo => {
    const histInfo: HistoryInfo = { edits, userName };
    for (let i = 0; i < edits.length; ++i) {
        const edit = edits[i]!;
        if (!histInfo.myLastEdit && userName && edit.editor === userName) {
            histInfo.myLastEdit = {
                index: i,
                oldid: edit.oldid,
                previd: i === 0 ? null : (edits[i - 1]?.oldid ?? null),
            };
        }
        if (!histInfo.firstNewEditor && edit.editor !== edits[0]?.editor) {
            histInfo.firstNewEditor = {
                index: i,
                oldid: edit.oldid,
                previd: i === 0 ? null : (edits[i - 1]?.oldid ?? null),
            };
        }
    }
    return histInfo;
};

const processHistory = (download: PopupDownload): HistoryInfo => {
    const jsobj = getJsObj(download.data) as {
        query?: { pages?: Record<string, { revisions?: Array<{ revid: number; user: string }> }> };
    } | null;
    try {
        const revisions = anyChild(jsobj?.query?.pages)?.revisions ?? [];
        const edits = revisions.map(r => ({ oldid: r.revid, editor: r.user }));
        return finishProcessHistory(edits, mw.config.get('wgUserName'));
    } catch {
        return finishProcessHistory([], mw.config.get('wgUserName'));
    }
};

const getHistoryInfo = (wikipage: string, whatNext: (info: HistoryInfo) => void): void => {
    const url = `${pg.wiki.apiwikibase ?? ''}?format=json&formatversion=2&action=query&prop=revisions&titles=${new Title(wikipage).urlString()}&rvlimit=${getValueOf<number>('popupHistoryLimit')}`;
    startDownload(url, pg.idNumber, d => {
        whatNext(processHistory(d));
    });
};

const getLastContrib = (wikipage: string, newWin: boolean): void => {
    getHistoryInfo(wikipage, info => {
        if (!info.edits.length) {
            alert('Popups: an odd thing happened. Please retry.');
            return;
        }
        if (!info.firstNewEditor) {
            alert(
                tprintf('Only found one editor: %s made %s edits', [
                    info.edits[0]?.editor ?? '',
                    String(info.edits.length),
                ]),
            );
            return;
        }
        const newUrl = `${pg.wiki.titlebase ?? ''}${new Title(wikipage).urlString()}&diff=cur&oldid=${info.firstNewEditor.oldid}`;
        displayUrl(newUrl, newWin);
    });
};

const getDiffSinceMyEdit = (wikipage: string, newWin: boolean): void => {
    getHistoryInfo(wikipage, info => {
        if (!info.edits.length) {
            alert('Popups: something fishy happened. Please try again.');
            return;
        }
        const friendlyName = wikipage.split('_').join(' ');
        if (!info.myLastEdit) {
            alert(
                tprintf("Couldn't find an edit by %s\nin the last %s edits to\n%s", [
                    info.userName ?? '',
                    String(getValueOf<number>('popupHistoryLimit')),
                    friendlyName,
                ]),
            );
            return;
        }
        if (info.myLastEdit.index === 0) {
            alert(
                tprintf('%s seems to be the last editor to the page %s', [
                    info.userName ?? '',
                    friendlyName,
                ]),
            );
            return;
        }
        const newUrl = `${pg.wiki.titlebase ?? ''}${new Title(wikipage).urlString()}&diff=cur&oldid=${info.myLastEdit.oldid}`;
        displayUrl(newUrl, newWin);
    });
};

const processAllPopups = (nullify: boolean, banish = false): void => {
    for (const link of pg.current.links) {
        if (!link.navpopup) {
            continue;
        }
        if (nullify || banish) {
            link.navpopup.banish();
        }
        if (nullify) {
            delete link.navpopup;
        }
    }
};

const purgePopups = (): void => {
    processAllPopups(true);
    pg.cache.pages = [];
    pg.option = {};
    abortAllDownloads();
};

const disablePopups = (): void => {
    processAllPopups(false, true);
    disablePopupsHandler?.();
};

const togglePreviews = (): void => {
    processAllPopups(true, true);
    pg.option['simplePopups'] = !pg.option['simplePopups'];
    abortAllDownloads();
};

const modifyWatchlist = (title: string, action: string): void => {
    const api = getMwApiHandler?.();
    if (!api) {
        return;
    }
    const reqData: Record<string, unknown> = {
        action: 'watch',
        formatversion: 2,
        titles: title,
        uselang: mw.config.get('wgUserLanguage'),
    };
    if (action === 'unwatch') {
        reqData['unwatch'] = true;
    }
    const mwTitle = mw.Title.newFromText(title);
    const isTalk = Boolean(
        mwTitle && mwTitle.getNamespaceId() > 0 && mwTitle.getNamespaceId() % 2 === 1,
    );
    const messageName = isTalk
        ? action === 'watch'
            ? 'addedwatchtext-talk'
            : 'removedwatchtext-talk'
        : action === 'watch'
          ? 'addedwatchtext'
          : 'removedwatchtext';

    $.when(
        api.postWithToken('watch', reqData as Record<string, string>),
        api.loadMessagesIfMissing([messageName]),
    ).done(() => {
        mw.notify(mw.message(messageName, title).parseDom());
    });
};

export const dispatchPopupAction = (el: HTMLElement): boolean => {
    const action = el.dataset['popupAction'];
    if (!action) {
        return false;
    }
    switch (action) {
        case 'modifyWatchlist':
            modifyWatchlist(el.dataset['popupTitle'] ?? '', el.dataset['popupMode'] ?? '');
            return true;
        case 'getLastContrib':
            getLastContrib(el.dataset['popupTitle'] ?? '', el.dataset['popupNewwin'] === 'true');
            return true;
        case 'getDiffSinceMyEdit':
            getDiffSinceMyEdit(
                el.dataset['popupTitle'] ?? '',
                el.dataset['popupNewwin'] === 'true',
            );
            return true;
        case 'purgePopups':
            purgePopups();
            return true;
        case 'disablePopups':
            disablePopups();
            return true;
        case 'togglePreviews':
            togglePreviews();
            return true;
        default:
            return false;
    }
};

export const magicWatchLink = (l: NavlinkTagData): string | null =>
    wikiLink({
        ...l,
        dataAttributes: {
            'popup-action': 'modifyWatchlist',
            'popup-title': l.article.toString(true),
            'popup-mode': l.id,
        },
    });

export const magicHistoryLink = (l: NavlinkTagData): string | null => {
    const action = l.id === 'lastContrib' ? 'getLastContrib' : 'getDiffSinceMyEdit';
    const title = popupString(l.id === 'lastContrib' ? 'lastContribHint' : 'sinceMeHint');

    return generalNavLink({
        url: '#',
        newWin: false,
        title,
        text: l.text,
        noPopup: l.noPopup,
        dataAttributes: {
            'popup-action': action,
            'popup-title': l.article.toString(true),
            'popup-newwin': String(Boolean(l.newWin)),
        },
    });
};

export const popupMenuLink = (l: NavlinkTagData): string | null =>
    generalNavLink({
        url: '#',
        newWin: false,
        title: popupString(`${l.id}Hint`),
        text: l.text,
        noPopup: l.noPopup,
        dataAttributes: {
            'popup-action': l.id,
        },
    });

export const redirLink = (redirTarget: Title): string =>
    `<br> ${popupString('Redirects')}${popupString(' to ')}${
        titledWikiLink({
            article: redirTarget,
            action: 'view',
            text: safeDecodeURI(redirTarget.toString()),
            title: popupString('Bypass redirect'),
        }) ?? ''
    }`;

export const arinLink = (l: NavlinkTagData): string | null => {
    if (!l.article.isIpUser() || !pg.wiki.wikimedia) {
        return null;
    }
    const uN = l.article.userName()?.toString() ?? '';
    return generalNavLink({
        url: `https://search.arin.net/rdap/?query=${encodeURIComponent(uN)}`,
        newWin: l.newWin,
        title: tprintf('Look up %s in ARIN whois database', [uN]),
        text: l.text,
        noPopup: 1,
    });
};

export const editCounterLink = (l: NavlinkTagData): string | null => {
    if (!pg.wiki.wikimedia) {
        return null;
    }
    const uN = l.article.userName()?.toString() ?? '';
    const theWiki = (pg.wiki.hostname ?? '').split('.');
    const url = simplePrintf(
        `https://xtools.wmflabs.org/ec?user=$1&project=$2.$3&uselang=${mw.config.get('wgUserLanguage')}`,
        [encodeURIComponent(uN), theWiki[0] ?? '', theWiki[1] ?? ''],
    );
    return generalNavLink({
        url,
        title: tprintf('editCounterLinkHint', [uN]),
        newWin: l.newWin,
        text: l.text,
        noPopup: 1,
    });
};

export const globalSearchLink = (l: NavlinkTagData): string | null =>
    generalNavLink({
        url: `https://global-search.toolforge.org/?uselang=${mw.config.get('wgUserLanguage')}&q=${l.article.urlString({ keepSpaces: true })}`,
        newWin: l.newWin,
        title: tprintf('globalSearchHint', [safeDecodeURI(l.article.toString())]),
        text: l.text,
        noPopup: 1,
    });

export const googleLink = (l: NavlinkTagData): string | null =>
    generalNavLink({
        url: `https://www.google.com/search?q=%22${l.article.urlString({ keepSpaces: true })}%22`,
        newWin: l.newWin,
        title: tprintf('googleSearchHint', [safeDecodeURI(l.article.toString())]),
        text: l.text,
        noPopup: 1,
    });

export const editorListLink = (l: NavlinkTagData): string | null => {
    const article = l.article.articleFromTalkPage() ?? l.article;
    const url = `https://xtools.wmflabs.org/articleinfo/${encodeURI(pg.wiki.hostname ?? '')}/${article.urlString()}?uselang=${mw.config.get('wgUserLanguage')}`;
    return generalNavLink({
        url,
        title: tprintf('editorListHint', [article.toString()]),
        newWin: l.newWin,
        text: l.text,
        noPopup: 1,
    });
};
