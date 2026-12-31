interface LocalObjectStorageOptions {
    expires?: [number, string];
}

declare class LocalObjectStorage {
    constructor(prefix?: string, options?: LocalObjectStorageOptions);
    getItem(key: string): unknown;
    setItem(key: string, value: unknown, options?: LocalObjectStorageOptions): void;
    removeItem(key: string): void;
}

interface LibCachedCode {
    getCachedCode: (url: string) => Promise<string>;
    getCachedCodeUrl: (url: string) => Promise<string>;
    injectCachedCode: (url: string, type: string) => Promise<void>;
    batchInjectCachedCode: (urls: string[], type: string) => Promise<void[]>;
}

declare const libCachedCode: LibCachedCode;

interface OouiDialogOptions {
    title: string;
    size: string;
    allowFullscreen: boolean;
    textInput: Partial<OO.ui.TextInputWidget.ConfigOptions>;
    required: boolean;
}

declare const oouiDialog: {
    alert: (text: string | JQuery, options?: Partial<OouiDialogOptions>) => Promise<void>;
    confirm: (text: string | JQuery, options?: Partial<OouiDialogOptions>) => Promise<boolean>;
    prompt: (text: string | JQuery, options?: Partial<OouiDialogOptions>) => Promise<string | null>;
    sanitize: (text: string) => string;
};

interface LibPageNames {
    talkPage: string | false;
    basePageName: string | false;
}

declare function wgUXS<T = string>(
    wg: string,
    hans: T,
    hant?: T,
    cn?: T,
    tw?: T,
    hk?: T,
    sg?: T,
    zh?: T,
    mo?: T,
    my?: T,
): T;

declare function wgULS<T = string>(
    hans: T,
    hant?: T,
    cn?: T,
    tw?: T,
    hk?: T,
    sg?: T,
    zh?: T,
    mo?: T,
    my?: T,
): T;

declare function wgUVS<T = string>(
    hans: T,
    hant?: T,
    cn?: T,
    tw?: T,
    hk?: T,
    sg?: T,
    zh?: T,
    mo?: T,
    my?: T,
): T;

declare function libPrefixNumber(num: number | string, length?: number): string;
declare function libGetPageNames(): LibPageNames;
declare function wgGetEditRequestPreload(pageName?: string, basePageName?: string | false): string;
