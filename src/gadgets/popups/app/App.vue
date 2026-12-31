<script setup lang="ts">
import PopupWindow from '../popup/PopupWindow.vue';
import SettingsDialog from '../settings/SettingsDialog.vue';
import { dialog, panels } from './manager';
</script>
<template>
    <PopupWindow v-for="panel in panels" :key="panel.id" :panel="panel" />
    <SettingsDialog v-if="dialog" />
</template>
