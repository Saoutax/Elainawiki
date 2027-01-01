import type { DateTimeFormatOptions, Key } from './schema';

export const CUSTOM_OPTION = '__custom__';

export interface LinkNewWindowOption {
    key: string;
    label: string;
}

export const linkNewWindowOptions: LinkNewWindowOption[] = [
    { key: 'lastContrib', label: '最近一组编辑' },
    { key: 'sinceMe', label: '自我上次编辑以来' },
    { key: 'edit', label: '编辑与移动' },
    { key: 'history', label: '历史记录' },
    { key: 'diff', label: '差异与撤销' },
    { key: 'talk', label: '讨论页' },
    { key: 'user', label: '用户与贡献' },
    { key: 'search', label: '搜索与外部统计' },
    { key: 'tools', label: '页面工具' },
    { key: 'admin', label: '管理与巡查' },
];

const knownLinkKeys = new Set(linkNewWindowOptions.map(item => item.key));

export const extractLinksNewWindow = (
    value: Record<string, boolean>,
): { selected: string[]; extra: Record<string, boolean> } => {
    const selected: string[] = [];
    const extra: Record<string, boolean> = {};
    for (const item of linkNewWindowOptions) {
        if (value[item.key]) {
            selected.push(item.key);
        }
    }
    for (const [k, v] of Object.entries(value)) {
        if (!knownLinkKeys.has(k)) {
            extra[k] = v;
        }
    }
    return { selected, extra };
};

export const buildLinksNewWindow = (
    selected: string[],
    extra: Record<string, boolean> = {},
): Record<string, boolean> => {
    const picked = new Set(selected);
    const result: Record<string, boolean> = {};
    for (const item of linkNewWindowOptions) {
        if (picked.has(item.key)) {
            result[item.key] = true;
        }
    }
    for (const [k, v] of Object.entries(extra)) {
        if (!knownLinkKeys.has(k)) {
            result[k] = v;
        }
    }
    return result;
};

export interface LocalePreset {
    value: string;
    label: string;
}

export const localePresets: LocalePreset[] = [
    { value: '', label: '跟随浏览器默认' },
    { value: 'zh-CN', label: '简体中文（zh-CN）' },
    { value: 'zh-TW', label: '繁體中文（zh-TW）' },
    { value: 'zh-HK', label: '繁體中文（香港，zh-HK）' },
    { value: 'ja', label: '日本語（ja）' },
    { value: 'en-US', label: 'English (US, en-US)' },
    { value: 'en-GB', label: 'English (UK, en-GB)' },
    { value: CUSTOM_OPTION, label: '自定义语言代码…' },
];

const presetLocaleValues = new Set(
    localePresets.filter(item => item.value !== CUSTOM_OPTION).map(item => item.value),
);

export const matchLocalePreset = (locale: string): string =>
    presetLocaleValues.has(locale) ? locale : CUSTOM_OPTION;

export type FormatterKey =
    | 'dateTimeFormatterOptions'
    | 'dateFormatterOptions'
    | 'timeFormatterOptions';

export const isFormatterKey = (key: Key): key is FormatterKey =>
    key === 'dateTimeFormatterOptions' ||
    key === 'dateFormatterOptions' ||
    key === 'timeFormatterOptions';

export interface FormatterPreset {
    id: string;
    description: string;
    options: DateTimeFormatOptions;
}

export const formatterPresets: Record<FormatterKey, FormatterPreset[]> = {
    dateTimeFormatterOptions: [
        {
            id: 'default',
            description: '标准（默认）',
            options: { dateStyle: 'medium', timeStyle: 'short' },
        },
        {
            id: 'short',
            description: '紧凑数字',
            options: { dateStyle: 'short', timeStyle: 'short' },
        },
        {
            id: 'with-seconds',
            description: '标准含秒',
            options: { dateStyle: 'medium', timeStyle: 'medium' },
        },
        {
            id: 'long',
            description: '完整日期',
            options: { dateStyle: 'long', timeStyle: 'short' },
        },
        {
            id: 'weekday',
            description: '含星期',
            options: { dateStyle: 'full', timeStyle: 'short' },
        },
        {
            id: 'numeric-24h',
            description: '补零数字（24 小时制）',
            options: {
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
            },
        },
        {
            id: 'numeric-24h-sec',
            description: '补零数字含秒（24 小时制）',
            options: {
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: false,
            },
        },
    ],
    dateFormatterOptions: [
        {
            id: 'default',
            description: '完整年月日（默认）',
            options: { year: 'numeric', month: 'long', day: 'numeric' },
        },
        {
            id: 'numeric',
            description: '补零数字',
            options: { year: 'numeric', month: '2-digit', day: '2-digit' },
        },
        {
            id: 'short',
            description: '简洁数字',
            options: { dateStyle: 'short' },
        },
        {
            id: 'medium',
            description: '中等格式',
            options: { dateStyle: 'medium' },
        },
        {
            id: 'weekday',
            description: '含星期',
            options: { dateStyle: 'full' },
        },
        {
            id: 'month-day',
            description: '仅月日',
            options: { month: 'short', day: 'numeric' },
        },
    ],
    timeFormatterOptions: [
        {
            id: 'default',
            description: '时:分（默认）',
            options: { hour: '2-digit', minute: '2-digit' },
        },
        {
            id: 'with-seconds',
            description: '时:分:秒',
            options: { hour: '2-digit', minute: '2-digit', second: '2-digit' },
        },
        {
            id: '24h',
            description: '24 小时制 时:分',
            options: { hour: '2-digit', minute: '2-digit', hour12: false },
        },
        {
            id: '24h-sec',
            description: '24 小时制 时:分:秒',
            options: { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false },
        },
        {
            id: '12h',
            description: '12 小时制 时:分',
            options: { hour: '2-digit', minute: '2-digit', hour12: true },
        },
    ],
};

const normalizeValue = (value: unknown): unknown => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return value;
    }
    const keys = Object.keys(value).sort();
    const out: Record<string, unknown> = {};
    for (const k of keys) {
        const entry = Reflect.get(value, k) as unknown;
        if (entry !== undefined) {
            out[k] = normalizeValue(entry);
        }
    }
    return out;
};

export const sameValue = (a: unknown, b: unknown): boolean =>
    JSON.stringify(normalizeValue(a)) === JSON.stringify(normalizeValue(b));

export const matchFormatterPreset = (key: FormatterKey, value: DateTimeFormatOptions): string =>
    formatterPresets[key].find(preset => sameValue(preset.options, value))?.id ?? CUSTOM_OPTION;

export const resolveFormatterPreset = (
    key: FormatterKey,
    presetId: string,
    custom?: DateTimeFormatOptions,
): DateTimeFormatOptions => {
    if (presetId === CUSTOM_OPTION && custom) {
        return { ...custom };
    }
    const match = formatterPresets[key].find(preset => preset.id === presetId);
    const fallback = formatterPresets[key][0];
    return match ? { ...match.options } : fallback ? { ...fallback.options } : {};
};

export const SAMPLE_DATE = new Date(2026, 7, 5, 18, 5, 9);

export const formatSample = (options: DateTimeFormatOptions, locale: string): string => {
    const tag = locale.trim() || undefined;
    try {
        return new Intl.DateTimeFormat(tag, options).format(SAMPLE_DATE);
    } catch {
        try {
            return new Intl.DateTimeFormat(undefined, options).format(SAMPLE_DATE);
        } catch {
            return '自定义格式';
        }
    }
};
