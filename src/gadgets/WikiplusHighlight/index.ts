(() => {
    const { wgIsArticle, wgAction } = mw.config.get(['wgIsArticle', 'wgAction']);
    if (wgIsArticle && wgAction === 'view') {
        document.head.append(
            Object.assign(document.createElement('script'), {
                src: 'https://fastly.jsdelivr.net/npm/wikiplus-highlight@3.6.1',
                integrity:
                    'sha384-PxTykz6rpH4jdmEg9r8uQpeY/+DnUfBWOgyrZIJZnDqHmJEpJIquJ0JN/03DSgYR',
                crossOrigin: 'anonymous',
            }),
        );
    }
})();
