declare global {
    interface Window {
        libCachedCode: LibCachedCode;
    }
}

const codeToUrl = (code: string): string => {
    const blob = new Blob([code], { type: 'application/javascript; charset=utf-8' });
    return URL.createObjectURL(blob);
};

const ALGORITHM_MAP: Record<string, string> = {
    sha256: 'SHA-256',
    sha384: 'SHA-384',
    sha512: 'SHA-512',
};

const bytesToBase64 = (bytes: Uint8Array): string => {
    let binary = '';
    for (const byte of bytes) {
        binary += String.fromCharCode(byte);
    }
    return btoa(binary);
};

const verifyIntegrity = async (code: string, integrity: string): Promise<boolean> => {
    const match = integrity.trim().match(/^(sha256|sha384|sha512)-([A-Za-z0-9+/]+=*)$/);
    if (!match?.[1] || !match[2]) {
        throw new Error(`Unsupported integrity format: ${integrity}`);
    }
    const algorithm = ALGORITHM_MAP[match[1]];
    if (!algorithm || !globalThis.crypto?.subtle) {
        throw new Error('Web Crypto API is unavailable for integrity verification');
    }
    const data = new TextEncoder().encode(code);
    const digest = await globalThis.crypto.subtle.digest(algorithm, data);
    return bytesToBase64(new Uint8Array(digest)) === match[2];
};

(() => {
    let storage: LocalObjectStorage | undefined;
    try {
        storage = new LocalObjectStorage('AnnTools-libCachedCode', { expires: [30, 'days'] });
    } catch {
        // 禁用本地存储时仍可以直接下载。
    }

    const inflight = new Map<string, Promise<string>>();

    const fetchAndCache = async (url: string, integrity?: string): Promise<string> => {
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`Failed to download ${url}: HTTP ${response.status}`);
        }
        const code = await response.text();
        if (integrity && !(await verifyIntegrity(code, integrity))) {
            throw new Error(`Integrity check failed for ${url}`);
        }
        try {
            storage?.setItem(url, { code });
        } catch {
            // 缓存写入失败不影响下载结果。
        }
        return code;
    };

    const getCachedCode = async (url: string, options?: LibCachedCodeOptions): Promise<string> => {
        const integrity = options?.integrity;
        try {
            const cached = storage?.getItem(url);
            if (
                typeof cached === 'object' &&
                cached !== null &&
                'code' in cached &&
                typeof cached.code === 'string'
            ) {
                if (!integrity || (await verifyIntegrity(cached.code, integrity))) {
                    return cached.code;
                }
                storage?.removeItem(url);
            }
        } catch {
            // 忽略损坏或不可用的缓存。
        }
        const inflightKey = integrity ? `${url}#${integrity}` : url;
        const existing = inflight.get(inflightKey);
        if (existing) {
            return existing;
        }
        const pending = (async () => {
            try {
                return await fetchAndCache(url, integrity);
            } finally {
                inflight.delete(inflightKey);
            }
        })();
        inflight.set(inflightKey, pending);
        return pending;
    };

    const getCachedCodeUrl = async (url: string, options?: LibCachedCodeOptions): Promise<string> =>
        codeToUrl(await getCachedCode(url, options));

    const injectCachedCode = async (
        url: string,
        rawType: string,
        options?: LibCachedCodeOptions,
    ): Promise<void> => {
        const type = rawType.toLowerCase();
        if (['script', 'javascript', 'js'].includes(type)) {
            const script = document.createElement('script');
            const objectUrl = await getCachedCodeUrl(url, options);
            try {
                script.src = objectUrl;
                await new Promise<void>((resolve, reject) => {
                    script.addEventListener('load', () => resolve(), { once: true });
                    script.addEventListener(
                        'error',
                        () => reject(new Error(`Failed to load ${url}`)),
                        { once: true },
                    );
                    document.head.append(script);
                });
            } finally {
                URL.revokeObjectURL(objectUrl);
            }
            return;
        }
        if (['css', 'style'].includes(type)) {
            mw.loader.addStyleTag(await getCachedCode(url, options));
            return;
        }
        throw new Error(`Unsupported cached code type: ${rawType}`);
    };

    const batchInjectCachedCode = (
        urls: string[],
        type: string,
        options?: LibCachedCodeOptions,
    ): Promise<void[]> => Promise.all(urls.map(url => injectCachedCode(url, type, options)));

    window.libCachedCode = {
        getCachedCode,
        getCachedCodeUrl,
        injectCachedCode,
        batchInjectCachedCode,
    };
})();
