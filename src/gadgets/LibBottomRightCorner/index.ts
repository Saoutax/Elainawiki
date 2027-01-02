(() => {
    const bottomRightCorner = $('<div>').attr('id', 'bottomRightCorner');
    const ensureMounted = (): void => {
        if (document.body && !bottomRightCorner[0]?.isConnected) {
            bottomRightCorner.appendTo(document.body);
        }
    };

    ensureMounted();
    window.insertToBottomRightCorner = (text: string) => {
        ensureMounted();
        return $('<button>').attr('type', 'button').text(text).appendTo(bottomRightCorner);
    };

    let nextAnimationFrameTriggered = false;
    const scheduleReposition = (): void => {
        if (mw.config.get('skin') !== 'vector-2022') {
            return;
        }
        const $target = $('body > .mw-page-container');
        if ($target.length === 0 || nextAnimationFrameTriggered) {
            return;
        }
        nextAnimationFrameTriggered = true;
        requestAnimationFrame(() => {
            try {
                const targetOuterWidth = $target.outerWidth();
                if (typeof targetOuterWidth !== 'number') {
                    return;
                }
                const windowWidth = $(window).width();
                if (typeof windowWidth !== 'number') {
                    return;
                }
                const right = Math.max((windowWidth - targetOuterWidth) / 2 - 20, 20);
                bottomRightCorner.css('right', `${right}px`);
            } finally {
                nextAnimationFrameTriggered = false;
            }
        });
    };

    $(() => {
        ensureMounted();
        if (mw.config.get('skin') === 'vector-2022') {
            $(window).on('resize', scheduleReposition);
            scheduleReposition();
        }
    });

    mw.hook('wikipage.content').add(() => {
        ensureMounted();
        scheduleReposition();
    });
})();
