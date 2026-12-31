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

    mw.util
        .addPortletLink('p-tb', { href: '#', text: '导航弹窗设置', id: 't-elaina-popups' })
        ?.addEventListener('click', e => {
            e.preventDefault();
            openSettings();
        });
    mw.hook('elaina.popups.ready').fire({ registerFilter, openSettings, clearCache: cache.clear });
});
