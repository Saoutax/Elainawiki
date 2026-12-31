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

const prepareVariantSave = async (
    api: VariantSaveApi,
    targets: VariantTarget[],
    user: string | undefined,
    watchlist: string,
    sourceRevision?: { title: string; revision: number },
): Promise<(getText: (source: string) => string | undefined) => Promise<VariantSaveFailure[]>> => {
    const guards = new Map<string, RevisionGuard>();
    if (sourceRevision) {
        const data = record(
            await api.get({
                action: 'query',
                prop: 'info',
                titles: sourceRevision.title,
                formatversion: 2,
                assertuser: user,
            }),
        );
        const pages = record(data?.query)?.pages;
        const page = Array.isArray(pages) && pages.length === 1 ? record(pages[0]) : undefined;
        if (page?.lastrevid !== sourceRevision.revision) {
            throw new Error('Source revision has changed');
        }
    }
    for (const { title } of targets) {
        if (guards.has(title)) {
            throw new Error(`Duplicate target: ${title}`);
        }
        const data = record(
            await api.get({
                action: 'query',
                prop: 'info',
                titles: title,
                formatversion: 2,
                assertuser: user,
            }),
        );
        const pages = record(data?.query)?.pages;
        const page = Array.isArray(pages) && pages.length === 1 ? record(pages[0]) : undefined;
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
                submittedText.set(source, text);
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
                completed.add(title);
            } catch (error) {
                failures.push({ title, reason: error });
            }
        }
        return failures;
    };
};

export { getVariantBasePage, prepareVariantSave };
