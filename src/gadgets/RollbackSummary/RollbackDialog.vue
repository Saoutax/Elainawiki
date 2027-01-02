<script setup lang="ts">
import { CdxDialog, CdxField, CdxTextInput } from '@wikimedia/codex';
import { ref } from 'vue';

const emit = defineEmits<{ finish: [summary: string | null] }>();
const msg = wgULS;
const summary = ref('');
const submit = () => emit('finish', summary.value);
const cancel = () => emit('finish', null);
const primaryAction = { label: msg('确认', '確認'), actionType: 'progressive' as const };
const defaultAction = { label: '取消' };
</script>

<template>
    <CdxDialog
        :open="true"
        title="回退小工具"
        :primary-action="primaryAction"
        :default-action="defaultAction"
        :use-close-button="true"
        close-button-label="关闭"
        @primary="submit"
        @default="cancel"
        @update:open="!$event && cancel()"
    >
        <ul>
            <li>
                {{ msg('回退操作的编辑摘要', '還原操作的編輯摘要') }}：<code>xxx // Rollback</code>
            </li>
            <li>
                {{ msg('空白则使用默认回退摘要', '留空則使用默認的還原摘要') }}，{{
                    msg('取消则不进行回退', '取消則不進行還原')
                }}
            </li>
        </ul>
        <form @submit.prevent="submit">
            <CdxField>
                <template #label>{{ msg('请输入回退摘要', '請輸入還原摘要') }}：</template>
                <CdxTextInput v-model="summary" />
            </CdxField>
        </form>
    </CdxDialog>
</template>
