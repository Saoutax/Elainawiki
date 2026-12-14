import type { Navpopup } from './navpopup';
import type { Title } from './titles';

export interface DiffRevision {
    revid: number;
    timestamp: string;
    slots?: {
        main?: {
            content?: string;
        };
    };
}

export interface DiffData {
    oldRev: { revid?: number | undefined; revision?: DiffRevision | undefined };
    newRev: { revid?: number | undefined; revision?: DiffRevision | undefined };
}

export interface StructureContext {
    article: Title;
    hint: string | null;
    oldid: string | null;
    rcid: string | null;
    navpop: Navpopup;
    params: Record<string, string | null>;
}

export type StructureEntryFn = (ctx: StructureContext) => string;

export type StructureEntry = StructureEntryFn | string;

export interface PopupStructure {
    popupLayout: () => unknown[];
    popupRedirSpans?: () => string[];
    [key: string]: StructureEntry | (() => unknown[]) | undefined;
}

export interface SpecialPageAlias {
    realname: string;
    aliases: string[];
}

export type PopupTitle = Title;

export interface PopupDownload {
    url: string;
    onComplete: (d: PopupDownload) => void;
    onError?: (d: PopupDownload) => void;
    data: string;
    lastModified: Date | null;
    status: number;
    owner?: Navpopup;
    aborted?: boolean;
    wikibaseItem?: string;
    wikibaseRepo?: string;
}

export interface NavpopupLike {
    idNumber: number;
    visible: boolean;
    isVisible: () => boolean;
    mainDiv: HTMLDivElement;
    setInnerHTML: (html: string, id?: string) => void;
    appendInnerHTML: (html: string, id?: string) => void;
    addHook: (fn: () => void, type: string, when?: string, name?: string) => void;
    runHooks: (type: string, when?: string) => void;
    show: () => void;
    hide: () => void;
    kill: () => void;
    banish: () => void;
    maxWidth?: number;
    maxHeight?: number;
    pos?: { x: number; y: number };
    width?: number;
    height?: number;
    fuzz?: number;
    constrainTo?: unknown;
    pendingShow?: boolean;
    hasPopup?: (el: HTMLElement) => boolean;
}

export interface PopupAnchorElement extends HTMLAnchorElement {
    navpopup?: Navpopup;
    originalTitle?: string;
    ranSetupTooltipsAlready?: boolean;
    hasPopup?: boolean;
    popData?: { owner?: Navpopup };
    simpleNoMore?: boolean;
    modifierKeyHandler?: (evt: KeyboardEvent) => void;
    oldOnmousedown?: ((this: GlobalEventHandlers, ev: MouseEvent) => unknown) | null;
    oldOnmouseup?: ((this: GlobalEventHandlers, ev: MouseEvent) => unknown) | null;
    oldOnmouseout?: ((this: GlobalEventHandlers, ev: MouseEvent) => unknown) | null;
    oldOnclick?: ((this: GlobalEventHandlers, ev: MouseEvent) => unknown) | null;
    onmouseoverRan?: boolean;
    mouseTimer?: number | null;
    stopPopupTimer?: number | null;
    killPopupTimer?: number | null;
    hasEventHandlers?: boolean;
}

export interface PopupContainerElement extends HTMLElement {
    ranSetupTooltipsAlready?: boolean;
}

export type PopupFilterFn = (data: string, download: PopupDownload, article: PopupTitle) => string;

export interface PopupGlobals {
    api: {
        client?: mw.Api;
        userAgent?: string;
    };
    re: {
        basenames?: RegExp;
        main?: RegExp;
        urlNoPopup?: RegExp;
        contribs?: RegExp;
        specialdiff?: RegExp;
        email?: RegExp;
        backlinks?: RegExp;
        image?: RegExp;
        imageBracketCount?: number;
        category?: RegExp;
        categoryBracketCount?: number;
        ipUser?: RegExp;
        stub?: RegExp;
        disambig?: RegExp;
        oldid?: RegExp;
        diff?: RegExp;
        redirect?: RegExp;
        interwiki?: RegExp;
    };
    ns: Record<string, string>;
    nsSpecialId: number;
    nsMainspaceId: number;
    nsImageId: number;
    nsUserId: number;
    nsUsertalkId: number;
    nsCategoryId: number;
    nsTemplateId: number;
    string: Record<string, string>;
    wiki: {
        hostname?: string;
        wikimedia?: boolean;
        wikia?: boolean;
        isLocal?: boolean;
        commons?: string | null;
        lang?: string;
        sitebase?: string;
        articlePath?: string;
        botInterfacePath?: string;
        APIPath?: string;
        titlebase?: string;
        wikibase?: string;
        apiwikibase?: string;
        articlebase?: string;
        commonsbase?: string;
        apicommonsbase?: string;
        interwiki?: string | null;
        specialpagealiases?: SpecialPageAlias[];
    };
    user: {
        canReview?: boolean;
    };
    misc: {
        decodeExtras?: Array<{ from: string; to: string }>;
        defaultNavlinks?: unknown;
    };
    option: Record<string, unknown>;
    optionDefault: Record<string, unknown>;
    flag: Record<string, boolean>;
    cache: {
        pages: Array<{ url: string; data: string; lastModified: Date | null }>;
    };
    structures: Record<string, PopupStructure>;
    timer: {
        checkPopupPosition: ReturnType<typeof setInterval> | null;
    };
    counter: {
        loop: number;
    };
    current: {
        link: PopupAnchorElement | null;
        links: PopupAnchorElement[];
        linksHash: Record<string, PopupAnchorElement>;
        article?: PopupTitle;
        previews?: unknown[];
    };
    idNumber: number;
    escapeQuotesHTML: (text: string) => string;
    unescapeQuotesHTML: (html: string) => string;
}

declare global {
    interface Window {
        popupDebug?: boolean;
        popupLocalDebug?: boolean;
        popupStrings?: Record<string, string>;
    }
}
