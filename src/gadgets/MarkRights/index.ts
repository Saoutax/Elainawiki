interface GroupConfig {
    label: string;
    color: string;
    darkColor: string;
    name: string;
}

interface CacheEntry {
    groups: string[];
    ts: number;
}

interface UserQueryResponse {
    query?: {
        normalized?: Array<{
            from?: string;
            to?: string;
        }>;
        users?: Array<{
            name?: string;
            missing?: boolean;
            invalid?: boolean;
            groups?: string[];
        }>;
    };
}

const getUserNamespacePrefixes = (): string[] => {
    const prefixes = new Set<string>(['user']);
    const nsIds = mw.config?.get?.('wgNamespaceIds') as Record<string, number> | undefined;
    if (nsIds && typeof nsIds === 'object') {
        for (const [name, id] of Object.entries(nsIds)) {
            if (id === 2 && name) {
                prefixes.add(name.toLowerCase());
            }
        }
    }
    return Array.from(prefixes);
};

const extractTitleFromUrl = (url: URL): string | null => {
    const titleParam = url.searchParams.get('title');
    if (titleParam) {
        return titleParam;
    }
    let decodedPath: string;
    try {
        decodedPath = decodeURIComponent(url.pathname);
    } catch {
        return null;
    }
    const articlePath = (mw.config?.get?.('wgArticlePath') as string | undefined) ?? '/wiki/$1';
    const placeholderIdx = articlePath.indexOf('$1');
    if (placeholderIdx !== -1) {
        const prefix = articlePath.slice(0, placeholderIdx);
        const suffix = articlePath.slice(placeholderIdx + 2);
        if (
            decodedPath.startsWith(prefix) &&
            (suffix.length === 0 || decodedPath.endsWith(suffix))
        ) {
            return decodedPath.slice(
                prefix.length,
                suffix.length > 0 ? decodedPath.length - suffix.length : undefined,
            );
        }
    }
    const variantMatch = decodedPath.match(/^\/(?:wiki|zh(?:-[a-z]+)?)\/(.+)$/i);
    return variantMatch?.[1] ?? null;
};

const extractUsername = (link: HTMLAnchorElement, userPrefixes: string[]): string | null => {
    if (!link.classList.contains('mw-userlink')) {
        const text = link.textContent?.trim() ?? '';
        return text || null;
    }
    const href = link.getAttribute('href');
    if (!href) {
        return null;
    }
    let url: URL;
    try {
        const base = globalThis.location?.href || 'https://example.invalid/';
        url = new URL(href, base);
    } catch {
        return null;
    }
    const rawTitle = extractTitleFromUrl(url);
    if (!rawTitle) {
        return null;
    }
    const colonIdx = rawTitle.indexOf(':');
    if (colonIdx === -1) {
        return null;
    }
    const nsPart = rawTitle.slice(0, colonIdx).replace(/\s+/g, '_').toLowerCase();
    if (!userPrefixes.includes(nsPart)) {
        return null;
    }
    const rest = rawTitle.slice(colonIdx + 1);
    const userPart = rest.split('/')[0] ?? '';
    const normalized = userPart.replace(/_/g, ' ').trim();
    return normalized || null;
};

(() => {
    const USER_GROUPS: Record<string, GroupConfig> = {
        bureaucrat: { label: '政', color: '#6610f2', darkColor: '#b388ff', name: '行政员' },
        sysop: { label: '管', color: '#d81b60', darkColor: '#ff7597', name: '管理员' },
        'interface-admin': {
            label: '界',
            color: '#d84315',
            darkColor: '#ff8a65',
            name: '界面管理员',
        },
        patroller: { label: '巡', color: '#e65100', darkColor: '#ffb74d', name: '巡查员' },
        autoreviewer: { label: '免', color: '#00796b', darkColor: '#4dd0a5', name: '巡查豁免者' },
        bot: { label: '机', color: '#1565c0', darkColor: '#64b5f6', name: '机器人' },
        flood: { label: '机', color: '#1565c0', darkColor: '#64b5f6', name: '机器用户' },
        confirmed: { label: '确', color: '#00796b', darkColor: '#4db6ac', name: '确认用户' },
    };

    const GROUP_ORDER = Object.keys(USER_GROUPS);
    const BADGE_CLASS = 'markrights-badge';
    const STYLE_ID = 'markrights-styles';
    const cache = new Map<string, CacheEntry>();
    const CACHE_TTL = 5 * 60 * 1000;
    let stylesInjected = false;

    const ensureStyles = (): void => {
        if (stylesInjected || document.getElementById?.(STYLE_ID)) {
            stylesInjected = true;
            return;
        }
        const entries = Object.entries(USER_GROUPS);
        const lightRules = entries
            .map(([group, cfg]) => `.${BADGE_CLASS}--${group}{color:${cfg.color}}`)
            .join('');
        const darkRules = entries
            .map(
                ([group, cfg]) =>
                    `:root:is(.skin-theme-clientpref-night,.skin-theme-clientpref-black) .${BADGE_CLASS}--${group}{color:${cfg.darkColor}}`,
            )
            .join('');
        const osDarkRules = entries
            .map(
                ([group, cfg]) =>
                    `:root.skin-theme-clientpref-os .${BADGE_CLASS}--${group}{color:${cfg.darkColor}}`,
            )
            .join('');
        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = [
            `.${BADGE_CLASS}{font-size:85%;vertical-align:super;margin-left:2px;line-height:1}`,
            `.${BADGE_CLASS}>span{cursor:help}`,
            `.${BADGE_CLASS}>span+span{margin-left:1px}`,
            lightRules,
            darkRules,
            `@media (prefers-color-scheme:dark){${osDarkRules}}`,
        ].join('');
        (document.head ?? document.documentElement)?.append?.(style);
        stylesInjected = true;
    };

    const getUserGroups = async (usernames: string[]): Promise<Map<string, string[]>> => {
        const uncached: string[] = [];
        const result = new Map<string, string[]>();

        for (const name of usernames) {
            const entry = cache.get(name);
            if (entry && Date.now() - entry.ts < CACHE_TTL) {
                result.set(name, entry.groups);
            } else {
                uncached.push(name);
            }
        }

        if (!uncached.length) {
            return result;
        }

        for (let offset = 0; offset < uncached.length; offset += 50) {
            const batch = uncached.slice(offset, offset + 50);
            try {
                const data = (await new mw.Api().get({
                    action: 'query',
                    list: 'users',
                    ususers: batch.join('|'),
                    usprop: 'groups',
                    formatversion: 2,
                })) as UserQueryResponse;

                const normalizedToOriginals = new Map<string, string[]>();
                for (const entry of data.query?.normalized ?? []) {
                    if (entry.from && entry.to) {
                        const list = normalizedToOriginals.get(entry.to) ?? [];
                        list.push(entry.from);
                        normalizedToOriginals.set(entry.to, list);
                    }
                }

                for (const user of data.query?.users ?? []) {
                    if (user.name && (user.missing || user.invalid || user.groups)) {
                        const groups =
                            user.groups?.filter(g =>
                                Object.prototype.hasOwnProperty.call(USER_GROUPS, g),
                            ) ?? [];
                        const ts = Date.now();
                        result.set(user.name, groups);
                        cache.set(user.name, { groups, ts });
                        for (const original of normalizedToOriginals.get(user.name) ?? []) {
                            result.set(original, groups);
                            cache.set(original, { groups, ts });
                        }
                    }
                }
            } catch (error) {
                console.warn('获取用户组信息失败:', error);
            }
        }

        return result;
    };

    const createIndicator = (groups: string[]): HTMLElement | null => {
        if (!groups?.length) {
            return null;
        }

        ensureStyles();

        const sup = document.createElement('sup');
        sup.className = BADGE_CLASS;

        [...groups]
            .sort((a, b) => GROUP_ORDER.indexOf(a) - GROUP_ORDER.indexOf(b))
            .forEach(group => {
                const cfg = USER_GROUPS[group];
                if (!cfg) {
                    return;
                }
                const span = Object.assign(document.createElement('span'), {
                    className: `${BADGE_CLASS}--${group}`,
                    textContent: cfg.label,
                    title: cfg.name,
                });
                sup.append(span);
            });

        return sup;
    };

    const processUserLinks = async (): Promise<void> => {
        const links = Array.from(
            document.querySelectorAll<HTMLAnchorElement>(
                '.mw-userlink:not([data-gp]), .plainlinks .userlink:not([data-gp])',
            ),
        );
        if (!links.length) {
            return;
        }

        const userPrefixes = getUserNamespacePrefixes();
        const linkMap = new Map<string, HTMLAnchorElement[]>();

        for (const link of links) {
            const name = extractUsername(link, userPrefixes);
            if (!name) {
                // Mark non-User / IP / unparseable links as processed so mutations never re-scan them.
                link.dataset.gp = '1';
                continue;
            }
            if (!linkMap.has(name)) {
                linkMap.set(name, []);
            }
            linkMap.get(name)!.push(link);
        }

        if (!linkMap.size) {
            return;
        }

        const groups = await getUserGroups(Array.from(linkMap.keys()));

        for (const [name, userLinks] of Array.from(linkMap)) {
            const resolved = groups.get(name);
            if (!resolved) {
                continue;
            }
            const indicator = createIndicator(resolved);
            for (const link of userLinks) {
                link.dataset.gp = '1';
                if (indicator && !link.nextElementSibling?.classList?.contains(BADGE_CLASS)) {
                    link.after(indicator.cloneNode(true));
                }
            }
        }
    };

    const selector = '.mw-userlink, .plainlinks .userlink';
    let pending = false;
    let running = false;
    const schedule = (): void => {
        pending = true;
        if (running) {
            return;
        }
        running = true;
        void (async () => {
            try {
                while (pending) {
                    pending = false;
                    await processUserLinks();
                }
            } finally {
                running = false;
            }
        })();
    };

    new MutationObserver(mutations => {
        if (
            mutations.some(m =>
                Array.from(m.addedNodes).some(
                    node =>
                        node instanceof Element &&
                        (node.matches(selector) || node.querySelector(selector)),
                ),
            )
        ) {
            schedule();
        }
    }).observe(document.body, { childList: true, subtree: true });
    schedule();
})();
