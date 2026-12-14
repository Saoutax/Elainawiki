import { log } from './debug';
import { loadDiff } from './diffpreview';
import { abortAllDownloads } from './downloader';
import {
    fillEmptySpans,
    popupHTML,
    registerSetupTooltips,
    setPopupHTML,
    setPopupTrailer,
} from './htmloutput';
import { getValidImageFromWikiText, loadImage, registerPendingTaskForImages } from './images';
import { redirLink } from './links';
import { checkPopupPosition, posCheckerHook, restoreTitle } from './mouseout';
import { Navpopup } from './navpopup';
import { getValueOf, newOption } from './options';
import { getPageInfo } from './pageinfo';
import { Previewmaker } from './preview';
import { loadAPIPreview } from './querypreview';
import { pg } from './state';
import { popupString } from './strings';
import { anchorContainsImage, isPopupLink, parseParams, Title } from './titles';
import { entify, joinPath, literalizeRegex } from './tools';
import type { PopupAnchorElement, PopupDownload } from './types';

const initializedContainers = new WeakSet<HTMLElement | Document>();

const defaultPopupsContainer = (): HTMLElement | Document => {
    if (getValueOf<boolean>('popupOnlyArticleLinks')) {
        return (
            document.querySelector<HTMLElement>('.skin-vector-2022 .vector-body') ??
            document.getElementById('mw_content') ??
            document.getElementById('content') ??
            document.getElementById('article') ??
            document
        );
    }
    return document;
};

const removeModifierKeyHandler = (a: PopupAnchorElement): void => {
    if (a.modifierKeyHandler) {
        document.removeEventListener('keydown', a.modifierKeyHandler, false);
        document.removeEventListener('keyup', a.modifierKeyHandler, false);
    }
};

const removeTitle = (a: PopupAnchorElement): void => {
    a.originalTitle ??= a.title;
    a.title = '';
};

const modifierPressed = (evt?: Event): boolean => {
    const mod = getValueOf<string | false>('popupModifier');
    if (!mod || !(evt instanceof KeyboardEvent || evt instanceof MouseEvent)) {
        return false;
    }
    switch (mod.toLowerCase()) {
        case 'ctrl':
            return evt.ctrlKey;
        case 'shift':
            return evt.shiftKey;
        case 'alt':
            return evt.altKey;
        case 'meta':
            return evt.metaKey;
        default:
            return false;
    }
};

const isCorrectModifier = (evt?: Event): boolean => {
    if (!getValueOf<string | false>('popupModifier')) {
        return true;
    }
    const action = getValueOf<string>('popupModifierAction');
    return (
        (action === 'enable' && modifierPressed(evt)) ||
        (action === 'disable' && !modifierPressed(evt))
    );
};

const debugData = (navpopup: Navpopup): void => {
    if (getValueOf<boolean>('popupDebugging') && navpopup.idNumber) {
        setPopupHTML(
            `idNumber=${navpopup.idNumber}, pending=${navpopup.pending}`,
            'popupError',
            navpopup.idNumber,
        );
    }
};

export const pendingNavpopTask = (navpop: Navpopup): void => {
    ++navpop.pending;
    debugData(navpop);
};

export const completedNavpopTask = (navpop: Navpopup): void => {
    if (navpop.pending > 0) {
        --navpop.pending;
    }
    debugData(navpop);
};

const newNavpopup = (a: PopupAnchorElement, article: Title): Navpopup => {
    const navpopup = new Navpopup();
    navpopup.fuzz = 5;
    navpopup.delay = getValueOf<number>('popupDelay') * 1000;
    navpopup.idNumber = ++pg.idNumber;
    navpopup.parentAnchor = a;
    navpopup.article = article;

    const popupMaxWidth = getValueOf<number>('popupMaxWidth');
    if (typeof popupMaxWidth === 'number') {
        navpopup.addHook(
            () => {
                navpopup.mainDiv.style.maxWidth = `${popupMaxWidth}px`;
                navpopup.maxWidth = popupMaxWidth;
            },
            'unhide',
            'before',
        );
    }
    return navpopup;
};

const shouldShowNonSimple = (a: PopupAnchorElement): boolean =>
    !getValueOf<boolean>('simplePopups') || Boolean(a.simpleNoMore);

const shouldShow = (a: PopupAnchorElement, option: string): boolean => {
    if (shouldShowNonSimple(a)) {
        return getValueOf<boolean>(option);
    }
    return Boolean(Reflect.get(window, option));
};

const footnoteTarget = (a: PopupAnchorElement): HTMLElement | null => {
    const aTitle = Title.fromAnchor(a);
    const anch = aTitle.anchor;
    if (!/^(cite_note-|_note-|endnote)/.test(anch)) {
        return null;
    }
    const lTitle = Title.fromURL(location.href);
    if (lTitle.toString(true) !== aTitle.toString(true)) {
        return null;
    }
    let el: Node | null = document.getElementById(anch);
    while (el) {
        const nt = el.nodeName.toLowerCase();
        if (nt === 'li' && el instanceof HTMLElement) {
            return el;
        }
        if (nt === 'body') {
            return null;
        }
        el = el.parentNode;
    }
    return null;
};

const anchorize = (d: string, anch: string): string => {
    if (!anch) {
        return d;
    }
    const anchRe = new RegExp(`(?:=+\\s*${literalizeRegex(anch).replace(/[_ ]/g, '[_ ]')}\\s*=+)`);
    const match = d.match(anchRe);
    if (match?.[0]) {
        return d.slice(d.indexOf(match[0]));
    }
    const lines = d.split('\n');
    for (let i = 0; i < lines.length; ++i) {
        const cleaned = (lines[i] ?? '')
            .replace(/[[]{2}([^|\]]*?[|])?(.*?)[\]]{2}/g, '$2')
            .replace(/'''([^'])/g, '$1')
            .replace(/''([^'])/g, '$1');
        if (anchRe.test(cleaned)) {
            return d
                .split('\n')
                .slice(i)
                .join('\n')
                .replace(/^[^=]*/, '');
        }
    }
    return d;
};

const insertArticlePreview = (download: PopupDownload, art: Title, navpop: Navpopup): void => {
    if (art.namespaceId() === pg.nsTemplateId && getValueOf<boolean>('popupPreviewRawTemplates')) {
        const h = `<hr /><span style="font-family: monospace;">${entify(download.data).split('\\n').join('<br />\\n')}</span>`;
        setPopupHTML(h, 'popupPreview', navpop.idNumber);
    } else {
        const d = anchorize(download.data, art.anchorString());
        const urlBase = joinPath([pg.wiki.articlebase ?? '', art.urlString()]);
        new Previewmaker(d, urlBase, navpop).showPreview();
    }
};

const insertPreviewNow = (download: PopupDownload): void => {
    const navpop = download.owner;
    if (!navpop) {
        return;
    }
    const wikiText = download.data;
    const art = navpop.redirTarget ?? navpop.originalArticle;
    if (!art) {
        return;
    }

    if (getValueOf<boolean>('popupSummaryData')) {
        setPopupTrailer(getPageInfo(wikiText, download), navpop.idNumber);
    }

    const imagePage =
        art.namespaceId() === pg.nsImageId ? art.toString() : getValidImageFromWikiText(wikiText);
    if (imagePage) {
        loadImage(Title.fromWikiText(imagePage), navpop);
    }

    if (getValueOf<boolean>('popupPreviews')) {
        insertArticlePreview(download, art, navpop);
    }
};

const loadPreview = (article: Title, oldid: string | null, navpop: Navpopup): void => {
    if (!navpop.redir) {
        navpop.originalArticle = article;
    }
    loadAPIPreview('revision', article, navpop, oldid);
};

const loadPreviewFromRedir = (redirMatch: RegExpExecArray, navpop: Navpopup): void => {
    const target = Title.fromWikiText(redirMatch[2] ?? '');
    if (navpop.article?.anchor) {
        target.anchor = navpop.article.anchor;
    }
    navpop.redir = (navpop.redir ?? 0) + 1;
    navpop.redirTarget = target;
    setPopupHTML(redirLink(target), 'popupWarnRedir', navpop.idNumber);
    navpop.article = target;
    fillEmptySpans({ redir: true, redirTarget: target, navpopup: navpop });
    loadPreview(target, null, navpop);
};

export const insertPreview = (download: PopupDownload): void => {
    const navpop = download.owner;
    if (!navpop) {
        return;
    }
    const redirMatch = pg.re.redirect?.exec(download.data);
    if (navpop.redir === 0 && redirMatch) {
        loadPreviewFromRedir(redirMatch, navpop);
        return;
    }

    if (navpop.visible || !getValueOf<boolean>('popupLazyPreviews')) {
        insertPreviewNow(download);
    } else {
        const id = navpop.redir ? 'PREVIEW_REDIR_HOOK' : 'PREVIEW_HOOK';
        navpop.addHook(
            () => {
                insertPreviewNow(download);
                return true;
            },
            'unhide',
            'after',
            id,
        );
    }
};

const nonsimplePopupContent = (a: PopupAnchorElement, article: Title): void => {
    const navpop = a.navpopup;
    if (!navpop) {
        return;
    }
    const params = parseParams(a.href);
    const oldid = params.oldid ?? null;
    const diff = shouldShow(a, 'popupPreviewDiffs') ? (params.diff ?? null) : null;
    const history = shouldShow(a, 'popupPreviewHistory') ? params.action === 'history' : false;

    navpop.pending = 0;
    const referenceElement = footnoteTarget(a);
    if (referenceElement) {
        setPopupHTML(`<hr />${referenceElement.innerHTML}`, 'popupPreview', navpop.idNumber);
    } else if (diff) {
        loadDiff(article, oldid, diff, navpop);
    } else if (history) {
        loadAPIPreview('history', article, navpop);
    } else if (shouldShowNonSimple(a) && pg.re.contribs?.test(a.href)) {
        loadAPIPreview('contribs', article, navpop);
    } else if (shouldShowNonSimple(a) && pg.re.backlinks?.test(a.href)) {
        loadAPIPreview('backlinks', article, navpop);
    } else if (
        article.namespaceId() === pg.nsImageId &&
        (shouldShow(a, 'imagePopupsForImages') || !anchorContainsImage(a))
    ) {
        loadAPIPreview('imagepagepreview', article, navpop);
        loadImage(article, navpop);
    } else {
        if (article.namespaceId() === pg.nsCategoryId && shouldShow(a, 'popupCategoryMembers')) {
            loadAPIPreview('category', article, navpop);
        } else if (
            (article.namespaceId() === pg.nsUserId || article.namespaceId() === pg.nsUsertalkId) &&
            shouldShow(a, 'popupUserInfo')
        ) {
            loadAPIPreview('userinfo', article, navpop);
        }
        if (shouldShowNonSimple(a)) {
            navpop.redir = 0;
            loadPreview(article, oldid, navpop);
        }
    }
};

const simplePopupContent = (a: PopupAnchorElement): void => {
    const navpop = a.navpopup;
    if (!navpop) {
        return;
    }
    navpop.hasPopupMenu = false;
    navpop.setInnerHTML(popupHTML({ navpopup: navpop }));
    fillEmptySpans({ navpopup: navpop });

    if (getValueOf<boolean>('popupDraggable')) {
        const rawHandle = getValueOf<string | false>('popupDragHandle');
        const dragHandle =
            rawHandle && rawHandle !== 'all' ? `${rawHandle}${navpop.idNumber}` : false;
        setTimeout(() => {
            navpop.makeDraggable(dragHandle);
        }, 150);
    }
};

const mouseOverWikiLink2 = (a: PopupAnchorElement, evt?: Event): void => {
    if (!isCorrectModifier(evt)) {
        return;
    }
    if (getValueOf<boolean>('removeTitles')) {
        removeTitle(a);
    }
    if (a === pg.current.link && a.navpopup?.isVisible()) {
        return;
    }
    pg.current.link = a;

    if (getValueOf<boolean>('simplePopups') && !pg.option.popupStructure) {
        newOption('popupStructure', 'original');
    }

    const article = new Title().fromAnchor(a);
    pg.current.article = article;

    if (!a.navpopup) {
        const np = newNavpopup(a, article);
        a.navpopup = np;
        pg.current.links.push(a);
    }

    const navpop = a.navpopup;
    if (navpop.pending !== 0) {
        simplePopupContent(a);
    }
    navpop.showSoonIfStable(navpop.delay ?? 500);

    if (pg.timer.checkPopupPosition) {
        clearInterval(pg.timer.checkPopupPosition);
    }
    pg.timer.checkPopupPosition = setInterval(checkPopupPosition, 600);

    if (
        getValueOf<boolean>('simplePopups') &&
        getValueOf<boolean>('popupPreviewButton') &&
        !a.simpleNoMore
    ) {
        const d = document.createElement('div');
        d.className = 'popupPreviewButtonDiv';
        const s = document.createElement('span');
        d.append(s);
        s.className = 'popupPreviewButton';
        const btnEvent = getValueOf<string>('popupPreviewButtonEvent') || 'click';
        s.addEventListener(btnEvent, () => {
            a.simpleNoMore = true;
            d.style.display = 'none';
            nonsimplePopupContent(a, article);
        });
        s.innerHTML = popupString('show preview');
        setPopupHTML(d, 'popupPreview', navpop.idNumber);
    }

    if (navpop.pending !== 0) {
        nonsimplePopupContent(a, article);
    }
};

const mouseOverWikiLink = (evt: MouseEvent): void => {
    const a: PopupAnchorElement | null =
        evt.currentTarget instanceof HTMLAnchorElement ? evt.currentTarget : null;
    if (!a) {
        return;
    }
    if (getValueOf<string | false>('popupModifier')) {
        const action = getValueOf<string>('popupModifierAction');
        const key = action === 'disable' ? 'keyup' : 'keydown';
        a.modifierKeyHandler = (kbEvt: KeyboardEvent) => {
            mouseOverWikiLink2(a, kbEvt);
        };
        document.addEventListener(key, a.modifierKeyHandler, false);
    }
    mouseOverWikiLink2(a, evt);
};

const mouseOutWikiLink = (evt: MouseEvent): void => {
    const a: PopupAnchorElement | null =
        evt.currentTarget instanceof HTMLAnchorElement ? evt.currentTarget : null;
    if (!a) {
        return;
    }
    removeModifierKeyHandler(a);
    const navpop = a.navpopup;
    if (!navpop) {
        return;
    }
    if (!navpop.isVisible()) {
        navpop.banish();
        return;
    }
    restoreTitle(a);
    Navpopup.tracker.addHook(posCheckerHook(navpop));
};

const killPopup = (evt: MouseEvent): void => {
    const a: PopupAnchorElement | null =
        evt.currentTarget instanceof HTMLAnchorElement ? evt.currentTarget : null;
    if (a) {
        removeModifierKeyHandler(a);
    }
    pg.current.link?.navpopup?.banish();
    pg.current.link = null;
    abortAllDownloads();
    if (pg.timer.checkPopupPosition) {
        clearInterval(pg.timer.checkPopupPosition);
        pg.timer.checkPopupPosition = null;
    }
};

const addTooltip = (a: PopupAnchorElement, popData?: { owner?: Navpopup }): void => {
    if (!isPopupLink(a)) {
        return;
    }
    a.addEventListener('mouseover', mouseOverWikiLink);
    a.addEventListener('mouseout', mouseOutWikiLink);
    a.addEventListener('mousedown', killPopup);
    a.hasPopup = true;
    if (popData) {
        a.popData = popData;
    }
};

const removeTooltip = (a: PopupAnchorElement): void => {
    if (!a.hasPopup) {
        return;
    }
    a.removeEventListener('mouseover', mouseOverWikiLink);
    a.removeEventListener('mouseout', mouseOutWikiLink);
    a.removeEventListener('mousedown', killPopup);
    if (a.originalTitle) {
        a.title = a.originalTitle;
    }
    a.hasPopup = false;
};

const rmTocTooltips = (): void => {
    const toc = document.getElementById('toc');
    if (!toc) {
        return;
    }
    for (const a of Array.from(toc.getElementsByTagName('a'))) {
        removeTooltip(a);
    }
};

const setupTooltipsLoop = (
    anchors: HTMLCollectionOf<HTMLAnchorElement>,
    begin: number,
    howmany: number,
    sleep: number,
    remove?: boolean,
    popData?: { owner?: Navpopup },
): void => {
    const finish = begin + howmany;
    const loopend = Math.min(finish, anchors.length);
    let j = loopend - begin;
    const doTooltip = remove ? removeTooltip : addTooltip;

    if (j > 0) {
        do {
            const a = anchors[loopend - j];
            if (a?.href) {
                doTooltip(a, popData);
            }
        } while (--j);
    }

    if (finish < anchors.length) {
        setTimeout(() => {
            setupTooltipsLoop(anchors, finish, howmany, sleep, remove, popData);
        }, sleep);
    } else {
        if (!remove && !getValueOf<boolean>('popupTocLinks')) {
            rmTocTooltips();
        }
        pg.flag.finishedLoading = true;
    }
};

export const setupTooltips = (
    container: HTMLElement | Document | null,
    remove?: boolean,
    force?: boolean,
    popData?: { owner?: Navpopup },
): void => {
    const target = container ?? defaultPopupsContainer();
    if (!remove && !force && initializedContainers.has(target)) {
        return;
    }
    if (remove) {
        initializedContainers.delete(target);
    } else {
        initializedContainers.add(target);
    }

    log(`setupTooltips, remove=${Boolean(remove)}`);
    const anchors = target.getElementsByTagName('a');
    setupTooltipsLoop(anchors, 0, 250, 100, remove, popData);
};

registerSetupTooltips(setupTooltips);
registerPendingTaskForImages(pendingNavpopTask);
