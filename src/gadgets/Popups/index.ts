import { createApp } from 'vue';
import App from './app/App.vue';
import { dialog, listen, schedule } from './app/manager';
import { cache, registerFilter } from './previews/load';
import { initSettings } from './settings/sync';

const openSettings = () => {
    dialog.value = true;
    schedule();
};
$(() => {
    if (document.getElementById('elaina-popups')) {
        return;
    }
    const root = document.createElement('div');
    root.id = 'elaina-popups';
    document.body.append(root);
    initSettings();
    createApp(App).mount(root);
    listen();

    // oxlint-disable-next-line typescript/no-deprecated -- Miraheze runs MediaWiki < 1.47 where the options-object overload returns null
    const link = mw.util.addPortletLink('p-tb', '#', '导航弹窗设置', 't-elaina-popups');
    link?.addEventListener('click', e => {
        e.preventDefault();
        openSettings();
    });
    mw.hook('elaina.popups.ready').fire({ registerFilter, openSettings, clearCache: cache.clear });
});
