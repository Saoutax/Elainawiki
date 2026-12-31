<script setup lang="ts">
import {
    CdxButton,
    CdxCard,
    CdxDialog,
    CdxIcon,
    CdxSelect,
    CdxTextInput,
    CdxToggleSwitch,
} from '@wikimedia/codex';
import { cdxIconEllipsis, cdxIconImage } from '@wikimedia/codex-icons';
import { computed, reactive, ref } from 'vue';
import { dialog, schedule } from '../app/manager';
import { decode, parseValue } from './model';
import { defaults, fields, groups, type Key, type Preferences } from './schema';
import { prefs, save, saving, status } from './sync';

const current = ref(0);
const search = ref('');
const draft = reactive<Record<string, string | boolean>>({});
const error = ref('');
const populate = (source: Preferences) => {
    for (const { key } of fields) {
        const v = source[key];
        draft[key] =
            typeof v === 'boolean' ? v : typeof v === 'object' ? JSON.stringify(v) : String(v);
    }
    error.value = '';
};
populate(prefs);
const visible = computed(() =>
    fields.filter(f =>
        search.value.trim()
            ? (f.label + f.key + groups[f.group])
                  .toLowerCase()
                  .includes(search.value.trim().toLowerCase())
            : f.group === current.value,
    ),
);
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
    title: '标题栏或 Shift',
    shift: '仅 Shift',
    click: '点击',
    mouseover: '悬停',
    custom: '自定义',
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
};
const submit = async () => {
    const values: Record<string, unknown> = {};
    for (const f of fields) {
        const raw = draft[f.key];
        try {
            values[f.key] = parseValue(f, f.min !== undefined && raw !== '' ? Number(raw) : raw);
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
        :primary-action="{
            label: saving ? '保存中…' : '保存',
            actionType: 'progressive',
            disabled: saving,
        }"
        :default-action="{ label: '取消' }"
        @primary="submit"
        @default="dismiss"
        @update:open="!$event && dismiss()"
    >
        <div class="ep-grid">
            <aside>
                <CdxTextInput
                    v-model="search"
                    input-type="search"
                    placeholder="搜索全部设置"
                    aria-label="搜索全部设置"
                />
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
                    :style="{ width: Number(draft.maxWidth) + 'px' }"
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
                        ><p>
                            <span
                                v-if="draft.images && draft.structure !== 'lite'"
                                :style="{ width: Number(draft.imageSize) + 'px' }"
                                ><CdxIcon :icon="cdxIconImage" /></span
                            >一位旅行中的魔女，正在记录旅途中的见闻。
                        </p></template
                    >
                </CdxCard>
                <p v-if="!visible.length">没有找到匹配的设置</p>
                <div v-for="f in visible" :key="f.key" class="ep-field">
                    <label :for="'ep-' + f.key"
                        ><small v-if="search">{{ groups[f.group] }} · </small>{{ f.label }}</label
                    >
                    <CdxToggleSwitch
                        v-if="typeof defaults[f.key] === 'boolean'"
                        :id="'ep-' + f.key"
                        :model-value="Boolean(draft[f.key])"
                        :aria-label="f.label"
                        @update:model-value="draft[f.key] = $event"
                    />
                    <CdxSelect
                        v-else-if="f.choices"
                        :selected="String(draft[f.key])"
                        :aria-label="f.label"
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
                        :input-type="f.min === undefined ? 'text' : 'number'"
                        :min="f.min"
                        @update:model-value="update(f.key, $event)"
                    />
                </div>
            </div>
        </div>
        <div class="ep-status">
            <CdxButton weight="quiet" @click="populate(defaults)">恢复默认设置</CdxButton>
            {{ status }}
        </div>
    </CdxDialog>
</template>
