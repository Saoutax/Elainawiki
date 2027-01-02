$(() => {
    const { wgCanonicalSpecialPageName } = mw.config.get(['wgCanonicalSpecialPageName']);

    // 默认导入理由（仅在输入框为空时填充，避免覆盖用户填写内容或验证失败后的保留值）
    if (wgCanonicalSpecialPageName === 'Import') {
        const $prefix = $('#mw-input-usernamePrefix input');
        if ($prefix.length > 0 && !String($prefix.val() ?? '').trim()) {
            $prefix.val('zhmoe').trigger('input').trigger('change');
        }
        const $comment = $('#mw-input-log-comment input');
        if ($comment.length > 0 && !String($comment.val() ?? '').trim()) {
            $comment
                .val('来源于萌娘百科，依CC BY-NC-SA 3.0 CN导入，原贡献者请参见来源页面历史')
                .trigger('input')
                .trigger('change');
        }
    }

    // Special:ReplaceText
    if (wgCanonicalSpecialPageName === 'ReplaceText' && $('#powersearch')[0]) {
        $('input[name="botEdit"]:not(:checked)').prop('checked', true).trigger('change');
        $('input[name="ns10"]:not(:checked)').prop('checked', true).trigger('change');
    }

    // Special:MassEditRegex
    if (wgCanonicalSpecialPageName === 'MassEditRegex') {
        $('#wpSummaryLabel').text('摘要：');
        document.querySelector('#mw-content-text thead')?.removeAttribute('class');
    }
});
