import { log } from './debug';
import { type Downloader, fakeDownload, startDownload } from './downloader';
import type { Navpopup } from './navpopup';
import { pg } from './state';
import type { PopupDownload } from './types';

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
    owner: Navpopup,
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
    owner: Navpopup,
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
        owner.addDownload(d);
        d.owner = owner;
    }
};
