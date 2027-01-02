<script setup lang="ts">
import {
    CdxButton,
    CdxCheckbox,
    CdxDialog,
    CdxField,
    CdxMessage,
    CdxTextArea,
    CdxTextInput,
} from '@wikimedia/codex';
import { computed, ref, watch } from 'vue';
import type { AivcConfig } from './index';
import { prepareVariantSave } from './variant-save';
import { escapeWikitext, extractParsedStar, REGEXP, restoreWikitext } from './wikitext';

const OPENCC_URL = 'https://fastly.jsdelivr.net/npm/opencc-js@1.4.2/dist/umd/full.js';
const OPENCC_INTEGRITY = 'sha384-cKTJQkVHLwFA1XQATuNYZWw3nqczFzkXaVXvA0RLP8DmLDj33hR0ec2v4BNkJeFN';

const OPENCC_LOCALES: Record<string, string | undefined> = {
    'zh-hans': 'cn',
    'zh-cn': 'cn',
    'zh-sg': 'cn',
    'zh-my': 'cn',
    'zh-hant': 't',
    'zh-tw': 'twp',
    'zh-hk': 'hk',
    'zh-mo': 'hk',
};

let openccPromise: Promise<void> | undefined;

const loadOpenCC = (): Promise<void> => {
    if (window.OpenCC) {
        return Promise.resolve();
    }
    if (openccPromise) {
        return openccPromise;
    }
    openccPromise = new Promise<void>((resolve, reject) => {
        const script = Object.assign(document.createElement('script'), {
            src: OPENCC_URL,
            integrity: OPENCC_INTEGRITY,
            crossOrigin: 'anonymous',
        });
        script.addEventListener('load', () => resolve(), { once: true });
        script.addEventListener(
            'error',
            () => {
                openccPromise = undefined;
                reject(new Error('Failed to load OpenCC'));
            },
            { once: true },
        );
        document.head.append(script);
    });
    return openccPromise;
};

const props = defineProps<{
    open: boolean;
    config: AivcConfig;
    prepopContent: string;
    basepage: string;
    pageName: string;
    user?: string;
    sourceRevision?: number;
}>();
const emit = defineEmits<{ close: [] }>();
const msg = wgULS;
const api = new mw.Api();
const original = ref(props.prepopContent);
const mainVariants = ref(props.config.main.join(';'));
const depVariants = ref(
    Object.entries(props.config.dependent)
        .map(([key, value]) => `${key}:${value}`)
        .join(';'),
);
const noteTA = ref(
    Object.entries(props.config.noteTA)
        .map(([key, value]) => `${key}=${value}`)
        .join('|'),
);
const useOpenCC = ref(props.config.useOpenCC);
const stage = ref<'config' | 'confirm'>('config');
const busy = ref(false);
const error = ref('');
const readOnly = ref(false);
const quickDiff = ref(window.InPageEdit?.quickDiff);
const variants = ref<Array<{ variant: string; text: string; dependent: string[] }>>([]);
let savePreview: Awaited<ReturnType<typeof prepareVariantSave>> | undefined;
let totalTargets = 0;

watch(
    () => props.open,
    open => {
        if (open) {
            stage.value = 'config';
            error.value = '';
        }
    },
);
const primaryAction = computed(() => ({
    label: stage.value === 'config' ? msg('继续', '繼續') : msg('确认', '確認'),
    actionType: 'progressive' as const,
    disabled: busy.value,
}));
const defaultAction = computed(() => ({
    label: stage.value === 'config' ? '取消' : '返回',
    disabled: busy.value,
}));
const close = () => {
    if (!busy.value) {
        emit('close');
    }
};
const back = () => {
    if (busy.value) {
        return;
    }
    if (stage.value === 'config') {
        close();
    } else {
        stage.value = 'config';
        error.value = '';
    }
};
const variantPage = (variant: string): string =>
    variant === '(main)' ? props.basepage : `${props.basepage}/${variant}`;

const applyOpenCC = (text: string, variant: string): string => {
    const occVariant = OPENCC_LOCALES[variant.toLowerCase()];
    if (!occVariant || !window.OpenCC) {
        return text;
    }
    const mappings: string[] = [];
    let t = text.replace(
        REGEXP.noOCC,
        (_, c: string) => `<!--noOCC-->${mappings.push(c) - 1}<!--/noOCC-->`,
    );
    t = window.OpenCC.Converter({ from: occVariant, to: occVariant })(t);
    return t.replace(
        REGEXP.noOCC,
        (_, i: string) => `<!--noOCC-->${mappings[Number(i)] ?? ''}<!--/noOCC-->`,
    );
};

const generate = async () => {
    const main = mainVariants.value
        .split(';')
        .map(v => v.trim())
        .filter(Boolean);
    if (main.length === 0) {
        throw new Error(msg('请至少指定一个主要变体', '請至少指定一個主要變體'));
    }
    if (main.includes('(main)')) {
        throw new Error(msg('主页面不得作为主要变体', '主頁面不得作為主要變體'));
    }
    const dependent: Record<string, string> = {};
    for (const rawEntry of depVariants.value.split(';')) {
        const entry = rawEntry.trim();
        if (!entry) {
            continue;
        }
        const colonIdx = entry.indexOf(':');
        if (colonIdx === -1) {
            throw new Error(
                msg('依赖变体格式错误，请检查控制台', '依賴變體格式錯誤，請檢查控制臺'),
            );
        }
        const key = entry.slice(0, colonIdx).trim();
        const value = entry.slice(colonIdx + 1).trim();
        if (!key || !value) {
            throw new Error(
                msg('依赖变体格式错误，请检查控制台', '依賴變體格式錯誤，請檢查控制臺'),
            );
        }
        dependent[key] = value;
    }
    const dependentInv = new Map(main.map(v => [v, [v]]));
    for (const [variant, parent] of Object.entries(dependent)) {
        const list = dependentInv.get(parent);
        if (!list) {
            throw new Error(
                msg('依赖变体格式错误，请检查控制台', '依賴變體格式錯誤，請檢查控制臺'),
            );
        }
        list.push(variant);
    }
    const targets = [
        ...main.map(variant => ({
            title: variantPage(variant),
            source: variant,
            summary: `自动转换自[[${props.pageName}]]`,
        })),
        ...Object.entries(dependent).map(([variant, parent]) => ({
            title: variantPage(variant),
            source: parent,
            summary: `自动转换自[[${props.pageName}]]（同步${parent}）`,
        })),
    ];
    totalTargets = targets.length;
    try {
        savePreview = await prepareVariantSave(
            api,
            targets,
            props.user,
            props.config.watchlist,
            props.sourceRevision === undefined
                ? undefined
                : { title: props.pageName, revision: props.sourceRevision },
        );
    } catch (error_) {
        console.error('[VariantConverter] Cannot read target revisions', error_);
        error.value =
            error_ instanceof Error && error_.message === 'Source revision has changed'
                ? msg(
                      '原始页面已更新，请刷新页面后重试。',
                      '原始頁面已更新，請重新整理頁面後重試。',
                  )
                : msg('无法读取目标页面版本，未生成预览。', '無法讀取目標頁面版本，未產生預覽。');
        return;
    }
    if (useOpenCC.value && !window.OpenCC) {
        await loadOpenCC();
    }
    let escaped: ReturnType<typeof escapeWikitext>;
    try {
        escaped = escapeWikitext(original.value);
    } catch {
        throw new Error(
            msg(
                '暂不支持自动转换动态模板名、动态参数名或三花括号参数，请手动转换。',
                '暫不支援自動轉換動態模板名、動態參數名或三花括號參數，請手動轉換。',
            ),
        );
    }
    const { replaced, mappings } = escaped;
    quickDiff.value = window.InPageEdit?.quickDiff;
    variants.value = await Promise.all(
        main.map(async variant => {
            const result = await api.post({
                action: 'parse',
                assertuser: props.user,
                text: `{{NoteTA|${noteTA.value}}}<pre id="converted">-{}-${replaced}</pre>`,
                contentmodel: 'wikitext',
                prop: 'text',
                uselang: variant,
                disablelimitreport: true,
                pst: true,
            });
            const parsed = new DOMParser().parseFromString(
                extractParsedStar(result, 'text'),
                'text/html',
            );
            let converted = parsed.querySelector('#converted')?.textContent ?? '';
            if (useOpenCC.value) {
                converted = applyOpenCC(converted, variant);
            }
            const final = props.config.manualAction[variant]?.(converted) ?? converted;
            return {
                variant,
                text: restoreWikitext(final, mappings),
                dependent: dependentInv.get(variant) ?? [],
            };
        }),
    );
    readOnly.value = false;
    stage.value = 'confirm';
};
const submit = async () => {
    if (!savePreview) {
        throw new Error(msg('请先生成预览。', '請先產生預覽。'));
    }
    const failures = await savePreview(
        source => variants.value.find(({ variant }) => variant === source)?.text,
    );
    if (failures.length) {
        if (failures.length < totalTargets) {
            readOnly.value = true;
        }
        console.warn('[VariantConverter] Failed edits', failures);
        throw new Error(
            `${msg('未保存的页面（已成功的页面不会重复提交）：', '未儲存的頁面（已成功的頁面不會重複送出）：')}${failures.map(({ title }) => title).join('、')}`,
        );
    }
    readOnly.value = true;
    emit('close');
    mw.notify('保存成功！', {
        title: msg('自动繁简转换工具', '自動繁簡轉換工具'),
        type: 'success',
        tag: 'lr-aivc',
    });
    setTimeout(() => location.reload(), 730);
};
const run = async () => {
    if (busy.value) {
        return;
    }
    busy.value = true;
    error.value = '';
    try {
        await (stage.value === 'config' ? generate() : submit());
    } catch (error_) {
        console.error('[VariantConverter] Error:', error_);
        error.value = error_ instanceof Error ? error_.message : String(error_);
    } finally {
        busy.value = false;
    }
};
const compare = (variant: string, text: string) => {
    quickDiff.value?.({
        fromtitle: variantPage(variant),
        totext: text,
        pageName: variantPage(variant),
        isPreview: true,
    });
};
</script>

<template>
    <CdxDialog
        :open="open"
        :title="msg('自动繁简转换工具', '自動繁簡轉換工具')"
        :primary-action="primaryAction"
        :default-action="defaultAction"
        :use-close-button="true"
        close-button-label="关闭"
        class="aivc-dialog"
        @primary="run"
        @default="back"
        @update:open="!$event && close()"
    >
        <CdxMessage v-if="error" type="error">{{ error }}</CdxMessage>
        <div v-if="stage === 'config'" class="aivc-fields">
            <CdxField
                ><template #label>{{ msg('原始内容', '原始內容') }}</template
                ><CdxTextArea v-model="original" :disabled="busy" rows="6" autosize
            /></CdxField>
            <CdxField
                ><template #label>{{ msg('主要变体', '主要變體') }}</template
                ><CdxTextInput v-model="mainVariants" :disabled="busy"
            /></CdxField>
            <CdxField
                ><template #label>{{ msg('依赖变体', '依賴變體') }}</template
                ><CdxTextInput v-model="depVariants" :disabled="busy"
            /></CdxField>
            <CdxField
                ><template #label>{{ msg('NoteTA参数', 'NoteTA參數') }}</template
                ><CdxTextInput v-model="noteTA" :disabled="busy"
            /></CdxField>
            <CdxCheckbox v-model="useOpenCC" :disabled="busy">使用OpenCC</CdxCheckbox>
        </div>
        <div v-else class="aivc-fields">
            <p>{{ msg('请确认以下转换是否正确', '請確認以下轉換是否正確') }}：</p>
            <CdxField v-for="item in variants" :key="item.variant">
                <template #label>{{ item.variant }}</template>
                <CdxTextArea
                    v-model="item.text"
                    :readonly="readOnly"
                    :disabled="busy"
                    rows="6"
                    autosize
                />
                <div v-if="quickDiff" class="aivc-comparisons">
                    <CdxButton
                        v-for="v in item.dependent"
                        :key="v"
                        :disabled="busy"
                        @click="compare(v, item.text)"
                        >{{ msg('对比', '對比')
                        }}{{ v === '(main)' ? msg('主页面', '主頁面') : v }}</CdxButton
                    >
                </div>
            </CdxField>
        </div>
    </CdxDialog>
</template>
