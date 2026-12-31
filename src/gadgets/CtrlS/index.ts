(() => {
    const { wgAction, wgCodeEditorCurrentLanguage } = mw.config.get([
        'wgAction',
        'wgCodeEditorCurrentLanguage',
    ]);
    if (!['edit', 'submit'].includes(String(wgAction))) {
        return;
    }
    const targets = new Map([
        ['s', 'wpSave'],
        ['S', 'wpSave'],
        ['V', 'wpPreview'],
        ['D', 'wpDiff'],
    ]);
    window.addEventListener('keydown', e => {
        if (!e.ctrlKey) {
            return;
        }
        const id = targets.get(e.key);
        const sandboxPreview =
            e.key === 'V' && wgCodeEditorCurrentLanguage === 'lua'
                ? document.querySelector<HTMLInputElement>(
                      '#wpTemplateSandboxPreview input:enabled, input#wpTemplateSandboxPreview:enabled',
                  )
                : null;
        const target = sandboxPreview ?? (id ? document.getElementById(id) : null);
        if (!target?.matches(':enabled')) {
            return;
        }

        e.preventDefault();
        if (e.key === 'S') {
            document
                .querySelector<HTMLInputElement>('input#wpMinoredit:enabled:not(:checked)')
                ?.click();
        }
        target.click();
    });
})();
