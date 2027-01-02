// <pre>
const toTranslucentBackground = (bgColor: string): string => {
    const trimmed = bgColor.trim();
    if (!trimmed) {
        return '';
    }
    const commaMatch = trimmed.match(
        /^rgba?\(\s*([\d.]+%?)\s*,\s*([\d.]+%?)\s*,\s*([\d.]+%?)(?:\s*,\s*[\d.]+%?)?\s*\)$/i,
    );
    if (commaMatch) {
        return `rgba(${commaMatch[1]}, ${commaMatch[2]}, ${commaMatch[3]}, 0.17)`;
    }
    const spaceMatch = trimmed.match(
        /^rgba?\(\s*([\d.]+%?)\s+([\d.]+%?)\s+([\d.]+%?)(?:\s*\/\s*[\d.]+%?)?\s*\)$/i,
    );
    if (spaceMatch) {
        return `rgb(${spaceMatch[1]} ${spaceMatch[2]} ${spaceMatch[3]} / 0.17)`;
    }
    return trimmed;
};

const captureColormuOriginals = (root: JQuery | Document): void => {
    const $root = root instanceof Document ? $(root) : root;
    $root
        .find('.colormu')
        .addBack('.colormu')
        .each((_, ele) => {
            ele.dataset.backgroundColor ??= $(ele).css('background-color');
        });
};

const applyColormuState = (isOn: boolean): void => {
    $('.colormu').each((_, ele) => {
        const $thisColormu = $(ele);
        ele.dataset.backgroundColor ??= $thisColormu.css('background-color');
        const bgColor = ele.dataset.backgroundColor;
        $thisColormu.toggleClass('colormu_toggle_on', isOn);
        $thisColormu.css('background-color', isOn ? toTranslucentBackground(bgColor) : bgColor);
    });
};

const syncButtonState = (btn: JQuery<HTMLElement>, isOn: boolean): void => {
    btn.text(isOn ? wgULS('隐藏黑幕', '隱藏黑幕') : wgULS('半隐黑幕', '半隱黑幕'));
    btn.attr('aria-pressed', String(isOn));
};

(() => {
    let defaultApplied = false;

    const init = ($content?: JQuery): void => {
        captureColormuOriginals($content && $content.length > 0 ? $content : document);
        const $body = $('body');

        if ($('.heimu, .colormu').length === 0) {
            return;
        }

        let btn = $('#heimu_toggle');
        if (btn.length === 0) {
            btn = insertToBottomRightCorner(wgULS('半隐黑幕', '半隱黑幕'))
                .attr({ id: 'heimu_toggle', 'aria-pressed': 'false' })
                .css({
                    'user-select': 'none',
                    order: '50',
                });
            btn.on('click', () => {
                const isOn = !$body.hasClass('heimu_toggle_on');
                $body.toggleClass('heimu_toggle_on', isOn);
                syncButtonState(btn, isOn);
                applyColormuState(isOn);
            });
        }

        if (!defaultApplied && +mw.user.options.get('gadget-HeimuToggleDefaultOn', 0) === 1) {
            defaultApplied = true;
            $body.addClass('heimu_toggle_on');
        }

        const isOn = $body.hasClass('heimu_toggle_on');
        syncButtonState(btn, isOn);
        applyColormuState(isOn);
    };

    mw.hook('wikipage.content').add($content => {
        init($content);
    });
})();
// </pre>
