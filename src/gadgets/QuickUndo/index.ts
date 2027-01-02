(() => {
    if (mw.config.get('wgAction') === 'history') {
        document.head.append(
            Object.assign(document.createElement('script'), {
                src: 'https://fastly.jsdelivr.net/gh/Saoutax/MWGadgets@d024acd4829f32ec3ccacc3646034b36fe392cc3/dist/QuickUndo.min.js',
                integrity:
                    'sha384-Id1IUO/YHjT81Yk62iWbRtn4XGAoBcALfP4hMp3+uuiBLW1odgVouBihwYcu7DDn',
                crossOrigin: 'anonymous',
            }),
        );
    }
})();
