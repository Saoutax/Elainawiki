declare global {
    interface Window {
        libCachedCode: LibCachedCode;
    }
}

const codeToUrl = (code: string): string => {
    const blob = new Blob([code], { type: 'text/plain' });
    return URL.createObjectURL(blob);
};

(() => {
    let storage: LocalObjectStorage | undefined;
    try {
        storage = new LocalObjectStorage('AnnTools-libCachedCode', { expires: [30, 'days'] });
    } catch {
        // 禁用本地存储时仍可以直接下载。
    }
    const getCachedCode = async (url: string): Promise<string> => {
        try {
            const cached = storage?.getItem(url);
            if (
                typeof cached === 'object' &&
                cached !== null &&
                'code' in cached &&
                typeof cached.code === 'string'
            ) {
                return cached.code;
            }
        } catch {
            // 忽略损坏或不可用的缓存。
        }
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`Failed to download ${url}: HTTP ${response.status}`);
        }
        const code = await response.text();
        try {
            storage?.setItem(url, { code });
        } catch {
            // 缓存写入失败不影响下载结果。
        }
        return code;
    };
    const getCachedCodeUrl = async (url: string): Promise<string> =>
        codeToUrl(await getCachedCode(url));
    const injectCachedCode = async (url: string, rawType: string): Promise<void> => {
        const type = rawType.toLowerCase();
        if (['script', 'javascript', 'js'].includes(type)) {
            const script = document.createElement('script');
            const objectUrl = await getCachedCodeUrl(url);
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
            mw.loader.addStyleTag(await getCachedCode(url));
        }
    };
    const batchInjectCachedCode = (urls: string[], type: string): Promise<void[]> =>
        Promise.all(urls.map(url => injectCachedCode(url, type)));

    window.libCachedCode = {
        getCachedCode,
        getCachedCodeUrl,
        injectCachedCode,
        batchInjectCachedCode,
    };
})();
