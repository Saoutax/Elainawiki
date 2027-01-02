<script setup lang="ts">
import {
    CdxButton,
    CdxCard,
    CdxCheckbox,
    CdxDialog,
    CdxIcon,
    CdxSelect,
    CdxTextInput,
    CdxToggleSwitch,
    type MenuItemData,
} from '@wikimedia/codex';
import { cdxIconEllipsis, cdxIconImage, cdxIconRestore } from '@wikimedia/codex-icons';
import { computed, reactive, ref, watch } from 'vue';
import { dialog, schedule } from '../app/manager';
import { decode, parseValue } from './model';
import {
    buildLinksNewWindow,
    CUSTOM_OPTION,
    extractLinksNewWindow,
    formatSample,
    type FormatterKey,
    formatterPresets,
    isFormatterKey,
    linkNewWindowOptions,
    localePresets,
    matchFormatterPreset,
    matchLocalePreset,
    resolveFormatterPreset,
    sameValue,
} from './options';
import {
    type DateTimeFormatOptions,
    defaults,
    type Field,
    fields,
    groups,
    type Key,
    type Preferences,
} from './schema';
import { prefs, save, saving, status, syncedVersion } from './sync';

const current = ref(0);
const search = ref('');
const draft = reactive<Record<string, string | boolean>>({});
const dirty = new Set<Key>();
const selectedNewWindow = ref<string[]>([]);
const extraNewWindow = ref<Record<string, boolean>>({});
const localeMode = ref('');
const customFormatters = reactive<Partial<Record<FormatterKey, DateTimeFormatOptions>>>({});
const error = ref('');
const confirmReset = ref(false);
const resetNotice = ref('');

const clearTransient = () => {
    if (error.value) {
        error.value = '';
    }
    if (confirmReset.value) {
        confirmReset.value = false;
    }
    if (resetNotice.value) {
        resetNotice.value = '';
    }
};

const populateField = (source: Preferences, key: Key) => {
    if (key === 'linksNewWindow') {
        const { selected, extra } = extractLinksNewWindow(source.linksNewWindow);
        selectedNewWindow.value = selected;
        extraNewWindow.value = extra;
        return;
    }
    if (isFormatterKey(key)) {
        const value = source[key];
        const matched = matchFormatterPreset(key, value);
        draft[key] = matched;
        if (matched === CUSTOM_OPTION) {
            customFormatters[key] = { ...value };
        } else {
            delete customFormatters[key];
        }
        return;
    }
    const v = source[key];
    draft[key] = typeof v === 'boolean' ? v : String(v);
    if (key === 'locale') {
        localeMode.value = matchLocalePreset(source.locale);
    }
};

const populate = (source: Preferences, markDirty = false) => {
    dirty.clear();
    for (const { key } of fields) {
        populateField(source, key);
        if (markDirty) {
            dirty.add(key);
        }
    }
    error.value = '';
    confirmReset.value = false;
};
populate(prefs);

watch(syncedVersion, () => {
    for (const { key } of fields) {
        if (!dirty.has(key)) {
            populateField(prefs, key);
        }
    }
});

const isDefault = computed(() =>
    fields.every(f => {
        if (f.key === 'linksNewWindow') {
            return sameValue(
                buildLinksNewWindow(selectedNewWindow.value, extraNewWindow.value),
                defaults.linksNewWindow,
            );
        }
        if (isFormatterKey(f.key)) {
            return sameValue(
                resolveFormatterPreset(
                    f.key,
                    String(draft[f.key] ?? 'default'),
                    customFormatters[f.key],
                ),
                defaults[f.key],
            );
        }
        if (f.key === 'locale') {
            return String(draft.locale ?? '').trim() === defaults.locale;
        }
        const def = defaults[f.key];
        const raw = draft[f.key];
        if (typeof def === 'boolean') {
            return Boolean(raw) === def;
        }
        if (typeof def === 'number') {
            return raw !== '' && Number(raw) === def;
        }
        return String(raw ?? '') === def;
    }),
);

const footerNote = computed(() => resetNotice.value || status.value);

const applyReset = () => {
    populate(defaults, true);
    resetNotice.value = '已恢复默认，点击保存生效';
};

const liteOnlyHiddenKeys = new Set<Key>([
    'navLinks',
    'actionsMenu',
    'setupMenu',
    'summaryData',
    'images',
    'neverGetThumbs',
    'imageLayout',
    'thumbAction',
    'imageSize',
    'imageSizeLarge',
]);
const navLinkDependentKeys = new Set<Key>(['actionsMenu', 'activeNavlinks']);
const previewDependentKeys = new Set<Key>([
    'maxPreviewSentences',
    'maxPreviewCharacters',
    'previewFirstParOnly',
    'previewCutHeadings',
    'previewKillTemplates',
    'previewRawTemplates',
    'previewButton',
    'images',
    'imagePopupsForImages',
    'neverGetThumbs',
    'imageLayout',
    'thumbAction',
    'imageSize',
    'imageSizeLarge',
    'imageLinks',
    'categoryMembers',
    'userInfo',
    'showGender',
    'previewHistory',
    'historyPreviewLimit',
    'previewDiffs',
    'diffMaxLines',
    'diffContextLines',
    'diffContextCharacters',
    'diffDates',
]);
const thumbDependentKeys = new Set<Key>([
    'imageLayout',
    'thumbAction',
    'imageSize',
    'imageSizeLarge',
]);
const diffDependentKeys = new Set<Key>([
    'diffMaxLines',
    'diffContextLines',
    'diffContextCharacters',
    'diffDates',
]);
const revertDependentKeys = new Set<Key>([
    'minorReverts',
    'revertSummaryPrompt',
    'revertSummary',
    'revertToPreviousSummary',
    'extendedRevertSummary',
    'queriedRevertSummary',
    'queriedRevertToPreviousSummary',
]);

const isModeVisible = (key: Key): boolean => {
    if (key === 'modifierAction') {
        return draft.modifier !== 'none';
    }
    if (key === 'navLinkSeparator') {
        return draft.structure === 'original';
    }
    if (key === 'previewButtonEvent') {
        return Boolean(draft.previewButton);
    }
    if (key === 'editCounterUrl') {
        return draft.editCounterTool === 'custom';
    }
    return true;
};

const disabledReason = (key: Key): string => {
    if (key === 'modifierAction' && draft.modifier === 'none') {
        return '选择触发修饰键后生效';
    }
    if (key === 'navLinkSeparator' && draft.structure !== 'original') {
        return '仅在「经典」布局下生效';
    }
    if (key === 'previewButtonEvent' && !draft.previewButton) {
        return '启用「手动加载预览」后生效';
    }
    if (key === 'editCounterUrl' && draft.editCounterTool !== 'custom') {
        return '统计工具选择「自定义」后生效';
    }
    if (key === 'dragHandle' && !draft.draggable) {
        return '启用「允许拖动」后生效';
    }
    if (key === 'linksNewWindow' && draft.newWindows) {
        return '已启用「新窗口打开」，全部操作均在新标签页打开';
    }
    if (draft.structure === 'lite' && liteOnlyHiddenKeys.has(key)) {
        return '「极简」布局下不显示';
    }
    if (!draft.navLinks && navLinkDependentKeys.has(key)) {
        return '启用「显示导航操作」后生效';
    }
    if (!draft.previews && !draft.simplePopups && previewDependentKeys.has(key)) {
        return '启用「启用预览」后生效';
    }
    if (thumbDependentKeys.has(key)) {
        if (!draft.images) {
            return '启用「显示图片」后生效';
        }
        if (draft.neverGetThumbs) {
            return '关闭「禁用缩略图」后生效';
        }
        if (key === 'imageSize' && draft.imageLayout === 'side') {
            return '仅在「行内缩略图」模式下生效';
        }
    }
    if (key === 'showGender' && !draft.userInfo) {
        return '启用「用户信息」后生效';
    }
    if (key === 'historyPreviewLimit' && !draft.previewHistory) {
        return '启用「历史记录预览」后生效';
    }
    if (diffDependentKeys.has(key) && !draft.previewDiffs) {
        return '启用「差异预览」后生效';
    }
    if (revertDependentKeys.has(key) && !draft.historicalLinks) {
        return '启用「历史版本导航」后生效';
    }
    if ((key === 'allDabsStubs' || key === 'stubRegexp') && !draft.summaryData) {
        return '启用「显示页面统计」后生效';
    }
    if (key === 'stubRegexp' && !draft.allDabsStubs) {
        return '启用「检测消歧义和小作品」后生效';
    }
    return '';
};

const hintFor = (field: Field): string => disabledReason(field.key) || field.hint || '';

const visible = computed(() => {
    const query = search.value.trim().toLowerCase();
    return fields.filter(f =>
        query
            ? (f.label + f.key + (f.hint ?? '') + groups[f.group]).toLowerCase().includes(query)
            : f.group === current.value && isModeVisible(f.key),
    );
});

const choices: Record<string, string> = {
    shortmenus: '标准',
    original: '经典',
    menus: '完整',
    lite: '极简',
    none: '无',
    enable: '按住启用',
    disable: '按住禁用',
    imagepage: '文件页',
    fullsize: '原图',
    toggle: '切换大小',
    side: '右侧大图',
    inline: '行内缩略图',
    title: '标题栏或 Shift',
    shift: '仅 Shift',
    click: '点击',
    mouseover: '悬停',
    custom: '自定义',
};

const formatterMenuItems = (key: FormatterKey): MenuItemData[] => {
    const locale = String(draft.locale ?? '');
    const items: MenuItemData[] = formatterPresets[key].map(preset => ({
        value: preset.id,
        label: formatSample(preset.options, locale),
        description: preset.description,
    }));
    const custom = customFormatters[key];
    if (custom) {
        items.push({
            value: CUSTOM_OPTION,
            label: formatSample(custom, locale),
            description: '保留当前自定义格式',
        });
    }
    return items;
};

const select = (idx: number) => {
    current.value = idx;
    search.value = '';
};
const dismiss = () => {
    dialog.value = false;
    schedule();
};
const update = (key: Key, value: unknown) => {
    draft[key] = String(value ?? '');
    dirty.add(key);
    clearTransient();
};
const updateBool = (key: Key, value: unknown) => {
    draft[key] = Boolean(value);
    dirty.add(key);
    clearTransient();
};
const updateLinksNewWindow = (value: unknown) => {
    if (Array.isArray(value)) {
        selectedNewWindow.value = value.map(String);
        dirty.add('linksNewWindow');
        clearTransient();
    }
};
const updateLocaleMode = (value: unknown) => {
    const next = String(value ?? '');
    localeMode.value = next;
    if (next !== CUSTOM_OPTION) {
        draft.locale = next;
        dirty.add('locale');
    }
    clearTransient();
};
const submit = async () => {
    const values: Record<string, unknown> = {};
    for (const f of fields) {
        try {
            if (f.key === 'linksNewWindow') {
                values[f.key] = parseValue(
                    f,
                    buildLinksNewWindow(selectedNewWindow.value, extraNewWindow.value),
                );
            } else if (isFormatterKey(f.key)) {
                values[f.key] = parseValue(
                    f,
                    resolveFormatterPreset(
                        f.key,
                        String(draft[f.key] ?? 'default'),
                        customFormatters[f.key],
                    ),
                );
            } else if (f.key === 'locale') {
                values[f.key] = parseValue(f, String(draft.locale ?? '').trim());
            } else if (f.key === 'editCounterUrl' && draft.editCounterTool !== 'custom') {
                try {
                    values[f.key] = parseValue(f, draft[f.key]);
                } catch {
                    values[f.key] = prefs.editCounterUrl;
                }
            } else {
                const raw = draft[f.key];
                values[f.key] = parseValue(
                    f,
                    f.min !== undefined && raw !== '' ? Number(raw) : raw,
                );
            }
        } catch (error_) {
            select(f.group);
            error.value = `${f.label}：${error_ instanceof Error ? error_.message : '格式错误'}`;
            return;
        }
    }
    await save(decode(values));
    mwNotify(status.value);
    if (!status.value.includes('无法保存')) {
        dismiss();
    }
};
const mwNotify = (s: string) => mw.notify(s);
</script>
<template>
    <CdxDialog
        :open="true"
        title="导航弹窗设置"
        class="ep-settings"
        :use-close-button="true"
        close-button-label="关闭"
        @update:open="!$event && dismiss()"
    >
        <div class="ep-grid">
            <aside>
                <div role="search" class="ep-search">
                    <CdxTextInput
                        v-model="search"
                        input-type="search"
                        placeholder="搜索全部设置"
                        aria-label="搜索全部设置"
                    />
                </div>
                <button
                    v-for="(group, i) in groups"
                    :key="group"
                    type="button"
                    :aria-current="!search && current === i"
                    @click="select(i)"
                >
                    {{ group }}
                </button>
            </aside>
            <div class="ep-fields" :key="current">
                <div v-if="error" role="alert">{{ error }}</div>
                <CdxCard
                    v-if="!search && current === 1"
                    class="ep-sample"
                    :style="{
                        width:
                            (draft.images &&
                            !draft.neverGetThumbs &&
                            draft.structure !== 'lite' &&
                            draft.imageLayout === 'side'
                                ? Number(draft.maxWidth) +
                                  Math.min(Number(draft.imageSizeLarge), 140)
                                : Number(draft.maxWidth)) + 'px',
                    }"
                >
                    <template #title
                        ><div class="ep-sample-title">
                            <b>伊蕾娜</b
                            ><template v-if="draft.structure !== 'lite' && draft.navLinks"
                                ><span v-if="draft.structure === 'original'"
                                    >编辑 · 历史 · 讨论</span
                                ><CdxIcon v-else-if="draft.actionsMenu" :icon="cdxIconEllipsis"
                            /></template></div
                    ></template>
                    <template #description
                        ><div
                            v-if="
                                draft.images &&
                                !draft.neverGetThumbs &&
                                draft.structure !== 'lite' &&
                                draft.imageLayout === 'side'
                            "
                            class="ep-sample-side"
                        >
                            <p>一位旅行中的魔女，正在记录旅途中的见闻。</p>
                            <span
                                class="ep-sample-side-img"
                                :style="{
                                    width: Math.min(Number(draft.imageSizeLarge), 120) + 'px',
                                }"
                                ><CdxIcon :icon="cdxIconImage"
                            /></span>
                        </div>
                        <p v-else>
                            <span
                                v-if="
                                    draft.images &&
                                    !draft.neverGetThumbs &&
                                    draft.structure !== 'lite'
                                "
                                :style="{ width: Number(draft.imageSize) + 'px' }"
                                ><CdxIcon :icon="cdxIconImage" /></span
                            >一位旅行中的魔女，正在记录旅途中的见闻。
                        </p></template
                    >
                </CdxCard>
                <p v-if="!visible.length">没有找到匹配的设置</p>
                <div
                    v-for="f in visible"
                    :key="f.key"
                    class="ep-field"
                    :class="{
                        'ep-field--stacked': f.key === 'linksNewWindow',
                        'ep-field--toggle': typeof defaults[f.key] === 'boolean',
                        'ep-field--disabled': Boolean(disabledReason(f.key)),
                    }"
                >
                    <fieldset
                        v-if="f.key === 'linksNewWindow'"
                        class="ep-fieldset"
                        :disabled="Boolean(disabledReason(f.key))"
                        :aria-describedby="hintFor(f) ? 'ep-hint-' + f.key : undefined"
                    >
                        <legend>
                            <small v-if="search">{{ groups[f.group] }} · </small>{{ f.label }}
                        </legend>
                        <p v-if="hintFor(f)" :id="'ep-hint-' + f.key" class="ep-hint">
                            {{ hintFor(f) }}
                        </p>
                        <div class="ep-checks">
                            <CdxCheckbox
                                v-for="item in linkNewWindowOptions"
                                :key="item.key"
                                :model-value="selectedNewWindow"
                                :input-value="item.key"
                                :disabled="Boolean(disabledReason(f.key))"
                                @update:model-value="updateLinksNewWindow($event)"
                                >{{ item.label }}</CdxCheckbox
                            >
                        </div>
                    </fieldset>
                    <template v-else>
                        <div class="ep-field-meta">
                            <label :id="'ep-label-' + f.key" :for="'ep-' + f.key"
                                ><small v-if="search">{{ groups[f.group] }} · </small
                                >{{ f.label }}</label
                            >
                            <p v-if="hintFor(f)" :id="'ep-hint-' + f.key" class="ep-hint">
                                {{ hintFor(f) }}
                            </p>
                        </div>
                        <CdxToggleSwitch
                            v-if="typeof defaults[f.key] === 'boolean'"
                            :id="'ep-' + f.key"
                            :model-value="Boolean(draft[f.key])"
                            :aria-label="f.label"
                            :disabled="Boolean(disabledReason(f.key))"
                            @update:model-value="updateBool(f.key, $event)"
                        />
                        <div v-else-if="f.key === 'locale'" class="ep-locale-control">
                            <CdxSelect
                                :id="localeMode === CUSTOM_OPTION ? undefined : 'ep-' + f.key"
                                :selected="localeMode"
                                :aria-label="f.label"
                                :aria-labelledby="'ep-label-' + f.key"
                                :menu-items="localePresets"
                                @update:selected="updateLocaleMode($event)"
                            />
                            <CdxTextInput
                                v-if="localeMode === CUSTOM_OPTION"
                                :id="'ep-' + f.key"
                                :model-value="String(draft.locale ?? '')"
                                aria-label="自定义日期语言代码"
                                :aria-describedby="hintFor(f) ? 'ep-hint-' + f.key : undefined"
                                placeholder="例如 ko、fr-FR、de"
                                autocorrect="off"
                                autocapitalize="none"
                                :spellcheck="false"
                                @update:model-value="update('locale', $event)"
                            />
                        </div>
                        <CdxSelect
                            v-else-if="isFormatterKey(f.key)"
                            :id="'ep-' + f.key"
                            :selected="String(draft[f.key])"
                            :aria-label="f.label"
                            :aria-labelledby="'ep-label-' + f.key"
                            :disabled="Boolean(disabledReason(f.key))"
                            :menu-items="formatterMenuItems(f.key)"
                            @update:selected="update(f.key, $event)"
                        />
                        <CdxSelect
                            v-else-if="f.choices"
                            :id="'ep-' + f.key"
                            :selected="String(draft[f.key])"
                            :aria-label="f.label"
                            :aria-labelledby="'ep-label-' + f.key"
                            :disabled="Boolean(disabledReason(f.key))"
                            :menu-items="
                                f.choices.map(value => ({ value, label: choices[value] || value }))
                            "
                            @update:selected="update(f.key, $event)"
                        />
                        <CdxTextInput
                            v-else
                            :id="'ep-' + f.key"
                            :model-value="String(draft[f.key])"
                            :aria-label="f.label"
                            :aria-describedby="hintFor(f) ? 'ep-hint-' + f.key : undefined"
                            :placeholder="f.placeholder"
                            :disabled="Boolean(disabledReason(f.key))"
                            :input-type="f.min === undefined ? 'text' : 'number'"
                            :min="f.min"
                            :autocorrect="f.codeInput ? 'off' : undefined"
                            :autocapitalize="f.codeInput ? 'none' : undefined"
                            :spellcheck="f.codeInput ? false : undefined"
                            @update:model-value="update(f.key, $event)"
                        />
                    </template>
                </div>
            </div>
        </div>
        <template #footer>
            <div class="ep-dialog-footer">
                <div class="ep-footer-start">
                    <template v-if="confirmReset">
                        <span class="ep-reset-prompt">确认恢复全部默认项？</span>
                        <CdxButton size="small" @click="applyReset">确认</CdxButton>
                        <CdxButton size="small" weight="quiet" @click="confirmReset = false"
                            >取消</CdxButton
                        >
                    </template>
                    <CdxButton
                        v-else
                        weight="quiet"
                        :disabled="isDefault"
                        @click="confirmReset = true"
                        ><CdxIcon :icon="cdxIconRestore" size="small" />恢复默认设置</CdxButton
                    >
                    <span v-if="footerNote" class="ep-footer-note" role="status">{{
                        footerNote
                    }}</span>
                </div>
                <div class="ep-footer-actions">
                    <CdxButton @click="dismiss">取消</CdxButton>
                    <CdxButton
                        weight="primary"
                        action="progressive"
                        :disabled="saving"
                        @click="submit"
                        >{{ saving ? '保存中…' : '保存' }}</CdxButton
                    >
                </div>
            </div>
        </template>
    </CdxDialog>
</template>
