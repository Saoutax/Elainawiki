const VARIANT_PATH_RE = /^\/(?:wiki|zh(?:-[a-z]+)?)\/(.+)$/i;

const getRollbackOptions = (
    url: URL,
    summary: string,
): { summary: string; markbot: true | undefined } => ({
    summary: summary ? `${summary} // Rollback` : '',
    markbot: url.searchParams.get('bot') === '1' ? true : undefined,
});

const getRollbackPageTitle = (url: URL, articlePath = '/wiki/$1'): string | null => {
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
    const placeholderIdx = articlePath.indexOf('$1');
    if (placeholderIdx !== -1) {
        const prefix = articlePath.slice(0, placeholderIdx);
        const suffix = articlePath.slice(placeholderIdx + 2);
        if (
            decodedPath.startsWith(prefix) &&
            (suffix.length === 0 || decodedPath.endsWith(suffix))
        ) {
            const candidate = decodedPath.slice(
                prefix.length,
                suffix.length > 0 ? decodedPath.length - suffix.length : undefined,
            );
            if (candidate) {
                return candidate;
            }
        }
    }
    const match = decodedPath.match(VARIANT_PATH_RE);
    return match?.[1] ?? null;
};

const isOverRollbackLimit = (text: string, limit = 10): boolean => {
    const match = text.match(/\d+/);
    if (!match) {
        return false;
    }
    return Number.parseInt(match[0], 10) > limit;
};

const formatRollbackError = (error: unknown, possibleError: Record<string, string>): string => {
    if (error instanceof Error) {
        const stackLine = error.stack?.split('\n')[1]?.trim() ?? '';
        return `${error} ${stackLine}`.trim();
    }
    if (
        typeof error === 'object' &&
        error !== null &&
        Object.getPrototypeOf(error) === Object.prototype
    ) {
        return JSON.stringify(error);
    }
    if (typeof error === 'string' && Object.prototype.hasOwnProperty.call(possibleError, error)) {
        return possibleError[error] ?? error;
    }
    return String(error);
};

export { formatRollbackError, getRollbackOptions, getRollbackPageTitle, isOverRollbackLimit };
