import { log } from './debug';
import { getPageWithCaching } from './getpage';
import { popTipsSoonFn } from './htmloutput';
import type { Navpopup } from './navpopup';
import { getValueOf } from './options';
import { pg } from './state';
import { popupString } from './strings';
import { isValidImageName } from './titles';
import type { Title } from './titles';
import { anyChild, getJsObj, parenSplit, upcaseFirst } from './tools';
import type { PopupDownload } from './types';

export type PendingTaskFn = (navpop: Navpopup) => void;
let pendingTaskHandler: PendingTaskFn | null = null;

export const registerPendingTaskForImages = (fn: PendingTaskFn): void => {
    pendingTaskHandler = fn;
};

interface ImageInfoEntry {
    thumburl?: string;
    url: string;
    mime: string;
    descriptionurl: string;
}

interface ImageQueryPage {
    imageinfo?: Array<ImageInfoEntry>;
}

const toggleSize = function (this: GlobalEventHandlers): void {
    const imgContainer = this as unknown as HTMLElement;
    const img = imgContainer.firstChild;
    if (!(img instanceof HTMLImageElement)) {
        return;
    }
    img.style.width = !img.style.width ? '100%' : '';
};

export const popupsInsertImage = (id: number, _navpop: Navpopup, download: PopupDownload): void => {
    log('popupsInsertImage');
    let imageinfo: ImageInfoEntry | undefined;
    try {
        const jsObj = getJsObj(download.data) as {
            query?: { pages?: Record<string, ImageQueryPage> };
        } | null;
        const imagepage = anyChild(jsObj?.query?.pages);
        imageinfo = imagepage?.imageinfo?.[0];
    } catch {
        log('popupsInsertImage failed');
        return;
    }
    if (!imageinfo) {
        return;
    }

    const popupImage = document.getElementById(`popupImg${id}`);
    if (!(popupImage instanceof HTMLImageElement)) {
        return;
    }

    popupImage.width = getValueOf<number>('popupImageSize');
    popupImage.style.display = 'inline';

    if (imageinfo.thumburl) {
        popupImage.src = imageinfo.thumburl;
    } else if (imageinfo.mime.startsWith('image')) {
        popupImage.src = imageinfo.url;
    }

    const a = document.getElementById(`popupImageLink${id}`);
    if (!(a instanceof HTMLAnchorElement)) {
        return;
    }

    const thumbAction = getValueOf<string>('popupThumbAction');
    if (
        thumbAction === 'imagepage' &&
        (pg.current as { article?: Title }).article?.namespaceId() !== pg.nsImageId
    ) {
        a.href = imageinfo.descriptionurl;
        popTipsSoonFn(`popupImage${id}`)();
        return;
    }

    switch (thumbAction) {
        case 'imagepage':
        case 'sizetoggle':
            a.onclick = toggleSize;
            a.title = popupString('Toggle image size');
            return;
        case 'linkfull':
            a.href = imageinfo.url;
            a.title = popupString('Open full-size image');
            return;
    }
};

export const loadImage = (image: Title, navpop: Navpopup): void => {
    if (!getValueOf<boolean>('popupImages') || !isValidImageName(image.toString())) {
        return;
    }

    const art = image.urlString();
    const url = `${pg.wiki.apiwikibase ?? ''}?format=json&formatversion=2&action=query&prop=imageinfo&iiprop=url|mime&iiurlwidth=${getValueOf<number>('popupImageSizeLarge')}&titles=${art}`;

    pendingTaskHandler?.(navpop);
    const go = (): boolean => {
        getPageWithCaching(
            url,
            d => {
                popupsInsertImage(navpop.idNumber, navpop, d);
            },
            navpop,
        );
        return true;
    };

    if (navpop.visible || !getValueOf<boolean>('popupLazyDownloads')) {
        go();
    } else {
        navpop.addHook(go, 'unhide', 'after', 'DOWNLOAD_IMAGE_QUERY_DATA');
    }
};

const removeMatchesUnless = (str: string, re1: RegExp, parencount: number, re2: RegExp): string => {
    const split = parenSplit(str, re1);
    const c = parencount + 1;
    for (let i = 0; i < split.length; ++i) {
        const part = split[i] ?? '';
        if (i % c === 0 || re2.test(part)) {
            continue;
        }
        split[i] = '';
    }
    return split.join('');
};

export const getValidImageFromWikiText = (wikiText: string): string | null => {
    const imageRe = pg.re.image;
    if (!imageRe) {
        return null;
    }
    let matched: string | null = null;
    const t = removeMatchesUnless(wikiText, /(<!--[\s\S]*?-->)/, 1, /^<!--[^[]*popup/i);

    let match: RegExpExecArray | null;
    while ((match = imageRe.exec(t))) {
        const m = match[2] || match[6];
        if (m && isValidImageName(m)) {
            matched = m;
            break;
        }
    }
    imageRe.lastIndex = 0;
    if (!matched) {
        return null;
    }
    const formattedNs = mw.config.get('wgFormattedNamespaces') as Record<number, string>;
    return `${formattedNs[pg.nsImageId] ?? 'File'}:${upcaseFirst(matched)}`;
};
