const getRollbackOptions = (
    url: URL,
    summary: string,
): { summary: string; markbot: true | undefined } => ({
    summary: summary ? `${summary} // Rollback` : '',
    markbot: url.searchParams.get('bot') === '1' ? true : undefined,
});

export { getRollbackOptions };
