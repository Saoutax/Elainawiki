interface VariantTarget {
    title: string;
    source: string;
    summary: string;
}

interface RevisionGuard {
    baserevid?: number;
    nocreate?: true;
    createonly?: true;
}

interface VariantSaveFailure {
    title: string;
    reason: unknown;
}

interface VariantSaveApi {
    get: (params: Record<string, string | number | undefined>) => PromiseLike<unknown>;
    postWithToken: (
        token: string,
        params: Record<string, string | number | boolean | undefined>,
    ) => PromiseLike<unknown>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const record = (value: unknown): Record<string, unknown> | undefined =>
    isRecord(value) ? value : undefined;

const getVariantBasePage = (page: string, variants: string[]): string => {
    const slash = page.lastIndexOf('/');
    const languageVariants = [
        'zh',
        'zh-cn',
        'zh-tw',
        'zh-hk',
        'zh-mo',
        'zh-sg',
        'zh-my',
        'zh-hans',
        'zh-hant',
    ];
    return slash !== -1 &&
        [...variants, ...languageVariants].includes(page.slice(slash + 1)) &&
        page.slice(slash + 1) !== '(main)'
        ? page.slice(0, slash)
        : page;
};

const fetchPageInfos = async (
    api: VariantSaveApi,
    titles: string[],
    user: string | undefined,
): Promise<Map<string, Record<string, unknown>>> => {
    const pageMap = new Map<string, Record<string, unknown>>();
    const uniqueTitles = Array.from(new Set(titles));

    for (let offset = 0; offset < uniqueTitles.length; offset += 50) {
        const batch = uniqueTitles.slice(offset, offset + 50);
        const data = record(
            await api.get({
                action: 'query',
                prop: 'info',
                titles: batch.join('|'),
                formatversion: 2,
                assertuser: user,
            }),
        );
        const query = record(data?.query);
        const normalizedMap = new Map<string, string>();
        const normalized = query?.normalized;
        if (Array.isArray(normalized)) {
            for (const entry of normalized) {
                const item = record(entry);
                if (typeof item?.from === 'string' && typeof item.to === 'string') {
                    normalizedMap.set(item.from, item.to);
                }
            }
        }
        const pages = Array.isArray(query?.pages) ? query.pages : [];
        const byTitle = new Map<string, Record<string, unknown>>();
        for (const rawPage of pages) {
            const page = record(rawPage);
            if (page && typeof page.title === 'string') {
                byTitle.set(page.title, page);
            }
        }
        for (const requestedTitle of batch) {
            const resolvedTitle = normalizedMap.get(requestedTitle) ?? requestedTitle;
            const matched =
                byTitle.get(resolvedTitle) ??
                byTitle.get(requestedTitle) ??
                (pages.length === 1 && byTitle.size === 0 ? record(pages[0]) : undefined);
            if (matched) {
                pageMap.set(requestedTitle, matched);
            }
        }
    }

    return pageMap;
};

const prepareVariantSave = async (
    api: VariantSaveApi,
    targets: VariantTarget[],
    user: string | undefined,
    watchlist: string,
    sourceRevision?: { title: string; revision: number },
): Promise<(getText: (source: string) => string | undefined) => Promise<VariantSaveFailure[]>> => {
    const guards = new Map<string, RevisionGuard>();
    const seenTitles = new Set<string>();
    for (const { title } of targets) {
        if (seenTitles.has(title)) {
            throw new Error(`Duplicate target: ${title}`);
        }
        seenTitles.add(title);
    }

    const queryTitles = sourceRevision
        ? [sourceRevision.title, ...targets.map(t => t.title)]
        : targets.map(t => t.title);
    const pageMap = await fetchPageInfos(api, queryTitles, user);

    if (sourceRevision) {
        const sourcePage = pageMap.get(sourceRevision.title);
        if (sourcePage?.lastrevid !== sourceRevision.revision) {
            throw new Error('Source revision has changed');
        }
    }

    for (const { title } of targets) {
        const page = pageMap.get(title);
        if (sourceRevision?.title === title && page?.lastrevid !== sourceRevision.revision) {
            throw new Error('Source revision has changed');
        }
        if (page?.missing === true && !page.invalid) {
            guards.set(title, { createonly: true });
        } else if (
            typeof page?.lastrevid === 'number' &&
            Number.isSafeInteger(page.lastrevid) &&
            page.lastrevid > 0
        ) {
            guards.set(title, { baserevid: page.lastrevid, nocreate: true });
        } else {
            throw new Error(`Could not determine current revision: ${title}`);
        }
    }

    const completed = new Set<string>();
    const submittedText = new Map<string, string>();
    return async getText => {
        const failures: VariantSaveFailure[] = [];
        for (const { title, source, summary } of targets) {
            if (completed.has(title)) {
                continue;
            }
            try {
                const text = submittedText.get(source) ?? getText(source);
                if (text === undefined) {
                    throw new Error('Missing preview text');
                }
                const response = record(
                    await api.postWithToken('csrf', {
                        action: 'edit',
                        assertuser: user,
                        title,
                        text,
                        summary,
                        tags: 'VariantConverter|Automation tool',
                        watchlist,
                        ...guards.get(title),
                    }),
                );
                if (record(response?.edit)?.result !== 'Success') {
                    throw new Error('Edit was not confirmed');
                }
                // Latch text only after an edit actually succeeds so 100% failures remain editable.
                submittedText.set(source, text);
                completed.add(title);
            } catch (error) {
                failures.push({ title, reason: error });
            }
        }
        return failures;
    };
};

export { getVariantBasePage, prepareVariantSave };
