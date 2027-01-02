const SECRET_PARAM_PATTERN = /(lgpassword|password|token)=([^&\s]+)/giu;

const redactSecrets = (text: string): string =>
    text.replaceAll(SECRET_PARAM_PATTERN, '$1=[REDACTED]');

/**
 * Strip potentially sensitive HTTP request/response payloads (such as mwn's
 * `request.data` containing URL-encoded `lgpassword`) while preserving error
 * message, code, stack, and sanitized cause.
 */
export const sanitizeError = (error: unknown, seen = new WeakSet<object>()): Error => {
    if (error instanceof Error) {
        if (seen.has(error)) {
            return new Error(redactSecrets(error.message));
        }
        seen.add(error);
        const sanitized = new Error(redactSecrets(error.message));
        sanitized.name = error.name;
        if (error.stack) {
            sanitized.stack = redactSecrets(error.stack);
        }
        if ('code' in error && (typeof error.code === 'string' || typeof error.code === 'number')) {
            Object.assign(sanitized, { code: error.code });
        }
        if ('cause' in error && error.cause !== undefined) {
            sanitized.cause = sanitizeError(error.cause, seen);
        }
        return sanitized;
    }

    if (typeof error === 'string') {
        return new Error(redactSecrets(error));
    }

    if (error && typeof error === 'object') {
        const message =
            'message' in error && typeof error.message === 'string'
                ? error.message
                : 'info' in error && typeof error.info === 'string'
                  ? error.info
                  : String(error);
        const sanitized = new Error(redactSecrets(message));
        if ('code' in error && (typeof error.code === 'string' || typeof error.code === 'number')) {
            Object.assign(sanitized, { code: error.code });
        }
        return sanitized;
    }

    return new Error(redactSecrets(String(error)));
};
