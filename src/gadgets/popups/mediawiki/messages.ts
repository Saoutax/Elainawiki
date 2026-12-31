const attempted = new Set<string>();

const cacheKey = (key: string) => `${mw.config.get('wgUserLanguage') ?? ''}:${key}`;

export const resetMessageAttempts = (): void => {
    attempted.clear();
};

export const ensureMessages = async (keys: string[]): Promise<void> => {
    const missing: string[] = [];
    for (const key of keys) {
        if (!key || missing.includes(key)) {
            continue;
        }
        if (mw.messages?.exists(key) || attempted.has(cacheKey(key))) {
            continue;
        }
        missing.push(key);
    }
    if (!missing.length) {
        return;
    }
    const api = new mw.Api();
    if (typeof api.loadMessagesIfMissing !== 'function') {
        return;
    }
    try {
        await api.loadMessagesIfMissing(missing);
        for (const key of missing) {
            attempted.add(cacheKey(key));
        }
    } catch {
        /* Leave keys unattempted so a later hover can retry when back online. */
    }
};

export const readMessage = (key: string, ...params: string[]): string => {
    if (!mw.messages?.exists(key)) {
        return '';
    }
    return mw
        .message(key, ...params)
        .text()
        .trim();
};

export const resolveGroupLabel = (group: string, gender = 'unknown'): string =>
    readMessage(`group-${group}-member`, gender) || readMessage(`group-${group}`) || group;

export const resolveDefaultRoleLabel = (gender = 'unknown'): string =>
    readMessage('group-user-member', gender) || readMessage('group-user') || '注册用户';

export const resolveGenderLabel = (gender: string): string =>
    readMessage(`gender-${gender}`) || (gender === 'female' ? '女' : '男');
