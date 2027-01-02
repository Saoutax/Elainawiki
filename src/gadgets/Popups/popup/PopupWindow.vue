<script setup lang="ts">
import { CdxButton, CdxCard, CdxIcon, CdxMessage, CdxProgressBar } from '@wikimedia/codex';
import {
    cdxIconClose,
    cdxIconEllipsis,
    cdxIconPushPin,
    cdxIconReload,
    cdxIconSettings,
} from '@wikimedia/codex-icons';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { icons } from '../actions/icons';
import { type Action, actions } from '../actions/menu';
import {
    canLoad,
    close,
    dialog,
    disable,
    type Panel,
    pin,
    previews,
    raise,
    refresh,
    rights,
    schedule,
} from '../app/manager';
import PreviewDetails from '../previews/PreviewDetails.vue';
import { prefs } from '../settings/sync';

const { panel: p } = defineProps<{ panel: Panel }>();
const mwUrl = (name: string) => mw.util.getUrl(name);
const box = ref<HTMLElement>();
const expanded = ref(false);
const lite = computed(() => prefs.structure === 'lite');
const classic = computed(() => prefs.structure === 'original');
const newTab = computed(() => (prefs.newWindows ? '_blank' : undefined));
const newTabRel = computed(() => (prefs.newWindows ? 'noopener noreferrer' : undefined));
const view = computed(() => p.preview);
const sideImage = computed(
    () =>
        !lite.value &&
        prefs.imageLayout === 'side' &&
        Boolean(view.value?.image) &&
        (!p.menu || classic.value),
);
const sideWidth = computed(() =>
    expanded.value ? Math.min(Math.round(prefs.imageSizeLarge * 1.5), 420) : prefs.imageSizeLarge,
);
const panelWidth = computed(() =>
    sideImage.value ? prefs.maxWidth + sideWidth.value + 25 : prefs.maxWidth,
);
const title = computed(() =>
    prefs.simplifyMainLink
        ? p.target.kind === 'history'
            ? `历史 · ${p.target.title}`
            : p.target.kind === 'diff'
              ? `差异 · ${view.value?.title ?? p.target.title}`
              : p.target.kind === 'contribs'
                ? `贡献 · ${p.target.user}`
                : p.target.kind === 'backlinks'
                  ? `链入 · ${p.target.title}`
                  : p.target.unresolvedRevision && view.value?.title
                    ? view.value.title
                    : p.target.title
        : p.anchor.textContent?.trim() || p.target.title,
);
const commands = computed(() =>
    actions(
        p.target,
        prefs,
        view.value,
        rights.value,
        () => {
            previews.value = !previews.value;
        },
        disable,
    ),
);
const invoke = async (item: Action) => {
    p.menu = false;
    try {
        await item.run?.();
    } catch {
        mw.notify('操作失败，请检查权限和网络', { type: 'error' });
    }
    schedule();
};
const fit = () => {
    const el = box.value;
    if (!el || dialog.value || innerWidth < 100 || innerHeight < 100) {
        return;
    }
    p.x = Math.max(6, Math.min(p.x, innerWidth - el.offsetWidth - 6));
    p.y = Math.max(6, Math.min(p.y, innerHeight - el.offsetHeight - 6));
};
const observer = new ResizeObserver(fit);
onMounted(() => {
    if (box.value) {
        observer.observe(box.value);
    }
    window.addEventListener('resize', fit);
});
onUnmounted(() => {
    observer.disconnect();
    window.removeEventListener('resize', fit);
});
let dx = 0,
    dy = 0;
const start = (e: PointerEvent) => {
    raise(p);
    if (
        !prefs.draggable ||
        e.button !== 0 ||
        !(e.target instanceof Element) ||
        e.target.closest('button,a,input')
    ) {
        return;
    }
    if (!e.shiftKey && (prefs.dragHandle !== 'title' || !e.target.closest('.ep-head'))) {
        return;
    }
    e.preventDefault();
    box.value?.setPointerCapture(e.pointerId);
    dx = e.clientX - p.x;
    dy = e.clientY - p.y;
    p.dragging = true;
    schedule();
};
const move = (e: PointerEvent) => {
    if (p.dragging) {
        p.x = e.clientX - dx;
        p.y = e.clientY - dy;
        fit();
    }
};
const stop = () => {
    p.dragging = false;
    schedule();
};
const shortLabels: Record<string, string> = {
    保护或解除保护: '保护',
    编辑讨论页: '编辑讨论',
    最近一组编辑: '最近一组',
    自我上次编辑以来: '我的更改',
    回退到此版本: '回退',
    编辑此版本: '编辑旧版',
    编辑目标页: '编辑目标',
    目标页历史: '目标历史',
    编辑者统计: '编辑统计',
    切换本页预览: '切换预览',
    清空预览缓存: '清空缓存',
    已删除贡献: '删除贡献',
};
const groups = computed(() => {
    const result = new Map<string, Action[]>();
    for (const item of commands.value) {
        const list = result.get(item.group) ?? [];
        list.push(item);
        result.set(item.group, list);
    }
    return Array.from(result, ([label, items]) => ({ label, items }));
});
const toggleMenu = () => {
    p.menu = !p.menu;
    schedule();
};
const titleClick = (event: MouseEvent) => {
    if (!prefs.actionsMenu && prefs.navLinks && !lite.value && !classic.value) {
        event.preventDefault();
        toggleMenu();
    }
};
const settings = () => {
    p.menu = false;
    dialog.value = true;
    schedule();
};
</script>
<template>
    <section
        v-show="!dialog"
        ref="box"
        class="ep-window"
        :class="{
            'ep-drag': p.dragging,
            'ep-fixed': p.pinned,
            'ep-has-classic': !lite && prefs.navLinks && classic,
            'ep-draggable': prefs.draggable && prefs.dragHandle === 'title',
        }"
        :data-ep-id="p.id"
        :aria-label="title"
        :style="{
            left: p.x + 'px',
            top: p.y + 'px',
            zIndex: 1000 + p.z,
            width: panelWidth + 'px',
        }"
        @pointerdown="start"
        @pointermove="move"
        @pointerup="stop"
        @pointercancel="stop"
        @lostpointercapture="stop"
    >
        <CdxCard>
            <template #title>
                <header class="ep-head" @dblclick.self="pin(p)">
                    <a
                        :href="p.anchor.href"
                        :target="newTab"
                        :rel="newTabRel"
                        :title="p.target.title"
                        @click="titleClick"
                        >{{ title }}</a
                    >
                    <CdxButton
                        v-if="!classic && !lite && prefs.navLinks && prefs.actionsMenu"
                        weight="quiet"
                        :aria-expanded="p.menu"
                        aria-label="页面操作"
                        :title="p.menu ? '返回预览' : '页面操作'"
                        @click="toggleMenu"
                        ><CdxIcon :icon="cdxIconEllipsis"
                    /></CdxButton>
                    <CdxButton
                        weight="quiet"
                        :aria-pressed="p.pinned"
                        :aria-label="p.pinned ? '取消固定' : '固定'"
                        :title="p.pinned ? '取消固定' : '固定'"
                        @click="pin(p)"
                        ><CdxIcon :icon="cdxIconPushPin" size="small"
                    /></CdxButton>
                    <CdxButton
                        v-if="prefs.setupMenu && !lite"
                        weight="quiet"
                        aria-label="设置"
                        title="设置"
                        @click="settings"
                        ><CdxIcon :icon="cdxIconSettings" size="small"
                    /></CdxButton>
                    <CdxButton weight="quiet" aria-label="关闭" title="关闭" @click="close(p)"
                        ><CdxIcon :icon="cdxIconClose" size="small"
                    /></CdxButton>
                </header>
            </template>
            <template #description>
                <nav
                    v-if="!lite && prefs.navLinks"
                    v-show="classic || p.menu"
                    :class="classic ? 'ep-classic' : 'ep-actions'"
                    aria-label="页面操作"
                >
                    <div
                        v-for="group in groups"
                        :key="group.label"
                        class="ep-group"
                        role="group"
                        :aria-label="group.label"
                    >
                        <small v-if="!classic">{{ group.label }}</small>
                        <div class="ep-items">
                            <template v-for="(item, i) in group.items" :key="item.label">
                                <span v-if="classic && i"> {{ prefs.navLinkSeparator }} </span>
                                <component
                                    :is="item.url ? 'a' : CdxButton"
                                    :href="item.url"
                                    :target="item.url && item.newTab ? '_blank' : undefined"
                                    :rel="
                                        item.url && item.newTab ? 'noopener noreferrer' : undefined
                                    "
                                    :class="{
                                        'cdx-button cdx-button--weight-quiet cdx-button--action-default':
                                            item.url && !classic,
                                    }"
                                    :weight="item.url ? undefined : 'quiet'"
                                    :title="
                                        item.shortcut && prefs.activeNavlinks
                                            ? item.label + ' (' + item.shortcut + ')'
                                            : item.label
                                    "
                                    :aria-label="item.label"
                                    :data-shortcut="item.shortcut"
                                    @click="invoke(item)"
                                >
                                    <CdxIcon
                                        v-if="!classic"
                                        :icon="icons[item.label] ?? cdxIconEllipsis"
                                        size="small"
                                    />
                                    <span>{{
                                        classic
                                            ? item.label
                                            : (shortLabels[item.label] ?? item.label)
                                    }}</span>
                                </component>
                            </template>
                        </div>
                    </div>
                </nav>
                <div v-show="!p.menu || classic" class="ep-body">
                    <CdxProgressBar v-if="p.loading" aria-label="加载中" />
                    <div v-else-if="p.failed" class="ep-retry">
                        <CdxMessage type="warning" inline>暂时无法加载预览</CdxMessage>
                        <CdxButton
                            weight="quiet"
                            action="progressive"
                            aria-label="重新加载预览"
                            @click="refresh(p)"
                            ><CdxIcon :icon="cdxIconReload" size="small" />重试</CdxButton
                        >
                    </div>
                    <PreviewDetails
                        v-else-if="view"
                        :view="view"
                        :target="p.target"
                        :side="sideImage"
                    >
                        <a
                            v-if="view.title !== p.target.title"
                            :href="mwUrl(view.title)"
                            :target="newTab"
                            :rel="newTabRel"
                            >→ {{ view.title }}</a
                        >
                        <a
                            v-if="!lite && view.image && !sideImage"
                            class="ep-thumb"
                            :href="
                                prefs.thumbAction === 'fullsize'
                                    ? view.large
                                    : mwUrl(view.file || view.title)
                            "
                            :target="newTab"
                            :rel="newTabRel"
                            @click="
                                prefs.thumbAction === 'toggle'
                                    ? ($event.preventDefault(), (expanded = !expanded))
                                    : undefined
                            "
                            ><img
                                :width="expanded ? prefs.imageSizeLarge : prefs.imageSize"
                                :src="expanded && view.large ? view.large : view.image"
                                :alt="view.file"
                        /></a>
                        <div v-for="(row, i) in view.rows" :key="i" :class="['ep-row', row.change]">
                            <template v-for="(part, j) in row.parts" :key="j"
                                ><a
                                    v-if="part.url"
                                    :href="part.url"
                                    :target="newTab"
                                    :rel="newTabRel"
                                    >{{ part.text }}</a
                                ><template v-else>{{ part.text }}</template></template
                            >
                        </div>
                        <span
                            v-if="
                                !view.rows.length &&
                                !view.image &&
                                !view.info.length &&
                                !view.profile &&
                                !view.revisions?.length &&
                                !view.related?.length
                            "
                            >暂无预览</span
                        >
                        <template v-if="sideImage && view.image" #side>
                            <a
                                class="ep-side-thumb"
                                :style="{ '--ep-side-width': sideWidth + 'px' }"
                                :href="
                                    prefs.thumbAction === 'fullsize'
                                        ? view.large
                                        : mwUrl(view.file || view.title)
                                "
                                :target="newTab"
                                :rel="newTabRel"
                                @click="
                                    prefs.thumbAction === 'toggle'
                                        ? ($event.preventDefault(), (expanded = !expanded))
                                        : undefined
                                "
                                ><img
                                    :src="expanded && view.large ? view.large : view.image"
                                    :alt="view.file"
                            /></a>
                        </template>
                    </PreviewDetails>
                    <CdxButton
                        v-else-if="canLoad(p.target) || prefs.simplePopups"
                        @mouseenter="prefs.previewButtonEvent === 'mouseover' && refresh(p)"
                        @click="refresh(p)"
                        >显示预览</CdxButton
                    >
                </div>
            </template>
        </CdxCard>
    </section>
</template>
