$(() => {
    if (mw.config.get('wgAction') === 'delete') {
        const $reason = $('#wpReason input');
        if ($reason.length > 0) {
            $reason.val('').trigger('input').trigger('change');
        }
    }
});
