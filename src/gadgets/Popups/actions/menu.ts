import type { Target } from '../mediawiki/target';
import { cache, type Preview, request } from '../previews/load';
import type { Preferences } from '../settings/schema';

export interface Action {
    group: string;
    label: string;
    url?: string;
    run?: () => void | Promise<void>;
    shortcut?: string;
    newTab: boolean;
}
const perform = async (params: Record<string, string>) => {
    const api = new mw.Api();
    await api.postWithToken(params.action === 'watch' ? 'watch' : 'csrf', params);
    cache.clear();
    mw.notify('操作成功');
};
export const actions = (
    t: Target,
    p: Preferences,
    view: Preview | undefined,
    rights: string[],
    toggle: () => void,
    disable: () => void,
): Action[] => {
    const items: Action[] = [];
    const title = (t.kind === 'diff' || t.old) && view ? view.title : t.title;
    const parsed = mw.Title.newFromText(title);
    const admin = (right: string) => p.adminLinks && rights.includes(right);
    const full = p.structure !== 'shortmenus';
    let group = '页面';
    const add = (label: string, url: string, shortcut = '', id = '') =>
        items.push({
            label,
            url,
            shortcut,
            group,
            newTab: p.newWindows || Boolean(id && Reflect.get(p.linksNewWindow, id)),
        });
    const local = (label: string, run: () => void | Promise<void>, shortcut = '') =>
        items.push({ label, run, shortcut, group, newTab: false });
    const popupActions = () => {
        if (p.setupMenu) {
            group = '弹窗';
            local('切换本页预览', toggle);
            local('清空预览缓存', () => {
                cache.clear();
                mw.notify('缓存已清空');
            });
            local('本页禁用', disable);
        }
    };
    if (t.unresolvedRevision && !view?.revision) {
        popupActions();
        return items;
    }
    const page = (params: Record<string, string> = {}) => mw.util.getUrl(title, params);
    const special = (name: string, target = title) => mw.util.getUrl(`Special:${name}/${target}`);

    const rev = /^\d+$/.test(t.old) ? t.old : String(view?.revision ?? '');
    add('编辑', page({ action: 'edit' }), 'e', 'edit');
    add('历史', page({ action: 'history' }), 'h', 'history');
    if (p.lastEditLink) {
        add('最近编辑', page({ diff: 'cur', oldid: 'prev' }), '/', 'diff');
    }
    if (view && view.title !== title && p.appendRedirNavLinks) {
        add('编辑目标页', mw.util.getUrl(view.title, { action: 'edit' }), '', 'edit');
        add('目标页历史', mw.util.getUrl(view.title, { action: 'history' }), '', 'history');
    }
    if (t.rcid && admin('patrol')) {
        add('巡查', page({ rcid: t.rcid }), '', 'admin');
    }
    if (t.kind === 'diff' && view?.revision) {
        add('感谢', special('Thanks', String(view.revision)), '', 'diff');
    }
    if (rev && p.historicalLinks && (t.old || t.diff)) {
        add('编辑此版本', page({ action: 'edit', oldid: rev }), '', 'edit');
        add(
            '撤销',
            page({
                action: 'edit',
                undo: view?.revision ? String(view.revision) : rev,
                undoafter: String(view?.previous ?? ''),
            }),
            '',
            'diff',
        );
        local('回退到此版本', async () => {
            const previous = t.diff === 'prev';
            const chosen = previous ? String(view?.previous ?? '') : rev;
            if (!/^\d+$/.test(chosen)) {
                mw.notify('无法确定目标版本');
                return;
            }
            const version = (
                await request(
                    { prop: 'revisions', rvprop: 'user|timestamp|ids', revids: chosen },
                    new AbortController().signal,
                )
            ).query?.pages?.[0];
            const record = version?.revisions?.[0];
            if (!record || String(record.revid) !== chosen || version?.title !== title) {
                mw.notify('目标版本与页面不符');
                return;
            }
            let summary = (previous ? p.revertToPreviousSummary : p.revertSummary).replace(
                '%s',
                rev,
            );
            if (record.timestamp && record.user) {
                const values =
                    previous || t.diff
                        ? [rev, record.timestamp, record.user]
                        : [record.timestamp, record.user, chosen];
                const pattern = previous
                    ? p.queriedRevertToPreviousSummary
                    : t.diff
                      ? p.queriedRevertSummary
                      : p.extendedRevertSummary;
                if (pattern) {
                    summary = pattern.replace(
                        /\$([123])/g,
                        (_, id: string) => values[Number(id) - 1] ?? '',
                    );
                }
            }
            const text = p.revertSummaryPrompt ? window.prompt('回退摘要', summary) : summary;
            if (text !== null) {
                location.assign(
                    page({
                        action: 'edit',
                        oldid: chosen,
                        summary: text,
                        ...(p.minorReverts ? { minor: '1' } : {}),
                    }),
                );
            }
        });
    }
    if (full) {
        add('历史订阅', page({ action: 'history', feed: 'rss' }), '', 'history');
        add(
            '编辑者统计',
            `https://xtools.wmcloud.org/articleinfo/${location.hostname}/${encodeURIComponent(title)}`,
            '',
            'search',
        );
        const compare = async (mine: boolean) => {
            const q = await request(
                {
                    titles: title,
                    prop: 'revisions',
                    rvlimit: Math.min(50, p.historyLimit),
                    rvprop: 'ids|user',
                },
                new AbortController().signal,
                30000,
            );
            const revisions = q.query?.pages?.[0]?.revisions ?? [];
            const last = revisions.find(r =>
                mine ? r.user === mw.config.get('wgUserName') : r.user !== revisions[0]?.user,
            );
            if (!last) {
                mw.notify('未找到可比较的版本');
                return;
            }
            const href = page({ diff: 'cur', oldid: String(last.revid) });
            if (p.newWindows || (mine ? p.linksNewWindow.sinceMe : p.linksNewWindow.lastContrib)) {
                window.open(href, '_blank', 'noopener');
            } else {
                location.assign(href);
            }
        };
        local('最近一组编辑', () => compare(false));
        if (!mw.user.isAnon()) {
            local('自我上次编辑以来', () => compare(true));
        }
        add('原始文本', page({ action: 'raw' }), '', 'tools');
        add('仅正文', page({ action: 'render' }), '', 'tools');
        add('站内搜索', special('Search'), '', 'search');
        add(
            '全域搜索',
            `https://global-search.toolforge.org/?q=${encodeURIComponent(title)}`,
            '',
            'search',
        );
        add(
            '网页搜索',
            `https://www.google.com/search?q=${encodeURIComponent(title)}`,
            '',
            'search',
        );
        add('清除缓存', page({ action: 'purge' }), 'p', 'tools');
        local('空编辑', () => perform({ action: 'edit', title, appendtext: '', nocreate: '1' }));
    }
    add('链入页面', special('WhatLinksHere'), 'l', 'tools');
    add('相关更改', special('RecentChangesLinked'), 'r', 'tools');
    if (rights.includes('move')) {
        add('移动', special('MovePage'), 'm', 'edit');
    }
    if (!mw.user.isAnon()) {
        local('监视', () => perform({ action: 'watch', titles: title }), 'w');
        local('取消监视', () => perform({ action: 'watch', titles: title, unwatch: '1' }));
    }
    const talk = parsed?.getTalkPage()?.getPrefixedText();
    const subject = parsed?.getSubjectPage()?.getPrefixedText();
    if (talk) {
        group = '讨论';
        if (talk !== title) {
            add('讨论页', mw.util.getUrl(talk), 't', 'talk');
            add('编辑讨论页', mw.util.getUrl(talk, { action: 'edit' }), '', 'talk');
        } else if (subject) {
            add('查看条目', mw.util.getUrl(subject), 'a', 'talk');
            add('编辑条目', mw.util.getUrl(subject, { action: 'edit' }), '', 'talk');
        }
        add('添加话题', mw.util.getUrl(talk, { action: 'edit', section: 'new' }), '+', 'talk');
    }
    if (t.user) {
        group = '用户';
        add('用户页', mw.util.getUrl(`User:${t.user}`), 'u', 'user');
        add('用户子页', special('PrefixIndex', `User:${t.user}/`), '', 'user');
        add(
            '留言',
            mw.util.getUrl(`User talk:${t.user}`, { action: 'edit', section: 'new' }),
            '',
            'user',
        );
        add('贡献', special('Contributions', t.user), 'c', 'user');
        add('用户日志', mw.util.getUrl('Special:Log', { user: t.user }), '', 'user');
        if (mw.util.isIPAddress(t.user)) {
            add(
                'IP 信息',
                `https://search.arin.net/rdap/?query=${encodeURIComponent(t.user)}`,
                '',
                'user',
            );
        } else {
            add('发送邮件', special('EmailUser', t.user), '', 'user');
        }
        const counter =
            p.editCounterTool === 'custom'
                ? p.editCounterUrl.replace('$1', encodeURIComponent(t.user))
                : `https://xtools.wmcloud.org/${p.editCounterTool === 'supercount' ? 'sc' : 'ec'}/${location.hostname}/${encodeURIComponent(t.user)}`;
        if (/^https:\/\//i.test(counter)) {
            add('编辑统计', counter, '#', 'search');
        }
    }
    group = '管理';
    if (admin('protect')) {
        add('保护或解除保护', page({ action: 'protect' }), '', 'admin');
        add('保护日志', mw.util.getUrl('Special:Log/protect', { page: title }), '', 'admin');
    }
    if (admin('delete')) {
        add('删除', page({ action: 'delete' }), '', 'admin');
        add('恢复', special('Undelete'), '', 'admin');
        add('删除日志', mw.util.getUrl('Special:Log/delete', { page: title }), '', 'admin');
    }
    if (t.user && admin('block')) {
        add('封禁', special('Block', t.user), '', 'admin');
        add('解除封禁', special('Unblock', t.user), '', 'admin');
        add(
            '封禁日志',
            mw.util.getUrl('Special:Log/block', { page: `User:${t.user}` }),
            '',
            'admin',
        );
    }
    if (t.user && admin('deletedhistory')) {
        add('已删除贡献', special('DeletedContributions', t.user), '', 'admin');
    }
    popupActions();
    return items;
};
