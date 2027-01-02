// <pre>
import { createApp } from 'vue';
import {
    formatRollbackError,
    getRollbackOptions,
    getRollbackPageTitle,
    isOverRollbackLimit,
} from './options.js';
import RollbackDialog from './RollbackDialog.vue';

const LOADING_GIF_URL = 'https://static.wikitide.net/elainawiki/4/42/Loading.gif';

const prompt = (): Promise<string | null> =>
    new Promise(resolve => {
        const root = document.createElement('div');
        document.body.append(root);
        let settled = false;
        const app = createApp(RollbackDialog, {
            onFinish: (summary: string | null) => {
                if (settled) {
                    return;
                }
                settled = true;
                app.unmount();
                root.remove();
                resolve(summary);
            },
        });
        try {
            app.mount(root);
        } catch {
            settled = true;
            root.remove();
            resolve(null);
        }
    });

const noop = (): undefined => undefined;

const loop = (_: unknown, ele: HTMLElement): void => {
    const self = $(ele);
    if (ele.dataset.href !== undefined) {
        return;
    }
    const rawHref = self.attr('href') ?? '';
    ele.dataset.href = rawHref;
    self.removeAttr('href') // 取消拖动链接回退
        .attr({
            title: `${ele.title}（启用自定义摘要）`,
            tabindex: '0',
            role: 'button',
        })
        .css('cursor', 'pointer')
        .append('<sup>+</sup>')
        .find('sup')
        .on('click', (e: JQuery.ClickEvent) => e.stopPropagation());
    if ($('.ns-special')[0] && isOverRollbackLimit(self.text())) {
        self.parent()
            .text(wgULS('[超过10次的编辑]', '[超過10次的編輯]'))
            .attr('title', '超过10次的编辑请使用撤销功能，以便检查差异（自定义摘要小工具）');
    }
    // oxlint-disable-next-line unicorn/prefer-add-event-listener
    ele.onmouseover = noop;
    // oxlint-disable-next-line unicorn/prefer-add-event-listener
    ele.onmouseout = noop;
    // oxlint-disable-next-line unicorn/prefer-add-event-listener
    ele.onmousedown = noop;
};

const exit = (): void => {
    const rbcount = $('#rbcount');
    let count = 3;
    const timer = window.setInterval(() => {
        count -= 1;
        rbcount.text(count > 0 ? String(count) : '0');
        if (count <= 0) {
            window.clearInterval(timer);
            window.location.reload();
        }
    }, 1000);
};

const createLoadingIndicator = (): HTMLSpanElement => {
    const span = document.createElement('span');
    span.id = 'rbing';
    const img = document.createElement('img');
    img.src = LOADING_GIF_URL;
    img.style.height = '1em';
    img.style.marginTop = '-0.25em';
    span.append(img, document.createTextNode(`${wgULS('正在回退中', '正在還原')}……`));
    return span;
};

$(() => {
    mw.config.set({
        wgRollbacking: false,
        wgRollbackTool: 'inited',
    });
    const possibleError: Record<string, string> = {
        alreadyrolled: wgULS('已被回退', '已被還原'),
        onlyauthor: wgULS(
            '该页面只有一位编辑者参与编辑，无法回退',
            '該頁面只有一位編輯者參與編輯，無法還原',
        ),
        missingparams: wgULS(
            '必须要有参数"title"或参数"pageid"之一',
            '必須存在參數"title"或參數"pageid"之一',
        ),
        notitle: wgULS('参数"title"必须被设置', '參數"title"必須被設置'),
        notoken: wgULS('参数"token"必须被设置', '參數"token"必須被設置'),
        nouser: wgULS('参数"user"必须被设置', '參數"user"必須被設置'),
    };
    $('.mw-rollback-link a').each(loop);
    const api = new mw.Api();
    let prompting = false;

    const handleRollback = async (anchor: HTMLElement): Promise<boolean> => {
        const self = $(anchor);
        const parent = self.parent();
        if (anchor.dataset.href === undefined) {
            loop(null, anchor);
        }
        if (!parent.find(self)[0]) {
            return false;
        }
        if (prompting || mw.config.get('wgRollbacking')) {
            return false;
        }
        const href = anchor.dataset.href;
        if (!href) {
            return false;
        }
        prompting = true;
        let rollbackSummary: string | null;
        try {
            rollbackSummary = await prompt();
        } finally {
            prompting = false;
        }
        if (rollbackSummary !== null) {
            let url: URL;
            try {
                url = new URL(href, location.origin);
            } catch {
                return false;
            }
            const indicator = createLoadingIndicator();
            self.replaceWith(indicator);
            const rbing = $(indicator);
            $('.mw-rollback-link a').not(rbing).css({
                color: '#aaa',
                'text-decoration': 'none',
            });
            mw.config.set('wgRollbacking', true);
            const { summary, markbot } = getRollbackOptions(url, rollbackSummary);
            if (url.searchParams.has('from')) {
                try {
                    const articlePath = mw.config.get('wgArticlePath') ?? '/wiki/$1';
                    await api.postWithToken('rollback', {
                        action: 'rollback',
                        assertuser: mw.config.get('wgUserName') ?? undefined,
                        title: getRollbackPageTitle(url, articlePath) ?? undefined,
                        user: url.searchParams.get('from') ?? undefined,
                        summary,
                        markbot,
                        format: 'json',
                    });
                    const countdown = document.createElement('span');
                    countdown.id = 'rbcount';
                    countdown.textContent = '3';
                    rbing
                        .css('color', 'green')
                        .empty()
                        .append(
                            document.createTextNode(`成功！${wgULS('将在', '將在')}`),
                            countdown,
                            document.createTextNode(`秒${wgULS('内刷新', '內重新整理')}`),
                        );
                    exit();
                } catch (error) {
                    const errorText = formatRollbackError(error, possibleError);
                    rbing
                        .css('color', 'red')
                        .empty()
                        .append(document.createTextNode(`${wgULS('错误', '錯誤')}：${errorText}`));
                    mw.config.set('wgRollbacking', false);
                }
            } else {
                url.searchParams.set('summary', summary);
                window.open(url, '_self');
            }
        }
        return false;
    };

    $(document.body).on('click', event => {
        const target = event.target;
        if (!(target instanceof HTMLElement)) {
            return true;
        }
        const anchor = target.closest<HTMLElement>('.mw-rollback-link a');
        if (!anchor || $(anchor).closest('.jquery-confirmable-button-no')[0]) {
            return true;
        }
        event.preventDefault();
        void handleRollback(anchor);
        return false;
    });

    $(document.body).on('keydown', event => {
        if (event.key !== 'Enter' && event.key !== ' ') {
            return;
        }
        const target = event.target;
        if (
            !(target instanceof HTMLElement) ||
            !target.matches('.mw-rollback-link a[role="button"]')
        ) {
            return;
        }
        event.preventDefault();
        void handleRollback(target);
    });

    const changesList = document.querySelector('.mw-changeslist');
    if (changesList) {
        const observer = new MutationObserver(mutations => {
            mutations.forEach(mutation => {
                mutation.addedNodes.forEach(node => {
                    if (!(node instanceof HTMLElement)) {
                        return;
                    }
                    const $rollbackLinks = $(node)
                        .find('.mw-rollback-link a:not([data-href])')
                        .addBack('.mw-rollback-link a:not([data-href])');
                    $rollbackLinks.each(loop);
                });
            });
        });
        observer.observe(changesList, { childList: true, subtree: true });
    }
});
// </pre>
