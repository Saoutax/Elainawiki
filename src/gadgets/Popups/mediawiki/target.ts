export interface Target {
    title: string;
    ns: number;
    user: string;
    hash: string;
    old: string;
    diff: string;
    kind: 'page' | 'diff' | 'history' | 'contribs' | 'backlinks' | 'footnote';
    rcid: string;
    variant?: string;
    unresolvedRevision?: boolean;
}
const safeDecode = (value: string): string => {
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
};
const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const RESERVED_PREFIXES = new Set(['w', 'wiki', 'api', 'rest', 'load', 'static', 'images']);
const CHINESE_VARIANT_PATH = /^\/(zh(?:-(?:hans|hant|cn|tw|hk|mo|sg|my))?)\/(.+)$/i;
const matchVariantPath = (pathname: string): { name: string; variant: string } | null => {
    const rawPattern = mw.config.get('wgVariantArticlePath');
    if (typeof rawPattern === 'string' && rawPattern.includes('$1') && rawPattern.includes('$2')) {
        const titleIndex = rawPattern.indexOf('$1');
        const variantIndex = rawPattern.indexOf('$2');
        const pattern = escapeRegExp(rawPattern)
            .replace('\\$1', '(.+)')
            .replace('\\$2', '([a-z]{2,3}(?:-[a-z0-9]{2,8})*)');
        const match = new RegExp(`^${pattern}$`, 'i').exec(pathname);
        if (match) {
            const rawTitle = titleIndex < variantIndex ? match[1] : match[2];
            const rawVariant = titleIndex < variantIndex ? match[2] : match[1];
            if (rawTitle && rawVariant && !RESERVED_PREFIXES.has(rawVariant.toLowerCase())) {
                return { name: decodeURIComponent(rawTitle), variant: rawVariant };
            }
        }
    }
    const fallback = CHINESE_VARIANT_PATH.exec(pathname);
    if (fallback?.[1] && fallback[2]) {
        return { name: decodeURIComponent(fallback[2]), variant: fallback[1] };
    }
    return null;
};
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
        const isRedlink = action === 'edit' && q.get('redlink') === '1';
        if (action && action !== 'view' && action !== 'history' && !isRedlink) {
            return null;
        }
        const hash = safeDecode(url.hash.slice(1));
        let variant = q.get('variant') ?? '';
        let name: string | null = null;
        if (url.pathname === mw.config.get('wgScript')) {
            name = q.get('title');
        } else if (article) {
            name = decodeURIComponent(
                url.pathname.slice(prefix?.length, url.pathname.length - (suffix?.length ?? 0)),
            );
        } else {
            const matched = matchVariantPath(url.pathname);
            if (matched) {
                name = matched.name;
                if (!variant) {
                    variant = matched.variant;
                }
            }
        }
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
                if (!subject) {
                    return null;
                }
                kind = 'contribs';
                user = subject;
                name = `User:${user}`;
            } else if (
                /^(WhatLinksHere|链入页面|連入頁面|链入页|链接至此的页面)$/i.test(special ?? '')
            ) {
                if (!subject) {
                    return null;
                }
                kind = 'backlinks';
                name = subject;
            } else if (/^(Diff|差异|差異)$/i.test(special ?? '')) {
                if (parts.length) {
                    old = parts[0] ?? '';
                    diff = parts[1] ?? 'prev';
                } else if (!old && !diff) {
                    return null;
                }
                unresolvedRevision = true;
            } else if (/^(PermanentLink|永久链接|永久連結)$/i.test(special ?? '')) {
                if (subject) {
                    old = subject;
                } else if (!old) {
                    return null;
                }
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
        if (kind !== 'contribs' && (ns === 2 || ns === 3)) {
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
            ...(variant ? { variant } : {}),
            ...(unresolvedRevision ? { unresolvedRevision } : {}),
        };
    } catch {
        return null;
    }
};
