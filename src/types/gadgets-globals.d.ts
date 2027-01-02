interface LocalObjectStorageOptions {
    expires?: [number, string];
}

interface LocalObjectStorageTransformer {
    type: string;
    match: (value: unknown) => boolean;
    encode: (value: unknown) => string;
    decode: (value: string) => unknown;
}

declare class LocalObjectStorage {
    static plugins: {
        transformers: {
            readonly list: LocalObjectStorageTransformer[];
            add: (transformer: LocalObjectStorageTransformer) => boolean;
        };
    };
    readonly _keyPrefix: string;
    readonly length: number;
    constructor(prefix?: string, options?: LocalObjectStorageOptions);
    getAllKeys(): string[];
    getItem(key: string, fallback?: unknown): unknown;
    setItem(key: string, value: unknown, options?: LocalObjectStorageOptions): void;
    removeItem(key: string): void;
    clear(): void;
    key(index: number): string | undefined;
}

interface LibCachedCodeOptions {
    integrity?: string;
}

interface LibCachedCode {
    getCachedCode: (url: string, options?: LibCachedCodeOptions) => Promise<string>;
    getCachedCodeUrl: (url: string, options?: LibCachedCodeOptions) => Promise<string>;
    injectCachedCode: (url: string, type: string, options?: LibCachedCodeOptions) => Promise<void>;
    batchInjectCachedCode: (
        urls: string[],
        type: string,
        options?: LibCachedCodeOptions,
    ) => Promise<void[]>;
}

declare const libCachedCode: LibCachedCode;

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
