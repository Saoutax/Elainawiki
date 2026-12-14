import { pg } from './state';
import type { NavpopupLike, PopupDownload, PopupTitle } from './types';

export class Downloader implements PopupDownload {
    http: XMLHttpRequest | null =
        typeof XMLHttpRequest !== 'undefined' ? new XMLHttpRequest() : null;
    url: string;
    id: number | null = null;
    lastModified: Date | null = null;
    onComplete: (d: PopupDownload) => void = () => {};
    onError?: (d: PopupDownload) => void;
    data = '';
    status = 0;
    aborted = false;
    method = 'GET';
    async = true;
    owner?: {
        article?: PopupTitle;
        navpopup?: NavpopupLike;
    };

    constructor(url = '') {
        this.url = url;
    }

    send(body: Document | XMLHttpRequestBodyInit | null = null): void {
        this.http?.send(body);
    }

    abort(): void {
        this.aborted = true;
        this.http?.abort();
    }

    getData(): string {
        return this.http?.responseText ?? '';
    }

    setTarget(): void {
        if (!this.http) {
            return;
        }
        this.http.open(this.method, this.url, this.async);
        if (pg.api.userAgent) {
            this.http.setRequestHeader('Api-User-Agent', pg.api.userAgent);
        }
    }

    getReadyState(): number | null {
        return this.http ? this.http.readyState : null;
    }

    start(): void {
        if (!this.http) {
            return;
        }
        if (this.id !== null) {
            downloadsInProgress.set(this.id, this);
        }
        this.http.send(null);
    }

    getLastModifiedDate(): Date | null {
        if (!this.http) {
            return null;
        }
        try {
            const lastmod = this.http.getResponseHeader('Last-Modified');
            return lastmod ? new Date(lastmod) : null;
        } catch {
            return null;
        }
    }

    setCallback(fn: () => void): void {
        if (this.http) {
            this.http.onreadystatechange = fn;
        }
    }

    getStatus(): number {
        return this.http ? this.http.status : 0;
    }
}

export const downloadsInProgress: Map<number, Downloader> = new Map();

export const newDownload = (
    url: string,
    id: number | null,
    callback: (d: PopupDownload) => void,
    onFailure:
        | number
        | ((
              d: PopupDownload,
              url: string,
              id: number | null,
              cb: (d: PopupDownload) => void,
          ) => void) = 2,
): Downloader | null => {
    const d = new Downloader(url);
    if (!d.http) {
        return null;
    }
    d.id = id;
    d.onComplete = callback;
    d.setTarget();

    d.setCallback(() => {
        if (d.getReadyState() !== 4) {
            return;
        }
        if (d.id !== null) {
            downloadsInProgress.delete(d.id);
        }
        try {
            d.status = d.getStatus();
            if (d.status === 200) {
                d.data = d.getData();
                d.lastModified = d.getLastModifiedDate();
                callback(d);
            } else if (typeof onFailure === 'number' && onFailure > 0) {
                newDownload(url, id, callback, onFailure - 1);
            } else if (typeof onFailure === 'function') {
                onFailure(d, url, id, callback);
            }
        } catch {
            /* ignore */
        }
    });

    return d;
};

export const fakeDownload = (
    url: string,
    id: number | null,
    callback: (d: PopupDownload) => void,
    data: string,
    lastModified: Date | null,
    owner?: PopupDownload['owner'],
): void => {
    const d = new Downloader(url);
    d.id = id;
    d.data = data;
    d.lastModified = lastModified;
    d.status = 200;
    d.onComplete = callback;
    if (owner) {
        d.owner = owner;
    }
    callback(d);
};

export const startDownload = (
    url: string,
    id: number | null,
    callback: (d: PopupDownload) => void,
): Downloader | null => {
    const d = newDownload(url, id, callback);
    if (!d) {
        return null;
    }
    d.start();
    return d;
};

export const abortAllDownloads = (): void => {
    for (const [id, d] of downloadsInProgress.entries()) {
        try {
            d.aborted = true;
            d.abort();
        } catch {
            /* ignore */
        } finally {
            downloadsInProgress.delete(id);
        }
    }
};
