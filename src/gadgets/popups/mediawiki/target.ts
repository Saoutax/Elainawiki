export interface Target {
    title: string;
    ns: number;
    user: string;
    hash: string;
    old: string;
    diff: string;
    kind: 'page' | 'diff' | 'history' | 'contribs' | 'backlinks' | 'footnote';
    rcid: string;
    unresolvedRevision?: boolean;
}
export const targetFor = (href: string): Target | null => {
    try {
        const url = new URL(href, location.href);
        if (url.origin !== location.origin) {
            return null;
        }
        const q = url.searchParams;
        const [prefix, suffix] = mw.config.get('wgArticlePath').split('$1');
        const article =
            prefix !== undefined &&
            url.pathname.startsWith(prefix) &&
            url.pathname.endsWith(suffix ?? '');
        const action = q.get('action');
        if (action && action !== 'view' && action !== 'history') {
            return null;
        }
        const hash = decodeURIComponent(url.hash.slice(1));
        let name =
            url.pathname === mw.config.get('wgScript')
                ? q.get('title')
                : article
                  ? decodeURIComponent(
                        url.pathname.slice(
                            prefix?.length,
                            url.pathname.length - (suffix?.length ?? 0),
                        ),
                    )
                  : null;
        let diff = q.get('diff') ?? '';
        let old = q.get('oldid') ?? '';
        let kind: Target['kind'] = action === 'history' ? 'history' : 'page';
        let unresolvedRevision = !name && Boolean(diff || old);
        const title = mw.Title.newFromText(
            name ?? (unresolvedRevision ? 'Special:PermanentLink' : ''),
        );
        if (!title) {
            return null;
        }
        name = title.getPrefixedText();
        let user = '';
        if (!unresolvedRevision && title.getNamespaceId() === -1) {
            const [special, ...parts] = title.getMainText().split('/');
            const subject = parts.length ? parts.join('/') : (q.get('target') ?? '');
            if (/^(Contributions|Contribs|用户贡献|用戶貢獻|贡献|貢獻)$/i.test(special ?? '')) {
                kind = 'contribs';
                user = subject;
                name = `User:${user}`;
            } else if (
                /^(WhatLinksHere|链入页面|連入頁面|链入页|链接至此的页面)$/i.test(special ?? '')
            ) {
                kind = 'backlinks';
                name = subject;
            } else if (/^(Diff|差异|差異)$/i.test(special ?? '')) {
                old = parts[0] ?? '';
                diff = parts[1] ?? 'prev';
                unresolvedRevision = true;
            } else if (/^(PermanentLink|永久链接|永久連結)$/i.test(special ?? '')) {
                old = subject;
                unresolvedRevision = true;
            } else {
                return null;
            }
        }
        if (diff) {
            kind = 'diff';
        }
        if (
            hash.startsWith('cite_note') &&
            url.pathname === location.pathname &&
            url.search === location.search
        ) {
            kind = 'footnote';
        }
        const parsed = mw.Title.newFromText(name);
        if (!parsed) {
            return null;
        }
        const ns = parsed.getNamespaceId();
        if (ns === 2 || ns === 3) {
            user = parsed.getMainText().split('/')[0] ?? '';
        }
        return {
            title: parsed.getPrefixedText(),
            user,
            ns,
            kind,
            diff,
            old,
            hash,
            rcid: q.get('rcid') ?? '',
            ...(unresolvedRevision ? { unresolvedRevision } : {}),
        };
    } catch {
        return null;
    }
};
