interface Entry<T> {
    promise: Promise<T>;
    cancel: () => void;
    users: number;
    expires: number;
}
interface Cache<T> {
    read: (
        key: string,
        signal: AbortSignal,
        start: () => { result: Promise<T>; cancel: () => void },
        ttl?: number,
    ) => Promise<T>;
    clear: () => void;
}
export const createCache = <T>(limit = 100): Cache<T> => {
    const cache = new Map<string, Entry<T>>();
    const clear = () => {
        cache.clear();
    };
    const read = async (
        key: string,
        signal: AbortSignal,
        start: () => { result: Promise<T>; cancel: () => void },
        ttl = 300000,
    ): Promise<T> => {
        if (signal.aborted) {
            throw new Error('Cancelled');
        }
        let entry = cache.get(key);
        if (!entry || entry.expires <= Date.now()) {
            const { result, cancel } = start();
            const fresh: Entry<T> = { promise: result, cancel, users: 0, expires: Infinity };
            cache.set(key, fresh);
            fresh.promise = result.then(
                v => {
                    fresh.expires = Date.now() + ttl;
                    for (const [id, item] of cache) {
                        if (cache.size <= limit) {
                            break;
                        }
                        if (item.expires !== Infinity) {
                            cache.delete(id);
                        }
                    }
                    return v;
                },
                (error: unknown) => {
                    if (cache.get(key) === fresh) {
                        cache.delete(key);
                    }
                    throw error;
                },
            );
            fresh.promise.catch(() => undefined);
            entry = fresh;
        }
        const current = entry;
        current.users += 1;
        let released = false;
        let rejectAbort: ((reason?: unknown) => void) | undefined;
        const abortPromise = new Promise<never>((_, reject) => {
            rejectAbort = reject;
        });
        const release = () => {
            if (released) {
                return;
            }
            released = true;
            signal.removeEventListener('abort', onAbort);
            current.users -= 1;
            if (!current.users && current.expires === Infinity) {
                if (cache.get(key) === current) {
                    cache.delete(key);
                }
                current.cancel();
            }
        };
        const onAbort = () => {
            release();
            rejectAbort?.(new Error('Cancelled'));
        };
        signal.addEventListener('abort', onAbort, { once: true });
        try {
            return await Promise.race([current.promise, abortPromise]);
        } finally {
            release();
        }
    };
    return { clear, read };
};
