(() => {
    const wgAction = mw.config.get('wgAction');
    if (wgAction !== 'edit' && wgAction !== 'submit') {
        return;
    }

    // 委托给页面，兼容预览及稍后插入的摘要预设。
    $(document).on('click', '#editform [for="wpSummary"] .mw-summary-preset-item a', e => {
        const link = $(e.currentTarget);
        const summary = link
            .closest('form')
            .find<HTMLInputElement>('input[name="wpSummary"]:enabled:not([readonly])')
            .first();
        if (summary.length === 0) {
            return;
        }

        e.preventDefault();
        summary
            .val(`${summary.val() ?? ''} ${link.text()}`.trim())
            .trigger('input')
            .trigger('change')
            .trigger('focus');
    });
})();
