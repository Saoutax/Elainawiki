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
    const localObjectStorage = new LocalObjectStorage('AnnTools-libCachedCode', {
        expires: [30, 'days'],
    });
    for (const key of Object.keys(localStorage)) {
        // 移除旧版本缓存
        if (key.startsWith('AnnTools-libCachedCode')) {
            localStorage.removeItem(key);
        }
    }
    const getCachedCode = async (url: string): Promise<string> => {
        const cached = localObjectStorage.getItem(url); // 读取缓存
        const cachedCode =
            typeof cached === 'object' && cached !== null && 'code' in cached
                ? cached.code
                : undefined;
        const code = typeof cachedCode === 'string' ? cachedCode : await (await fetch(url)).text();
        localObjectStorage.setItem(`AnnTools-libCachedCode:${url}`, { code }); // 设置缓存
        return code;
    };
    const getCachedCodeUrl = async (url: string): Promise<string> =>
        codeToUrl(await getCachedCode(url));
    const injectCachedCode = async (url: string, rawType: string): Promise<void> => {
        const type = rawType.toLowerCase();
        if (['script', 'javascript', 'js'].includes(type)) {
            const script = document.createElement('script');
            script.src = await getCachedCodeUrl(url);
            await new Promise<void>(res => {
                script.addEventListener('load', () => {
                    res();
                });
                document.head.append(script);
            });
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
