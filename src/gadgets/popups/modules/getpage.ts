import { log } from './debug';
import { fakeDownload, startDownload } from './downloader';
import type { Downloader } from './downloader';
import { pg } from './state';
import type { NavpopupLike, PopupDownload, PopupTitle } from './types';

export interface PageDownloadOwner {
    idNumber: number;
    article?: PopupTitle;
    navpopup?: NavpopupLike;
    addDownload?: (d: Downloader) => void;
}

export const findInPageCache = (url: string): number =>
    pg.cache.pages.findIndex(page => page.url === url);

export const addPageToCache = (download: PopupDownload): number => {
    log(`addPageToCache ${download.url}`);
    return pg.cache.pages.push({
        url: download.url,
        data: download.data,
        lastModified: download.lastModified,
    });
};

export const getPage = (
    url: string,
    onComplete: (d: PopupDownload) => void,
    owner: PageDownloadOwner,
): Downloader | null => {
    log('getPage');
    return startDownload(url, owner.idNumber, d => {
        if (!d.aborted) {
            addPageToCache(d);
            onComplete(d);
        }
    });
};

export const getPageWithCaching = (
    url: string,
    onComplete: (d: PopupDownload) => void,
    owner: PageDownloadOwner,
): void => {
    log(`getPageWithCaching, url=${url}`);
    const idx = findInPageCache(url);
    const cached = idx > -1 ? pg.cache.pages[idx] : undefined;
    if (cached) {
        fakeDownload(url, owner.idNumber, onComplete, cached.data, cached.lastModified, owner);
        return;
    }
    const d = getPage(url, onComplete, owner);
    if (d) {
        owner.addDownload?.(d);
        d.owner = owner;
    }
};
