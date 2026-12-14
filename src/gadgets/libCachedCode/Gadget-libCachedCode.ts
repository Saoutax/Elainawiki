declare global {
    interface Window {
        libCachedCode: LibCachedCode;
    }
}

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
    const codeToUrl = (code: string): string => {
        const blob = new Blob([code], { type: 'text/plain' });
        return URL.createObjectURL(blob);
    };
    const getCachedCode = async (url: string): Promise<string> => {
        const cached = localObjectStorage.getItem<{ code?: unknown }>(`${url}`); // 读取缓存
        const cachedCode = cached?.code;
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
    const batchInjectCachedCode = (urls: Array<string>, type: string): Promise<Array<void>> =>
        Promise.all(urls.map(url => injectCachedCode(url, type)));

    window.libCachedCode = {
        getCachedCode,
        getCachedCodeUrl,
        injectCachedCode,
        batchInjectCachedCode,
    };
})();
