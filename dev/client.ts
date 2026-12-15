const themeSelector = document.querySelector<HTMLSelectElement>('#preview-theme');
const themeKey = 'elaina-preview-theme';
const applyTheme = (theme: string): void => {
    document.documentElement.className = `skin-theme-clientpref-${theme}`;
};
const savedTheme = sessionStorage.getItem(themeKey) ?? 'os';
applyTheme(savedTheme);
if (themeSelector) {
    themeSelector.value = savedTheme;
    themeSelector.addEventListener('change', () => {
        applyTheme(themeSelector.value);
        sessionStorage.setItem(themeKey, themeSelector.value);
    });
}

// A restarted dev process is given a new revision by the server.
const revision =
    document.querySelector<HTMLScriptElement>('script[data-revision]')?.dataset.revision;
setInterval(() => {
    void fetch('/_dev/revision')
        .then(async response => {
            if (response.ok && (await response.text()) !== revision) {
                location.reload();
            }
        })
        .catch(() => {
            // Poll again after the watcher restarts the server.
        });
}, 800);
