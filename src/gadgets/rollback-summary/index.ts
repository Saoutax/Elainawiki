// <pre>
import { createApp } from 'vue';
import { getRollbackOptions } from './options.js';
import RollbackDialog from './RollbackDialog.vue';

const prompt = (): Promise<string | null> =>
    new Promise(resolve => {
        const root = document.createElement('div');
        document.body.append(root);
        const app = createApp(RollbackDialog, {
            onFinish: (summary: string | null) => {
                app.unmount();
                root.remove();
                resolve(summary);
            },
        });
        app.mount(root);
    });

const noop = (): undefined => undefined;

const loop = (_: unknown, ele: HTMLElement): void => {
    const self = $(ele);
    if (self.data('href')) {
        return;
    }
    self.data('href', self.attr('href') ?? '')
        .removeAttr('href') // 取消拖动链接回退
        .attr('title', `${ele.title}（启用自定义摘要）`)
        .css('cursor', 'pointer')
        .append('<sup>+</sup>')
        .find('sup')
        .on('click', (e: JQuery.ClickEvent) => e.stopPropagation());
    if ($('.ns-special')[0] && self.text().includes('10')) {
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
    setInterval(() => {
        if (--count === 0) {
            window.location.reload();
        }
        rbcount.text(count > 0 ? count : '0');
    }, 1000);
};

const getPageTitle = (u: URL): string | null => {
    const titleParam = u.searchParams.get('title');
    if (titleParam) {
        return titleParam;
    }
    const match = decodeURIComponent(u.pathname).match(/^\/wiki\/(.+)$/);
    return match?.[1] ?? null;
};

$(() => {
    const wgUserGroups = mw.config.get('wgUserGroups') ?? [];
    if (!wgUserGroups.includes('sysop')) {
        return;
    }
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
    $(document.body).on('click', async event => {
        const target = event.target;
        if (
            !(target instanceof HTMLElement) ||
            !$(target).is('.mw-rollback-link a') ||
            $(target).closest('.jquery-confirmable-button-no')[0]
        ) {
            return true;
        }
        event.preventDefault();
        const self = $(target);
        const parent = self.parent();
        if (!self.data('href')) {
            loop(null, target);
        }
        if (!parent.find(self)[0]) {
            return false;
        }
        if (prompting || mw.config.get('wgRollbacking')) {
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
            const href = self.data('href');
            if (typeof href !== 'string') {
                return false;
            }
            const url = new URL(href, location.origin);
            self.replaceWith(
                `<span id="rbing"><img src="https://static.wikitide.net/elainawiki/4/42/Loading.gif" style="height: 1em; margin-top: -.25em;">${wgULS('正在回退中', '正在還原')}……</span>`,
            );
            const rbing = $('#rbing');
            $('.mw-rollback-link a').not(rbing).css({
                color: '#aaa',
                'text-decoration': 'none',
            });
            mw.config.set('wgRollbacking', true);
            const { summary, markbot } = getRollbackOptions(url, rollbackSummary);
            if (url.searchParams.has('from')) {
                try {
                    await api.post({
                        action: 'rollback',
                        assertuser: mw.config.get('wgUserName') ?? undefined,
                        title: getPageTitle(url) ?? undefined,
                        user: url.searchParams.get('from') ?? undefined,
                        summary,
                        markbot,
                        token: url.searchParams.get('token') ?? undefined,
                        format: 'json',
                    });
                    rbing
                        .css('color', 'green')
                        .html(
                            `成功！${wgULS('将在', '將在')}<span id="rbcount">3</span>秒${wgULS('内刷新', '內重新整理')}`,
                        );
                } catch (error) {
                    let errorText: string;
                    if (error instanceof Error) {
                        const stackLine = error.stack?.split('\n')[1]?.trim() ?? '';
                        errorText = `${error} ${stackLine}`.trim();
                    } else if ($.isPlainObject(error)) {
                        errorText = JSON.stringify(error);
                    } else if (typeof error === 'string' && Reflect.has(possibleError, error)) {
                        errorText = possibleError[error] ?? error;
                    } else {
                        errorText = String(error);
                    }
                    rbing
                        .css('color', 'red')
                        .html(
                            `${wgULS('错误', '錯誤')}：${errorText}。${wgULS('将在', '將在')}<span id="rbcount">3</span>${wgULS('秒内刷新', '秒內重新整理')}`,
                        );
                } finally {
                    exit();
                }
            } else {
                url.searchParams.set('summary', summary);
                window.open(url, '_self');
            }
        }
        return false;
    });
    new Image().src = 'https://static.wikitide.net/elainawiki/4/42/Loading.gif';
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
        observer.observe(changesList, { childList: true });
    }
});
// </pre>
