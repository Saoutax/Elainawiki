(() => {
    interface GroupConfig {
        label: string;
        color: string;
        name: string;
    }

    interface CacheEntry {
        groups: string[];
        ts: number;
    }

    interface UserQueryResponse {
        query?: {
            users?: Array<{
                name?: string;
                missing?: boolean;
                groups?: string[];
            }>;
        };
    }

    const USER_GROUPS: Record<string, GroupConfig> = {
        bureaucrat: { label: '政', color: '#6610f2', name: '行政员' },
        sysop: { label: '管', color: '#ec407a', name: '管理员' },
        'interface-admin': {
            label: '界',
            color: '#f55b42',
            name: '界面管理员',
        },
        patroller: { label: '巡', color: '#f77f38', name: '巡查员' },
        autoreviewer: { label: '免', color: '#1aa179', name: '巡查豁免者' },
        bot: { label: '机', color: '#1e88e5', name: '机器人' },
        flood: { label: '机', color: '#1e88e5', name: '机器用户' },
        confirmed: { label: '确', color: '#009688', name: '确认用户' },
    };

    const GROUP_ORDER = Object.keys(USER_GROUPS);
    const cache = new Map<string, CacheEntry>();
    const CACHE_TTL = 5 * 60 * 1000;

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
            try {
                const data = (await new mw.Api().get({
                    action: 'query',
                    list: 'users',
                    ususers: uncached.slice(offset, offset + 50).join('|'),
                    usprop: 'groups',
                    formatversion: 2,
                })) as UserQueryResponse;

                for (const user of data.query?.users ?? []) {
                    if (user.name && (user.missing || user.groups)) {
                        const groups =
                            user.groups?.filter(g =>
                                Object.prototype.hasOwnProperty.call(USER_GROUPS, g),
                            ) ?? [];
                        result.set(user.name, groups);
                        cache.set(user.name, { groups, ts: Date.now() });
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

        const sup = document.createElement('sup');
        sup.style.cssText = 'font-size:85%;vertical-align:super;margin-left:2px;line-height:1';

        groups
            .sort((a, b) => GROUP_ORDER.indexOf(a) - GROUP_ORDER.indexOf(b))
            .forEach((group, i) => {
                const cfg = USER_GROUPS[group];
                if (!cfg) {
                    return;
                }
                const span = Object.assign(document.createElement('span'), {
                    textContent: cfg.label,
                    title: cfg.name,
                });
                span.style.cssText = `color:${cfg.color};cursor:help${i ? ';margin-left:1px' : ''}`;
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

        const linkMap = new Map<string, HTMLAnchorElement[]>();

        for (const link of links) {
            let name = '';

            if (link.classList.contains('mw-userlink')) {
                const m = link.getAttribute('href')?.match(/User:([^/?#]+)/);
                if (m?.[1]) {
                    try {
                        name = decodeURIComponent(m[1]).replace(/_/g, ' ');
                    } catch {
                        continue;
                    }
                }
            } else {
                name = link.textContent.trim();
            }

            if (!name) {
                continue;
            }
            if (!linkMap.has(name)) {
                linkMap.set(name, []);
            }
            linkMap.get(name)!.push(link);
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
                if (indicator && link.nextElementSibling?.tagName !== 'SUP') {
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
