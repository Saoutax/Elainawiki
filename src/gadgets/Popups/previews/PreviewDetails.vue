<script setup lang="ts">
import { CdxIcon, CdxInfoChip } from '@wikimedia/codex';
import {
    cdxIconArrowNext,
    cdxIconArticle,
    cdxIconClock,
    cdxIconImage,
    cdxIconLink,
    cdxIconTag,
    cdxIconUserAnonymous,
    cdxIconUserAvatar,
} from '@wikimedia/codex-icons';
import { computed } from 'vue';
import type { Target } from '../mediawiki/target';
import { prefs } from '../settings/sync';
import type { Preview } from './load';

const {
    view,
    target,
    side = false,
} = defineProps<{
    view: Preview;
    target: Target;
    side?: boolean;
}>();
const profile = computed(() => view.profile);
const url = (title: string) => mw.util.getUrl(title);
const newTab = computed(() => (prefs.newWindows ? '_blank' : undefined));
const newTabRel = computed(() => (prefs.newWindows ? 'noopener noreferrer' : undefined));
const relatedLabel = computed(() =>
    target.kind === 'backlinks' ? '链入页面' : target.ns === 6 ? '使用此文件' : '分类成员',
);
</script>
<template>
    <div :class="{ 'ep-layout-side': side }">
        <div class="ep-main">
            <div v-if="profile" class="ep-profile">
                <div class="ep-person">
                    <span class="ep-avatar"
                        ><CdxIcon
                            :icon="profile.anonymous ? cdxIconUserAnonymous : cdxIconUserAvatar"
                    /></span>
                    <div>
                        <b>{{
                            profile.anonymous
                                ? 'IP 用户'
                                : profile.missing
                                  ? '未注册用户'
                                  : profile.groups.join(' · ') || profile.defaultRole || '注册用户'
                        }}</b
                        ><span v-if="profile.gender"> · {{ profile.gender }}</span>
                        <div class="ep-roles">
                            <CdxInfoChip v-if="profile.blocked" status="warning"
                                >已封禁</CdxInfoChip
                            >
                            <a
                                :href="url('User talk:' + profile.name)"
                                :target="newTab"
                                :rel="newTabRel"
                                >讨论</a
                            ><a
                                :href="url('Special:Contributions/' + profile.name)"
                                :target="newTab"
                                :rel="newTabRel"
                                >贡献</a
                            >
                        </div>
                    </div>
                </div>
                <div v-if="profile.edits !== undefined || profile.registered" class="ep-metrics">
                    <a
                        v-if="profile.edits !== undefined"
                        :href="url('Special:Contributions/' + profile.name)"
                        :target="newTab"
                        :rel="newTabRel"
                        ><span>编辑次数</span><b>{{ profile.edits.toLocaleString() }}</b></a
                    >
                    <div v-if="profile.registered">
                        <span>注册日期</span><b>{{ profile.registered }}</b>
                    </div>
                </div>
                <div v-if="profile.lastEdit" class="ep-last-edit">
                    <CdxIcon :icon="cdxIconClock" size="x-small" /><span>最后编辑</span>
                    <a
                        v-if="profile.lastEdit.url"
                        :href="profile.lastEdit.url"
                        :target="newTab"
                        :rel="newTabRel"
                        :title="profile.lastEdit.page"
                        >{{ profile.lastEdit.stamp }}</a
                    >
                    <span v-else>{{ profile.lastEdit.stamp }}</span>
                </div>
            </div>
            <div v-if="view.comparison" class="ep-comparison">
                <span>{{ view.comparison.before }}</span
                ><CdxIcon :icon="cdxIconArrowNext" size="x-small" /><span>{{
                    view.comparison.after
                }}</span>
            </div>
            <div v-for="rev in view.revisions" :key="rev.url" class="ep-revision">
                <div>
                    <a :href="rev.url" :target="newTab" :rel="newTabRel"
                        >{{ rev.date }} {{ rev.time }}</a
                    ><a v-if="rev.diff" :href="rev.diff" :target="newTab" :rel="newTabRel">差异</a>
                </div>
                <a v-if="rev.subject" :href="url(rev.subject)" :target="newTab" :rel="newTabRel">{{
                    rev.user
                }}</a
                ><span v-else>{{ rev.user }}</span
                ><span v-if="rev.comment"> · {{ rev.comment }}</span>
            </div>
            <slot />
            <div v-if="view.related?.length" class="ep-related">
                <strong>{{ relatedLabel }}</strong>
                <a
                    v-for="entry in view.related"
                    :key="entry.url"
                    :href="entry.url"
                    :target="newTab"
                    :rel="newTabRel"
                    >{{ entry.text }}</a
                >
            </div>
            <div v-if="view.info.length && prefs.structure !== 'lite'" class="ep-notes">
                <span v-for="(item, i) in view.info" :key="i">{{ item }}</span>
            </div>
        </div>
        <slot name="side" />
    </div>
    <footer v-if="profile && view.stats?.edited && prefs.structure !== 'lite'" class="ep-stats">
        <span
            ><CdxIcon :icon="cdxIconArticle" size="x-small" />本页更新 {{ view.stats.edited }}</span
        >
    </footer>
    <footer v-if="view.stats && !profile && prefs.structure !== 'lite'" class="ep-stats">
        <span v-if="view.stats.edited" title="最后编辑"
            ><CdxIcon :icon="cdxIconClock" size="x-small" />{{ view.stats.edited }}</span
        >
        <span title="页面大小"
            ><CdxIcon :icon="cdxIconArticle" size="x-small" />{{ view.stats.size.toLocaleString() }}
            字节</span
        >
        <span title="内部链接"
            ><CdxIcon :icon="cdxIconLink" size="x-small" />{{ view.stats.links }}</span
        >
        <span v-if="view.stats.images" title="图片"
            ><CdxIcon :icon="cdxIconImage" size="x-small" />{{ view.stats.images }}</span
        >
        <span v-if="view.stats.categories" title="分类"
            ><CdxIcon :icon="cdxIconTag" size="x-small" />{{ view.stats.categories }}</span
        >
    </footer>
</template>
