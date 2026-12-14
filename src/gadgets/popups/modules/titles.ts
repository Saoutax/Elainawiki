import { getValueOf } from './options';
import { pg } from './state';
import { parenSplit } from './tools';

export interface UrlStringOptions {
    omitAnchor?: boolean;
    keepSpaces?: boolean;
}

export const myDecodeURI = (str: string): string => {
    let ret: string;
    try {
        ret = decodeURI(str.toString());
    } catch {
        return str;
    }
    for (const { from, to } of pg.misc.decodeExtras ?? []) {
        ret = ret.split(from).join(to);
    }
    return ret;
};

export const safeDecodeURI = (str: string): string => myDecodeURI(str) || str;

export class Title {
    value: string | null = null;
    anchor = '';

    constructor(val?: string | null) {
        this.setUtf(val ?? '');
    }

    static fromURL(h: string): Title {
        return new Title().fromURL(h);
    }

    static fromAnchor(a: HTMLAnchorElement | null): Title {
        return new Title().fromAnchor(a);
    }

    static fromWikiText(txt: string): Title {
        return new Title().fromWikiText(txt);
    }

    toString(omitAnchor = false): string {
        return `${this.value ?? ''}${!omitAnchor && this.anchor ? `#${this.anchorString()}` : ''}`;
    }

    anchorString(): string {
        if (!this.anchor) {
            return '';
        }
        const split = parenSplit(this.anchor, /((?:[.][0-9A-F]{2})+)/);
        for (let j = 1; j < split.length; j += 2) {
            let value = (split[j] ?? '').split('.').join('%');
            try {
                value = decodeURIComponent(value);
            } catch {
                /* ignore */
            }
            split[j] = value.split('_').join(' ');
        }
        return split.join('');
    }

    urlAnchor(): string {
        const split = parenSplit(this.anchor, /((?:[%][0-9A-F]{2})+)/);
        for (let j = 1; j < split.length; j += 2) {
            split[j] = (split[j] ?? '').split('%').join('.');
        }
        return split.join('');
    }

    anchorFromUtf(str: string): void {
        this.anchor = encodeURIComponent(str.split(' ').join('_'))
            .split('%3A')
            .join(':')
            .split("'")
            .join('%27')
            .split('%')
            .join('.');
    }

    fromURL(h: string): this {
        if (typeof h !== 'string') {
            this.value = null;
            return this;
        }

        const splitted = h.split('?');
        splitted[0] = (splitted[0] ?? '').split('&').join('%26');
        const normalized = splitted.join('?');

        const formattedNs = mw.config.get('wgFormattedNamespaces') as Record<number, string>;

        const contribs = pg.re.contribs?.exec(normalized);
        if (contribs) {
            let target = contribs[3] ?? '';
            if (contribs[1] === 'title=') {
                target = target.split('+').join(' ');
            }
            const u = new Title(target);
            this.setUtf(
                this.decodeNasties(`${formattedNs[pg.nsUserId] ?? 'User'}:${u.stripNamespace()}`),
            );
            return this;
        }

        const email = pg.re.email?.exec(normalized);
        if (email) {
            this.setUtf(
                this.decodeNasties(
                    `${formattedNs[pg.nsUserId] ?? 'User'}:${new Title(email[3] ?? '').stripNamespace()}`,
                ),
            );
            return this;
        }

        const backlinks = pg.re.backlinks?.exec(normalized);
        if (backlinks) {
            this.setUtf(this.decodeNasties(new Title(backlinks[3] ?? '').toString()));
            return this;
        }

        const specialdiff = pg.re.specialdiff?.exec(normalized);
        if (specialdiff) {
            this.setUtf(
                this.decodeNasties(
                    new Title(`${formattedNs[pg.nsSpecialId] ?? 'Special'}:Diff`).toString(),
                ),
            );
            return this;
        }

        const m = pg.re.main?.exec(normalized);
        if (!m) {
            this.value = null;
        } else {
            const fromBotInterface = /[?](.+[&])?title=/.test(normalized);
            let titlePart = m[2] ?? '';
            if (fromBotInterface) {
                titlePart = titlePart.split('+').join('_');
            }
            const extracted = titlePart + (m[3] ? `#${m[3]}` : '');
            this.setUtf(this.decodeNasties(extracted));
        }
        return this;
    }

    decodeNasties(txt: string): string {
        try {
            return decodeURI(this.decodeEscapes(txt)).replace(/[_ ]*$/, '');
        } catch {
            return txt;
        }
    }

    decodeEscapes(txt: string): string {
        const split = parenSplit(txt, /((?:[%][0-9A-Fa-f]{2})+)/);
        if (split.length === 1) {
            return (split[0] ?? '').replace(/%(?![0-9a-fA-F][0-9a-fA-F])/g, '%25');
        }
        for (let i = 1; i < split.length; i += 2) {
            split[i] = decodeURIComponent(split[i] ?? '');
        }
        return split.join('');
    }

    fromAnchor(a: HTMLAnchorElement | null): this {
        if (!a) {
            this.value = null;
            return this;
        }
        return this.fromURL(a.href);
    }

    fromWikiText(txt: string): this {
        this.setUtf(myDecodeURI(txt));
        return this;
    }

    hintValue(): string {
        return this.value ? safeDecodeURI(this.value) : '';
    }

    toUserName(withNs = false): void {
        const nsId = this.namespaceId();
        if (nsId !== pg.nsUserId && nsId !== pg.nsUsertalkId) {
            this.value = null;
            return;
        }
        const formattedNs = mw.config.get('wgFormattedNamespaces') as Record<number, string>;
        const prefix = withNs ? `${formattedNs[pg.nsUserId] ?? 'User'}:` : '';
        this.value = `${prefix}${this.stripNamespace().split('/')[0] ?? ''}`;
    }

    userName(withNs = false): Title | null {
        const t = new Title(this.value);
        t.toUserName(withNs);
        return t.value ? t : null;
    }

    toTalkPage(): string | null {
        if (this.value === null) {
            return null;
        }
        const namespaceId = this.namespaceId();
        if (namespaceId >= 0 && namespaceId % 2 === 0) {
            const formattedNs = mw.config.get('wgFormattedNamespaces') as Record<number, string>;
            const localized = formattedNs[namespaceId + 1];
            if (typeof localized !== 'undefined') {
                this.value =
                    localized === ''
                        ? this.stripNamespace()
                        : `${localized.split(' ').join('_')}:${this.stripNamespace()}`;
                return this.value;
            }
        }
        this.value = null;
        return null;
    }

    namespace(): string {
        const formattedNs = mw.config.get('wgFormattedNamespaces') as Record<number, string>;
        return formattedNs[this.namespaceId()] ?? '';
    }

    namespaceId(): number {
        const val = this.value ?? '';
        const n = val.indexOf(':');
        if (n < 0) {
            return 0;
        }
        const nsIds = mw.config.get('wgNamespaceIds') as Record<string, number>;
        const namespaceId = nsIds[val.substring(0, n).split(' ').join('_').toLowerCase()];
        return typeof namespaceId === 'undefined' ? 0 : namespaceId;
    }

    talkPage(): Title | null {
        const t = new Title(this.value);
        t.toTalkPage();
        return t.value ? t : null;
    }

    isTalkPage(): boolean {
        return this.talkPage() === null;
    }

    toArticleFromTalkPage(): string | null {
        if (this.value === null) {
            return null;
        }
        const namespaceId = this.namespaceId();
        if (namespaceId >= 0 && namespaceId % 2 === 1) {
            const formattedNs = mw.config.get('wgFormattedNamespaces') as Record<number, string>;
            const localized = formattedNs[namespaceId - 1];
            if (typeof localized !== 'undefined') {
                this.value =
                    localized === ''
                        ? this.stripNamespace()
                        : `${localized.split(' ').join('_')}:${this.stripNamespace()}`;
                return this.value;
            }
        }
        this.value = null;
        return null;
    }

    articleFromTalkPage(): Title | null {
        const t = new Title(this.value);
        t.toArticleFromTalkPage();
        return t.value ? t : null;
    }

    articleFromTalkOrArticle(): Title {
        const t = new Title(this.value);
        return t.toArticleFromTalkPage() ? t : this;
    }

    isIpUser(): boolean {
        const u = this.userName();
        return u ? (pg.re.ipUser?.test(u.toString()) ?? false) : false;
    }

    stripNamespace(): string {
        const val = this.value ?? '';
        const n = val.indexOf(':');
        if (n < 0) {
            return val;
        }
        if (this.namespaceId() === pg.nsMainspaceId) {
            return val;
        }
        return val.substring(n + 1);
    }

    setUtf(value: string): void {
        if (!value) {
            this.value = '';
            this.anchor = '';
            return;
        }
        const anch = value.indexOf('#');
        if (anch < 0) {
            this.value = value.split('_').join(' ');
            this.anchor = '';
            return;
        }
        this.value = value.substring(0, anch).split('_').join(' ');
        this.anchor = value.substring(anch + 1);
    }

    append(x: string): void {
        this.setUtf(`${this.value ?? ''}${x}`);
    }

    urlString(x: UrlStringOptions = {}): string {
        let v = this.toString(true);
        if (!x.omitAnchor && this.anchor) {
            v += `#${this.urlAnchor()}`;
        }
        if (!x.keepSpaces) {
            v = v.split(' ').join('_');
        }
        return encodeURI(v).split('&').join('%26').split('?').join('%3F').split('+').join('%2B');
    }

    removeAnchor(): Title {
        return new Title(this.toString(true));
    }

    toUrl(): string {
        return `${pg.wiki.titlebase ?? ''}${this.urlString()}`;
    }

    equals(other: Title): boolean {
        return this.toString() === other.toString();
    }
}

export const parseParams = (url: string): Record<string, string | null> => {
    const specialDiff = pg.re.specialdiff?.exec(url);
    if (specialDiff) {
        const split = (specialDiff[1] ?? '').split('/');
        if (split.length === 1) {
            return { oldid: split[0] ?? null, diff: 'prev' };
        }
        if (split.length === 2) {
            return { oldid: split[0] ?? null, diff: split[1] ?? null };
        }
    }

    const ret: Record<string, string | null> = {};
    if (!url.includes('?')) {
        return ret;
    }
    const cleanUrl = url.split('#')[0] ?? '';
    const query = cleanUrl.split('?').slice(1).join('?');
    for (const pair of query.split('&')) {
        const [k = '', v] = pair.split('=');
        ret[k] = v ?? null;
    }

    if (ret['diff'] && typeof ret['oldid'] === 'undefined') {
        ret['oldid'] = 'prev';
    }
    if (
        ret['oldid'] &&
        (ret['oldid'] === 'prev' || ret['oldid'] === 'next' || ret['oldid'] === 'cur')
    ) {
        const helper = ret['diff'] ?? null;
        ret['diff'] = ret['oldid'];
        ret['oldid'] = helper;
    }
    return ret;
};

export const stubCount = (data: string, article: Title): { real: number; sect: number } | false => {
    if (!getValueOf<boolean>('popupAllDabsStubs') && article.namespace()) {
        return false;
    }
    let sectStub = 0;
    let realStub = 0;
    if (pg.re.stub?.test(data)) {
        const s = parenSplit(data, pg.re.stub);
        for (let i = 1; i < s.length; i += 2) {
            if (s[i]) {
                ++sectStub;
            } else {
                ++realStub;
            }
        }
    }
    return { real: realStub, sect: sectStub };
};

export const isValidImageName = (str: string): boolean => !str.includes('{');

export const isInStrippableNamespace = (article: Title): boolean => article.namespaceId() !== 0;

export const isInMainNamespace = (article: Title): boolean => article.namespaceId() === 0;

export const anchorContainsImage = (a: HTMLAnchorElement | null): boolean => {
    if (!a) {
        return false;
    }
    for (const kid of Array.from(a.childNodes)) {
        if (kid.nodeName === 'IMG') {
            return true;
        }
    }
    return false;
};

const nopopupSpanLinks: WeakSet<HTMLAnchorElement> = new WeakSet();
let markedNopopupSpanLinks = false;

export const markNopopupSpanLinks = (): void => {
    if (!getValueOf<boolean>('popupOnlyArticleLinks')) {
        const navLink = $('nav.vector-menu h3:first a:first').get(0);
        if (navLink instanceof HTMLAnchorElement) {
            nopopupSpanLinks.add(navLink);
        }
    }
    for (const container of $('.nopopups').toArray()) {
        for (const anchor of Array.from(container.getElementsByTagName('a'))) {
            nopopupSpanLinks.add(anchor);
        }
    }
    markedNopopupSpanLinks = true;
};

export const isPopupLink = (a: HTMLAnchorElement): boolean => {
    if (!markedNopopupSpanLinks) {
        markNopopupSpanLinks();
    }
    if (nopopupSpanLinks.has(a)) {
        return false;
    }
    if (a.onmousedown || a.getAttribute('nopopup')) {
        return false;
    }
    const h = a.href;
    if (h === `${document.location.href}#`) {
        return false;
    }
    if (!pg.re.basenames?.test(h)) {
        return false;
    }
    if (!pg.re.urlNoPopup?.test(h)) {
        return true;
    }
    return (
        Boolean(
            pg.re.email?.test(h) ||
            pg.re.contribs?.test(h) ||
            pg.re.backlinks?.test(h) ||
            pg.re.specialdiff?.test(h),
        ) && !h.includes('&limit=')
    );
};
