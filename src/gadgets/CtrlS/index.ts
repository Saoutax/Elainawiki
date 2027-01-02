(() => {
    const { wgAction, wgCodeEditorCurrentLanguage } = mw.config.get([
        'wgAction',
        'wgCodeEditorCurrentLanguage',
    ]);
    if (!['edit', 'submit'].includes(String(wgAction))) {
        return;
    }
    window.addEventListener('keydown', e => {
        if (!e.ctrlKey || e.altKey || e.metaKey || e.repeat || e.isComposing) {
            return;
        }
        const key = e.key.toLowerCase();
        let id: string | undefined;
        if (key === 's') {
            id = 'wpSave';
        } else if (e.shiftKey && key === 'v') {
            id = 'wpPreview';
        } else if (e.shiftKey && key === 'd') {
            id = 'wpDiff';
        }
        if (!id) {
            return;
        }

        const sandboxPreview =
            key === 'v' && e.shiftKey && wgCodeEditorCurrentLanguage === 'lua'
                ? document.querySelector<HTMLInputElement>(
                      '#wpTemplateSandboxPreview input:enabled, input#wpTemplateSandboxPreview:enabled',
                  )
                : null;
        const target = sandboxPreview ?? document.getElementById(id);
        if (!target?.matches(':enabled')) {
            return;
        }

        e.preventDefault();
        if (key === 's' && e.shiftKey) {
            document
                .querySelector<HTMLInputElement>('input#wpMinoredit:enabled:not(:checked)')
                ?.click();
        }
        target.click();
    });
})();
