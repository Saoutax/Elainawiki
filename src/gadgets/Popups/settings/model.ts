import { sameValue } from './options';
import { defaults, type Field, fields, type Preferences } from './schema';

export const parseValue = (field: Field, input: unknown): unknown => {
    const sample = defaults[field.key];
    const value =
        typeof sample === 'object' && typeof input === 'string'
            ? (JSON.parse(input) as unknown)
            : input;
    if (typeof value !== typeof sample || value === null || Array.isArray(value)) {
        throw new Error('格式不正确');
    }
    if (
        typeof value === 'number' &&
        (!Number.isSafeInteger(value) || value < (field.min ?? 0) || value > 100000)
    ) {
        throw new Error(`请输入 ${String(field.min ?? 0)} 至 100000 的整数`);
    }
    if (field.choices && !field.choices.includes(String(value))) {
        throw new Error('请选择有效选项');
    }
    if (field.key.endsWith('Regexp')) {
        new RegExp(String(value), 'i').toString();
    }
    if (field.key === 'locale' && value) {
        new Intl.DateTimeFormat(String(value)).resolvedOptions();
    }
    if (field.key.endsWith('FormatterOptions') && typeof value === 'object') {
        new Intl.DateTimeFormat(undefined, value).resolvedOptions();
    }
    if (
        field.key === 'linksNewWindow' &&
        typeof value === 'object' &&
        Object.values(value).some(v => typeof v !== 'boolean')
    ) {
        throw new Error('请使用布尔值');
    }
    if (field.key === 'editCounterUrl' && value && !/^https:\/\//i.test(String(value))) {
        throw new Error('请输入 HTTPS 地址');
    }
    return value;
};
export const decode = (input: unknown): Preferences => {
    let raw = input;
    const result = { ...defaults };
    if (typeof raw === 'string') {
        if (!raw.trim()) {
            return result;
        }
        raw = JSON.parse(raw) as unknown;
    }
    if (raw && typeof raw === 'object') {
        for (const field of fields) {
            const v: unknown = Reflect.get(raw, field.key);
            if (v !== undefined) {
                Object.assign(result, { [field.key]: parseValue(field, v) });
            }
        }
    }
    return result;
};
export const decodeSafe = (input: unknown): Preferences => {
    let raw = input;
    const result = { ...defaults };
    if (typeof raw === 'string') {
        if (!raw.trim()) {
            return result;
        }
        try {
            raw = JSON.parse(raw) as unknown;
        } catch {
            return result;
        }
    }
    if (raw && typeof raw === 'object') {
        for (const field of fields) {
            const v: unknown = Reflect.get(raw, field.key);
            if (v !== undefined) {
                try {
                    Object.assign(result, { [field.key]: parseValue(field, v) });
                } catch {
                    /* Keep default for invalid or deprecated fields so remote sync can recover. */
                }
            }
        }
    }
    return result;
};
export const compact = (prefs: Preferences): string => {
    const diff: Partial<Preferences> = {};
    for (const { key } of fields) {
        if (!sameValue(prefs[key], defaults[key])) {
            Object.assign(diff, { [key]: prefs[key] });
        }
    }
    return JSON.stringify(diff);
};
export const merge = (base: Preferences, local: Preferences, remote: Preferences): Preferences => {
    const result = { ...remote };
    for (const { key } of fields) {
        if (sameValue(base[key], remote[key])) {
            Object.assign(result, { [key]: local[key] });
        }
    }
    return result;
};
