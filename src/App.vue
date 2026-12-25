<script setup>
import AppPrompt from '@/components/AppPrompt.vue';
import { useSettingsStore } from '@/stores/settings';
import { useUiStore } from '@/stores/ui';
import { defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue';
import { useTheme } from 'vuetify';
import DeviceView from './views/DeviceView.vue';

const RemoteView = defineAsyncComponent(() => import('./views/RemoteView.vue'));

const ui = useUiStore();
const settings = useSettingsStore();
const theme = useTheme();
watch(
  () => settings.theme,
  (name) => theme.change(name),
  { immediate: true }
);

/** `null` shows the device view; otherwise the share code to watch. */
const readRemote = () => new URLSearchParams(window.location.search).get('remote');
const remoteId = ref(readRemote());

function openRemote(id) {
  const url = new URL(window.location.href);
  if (id === null) url.searchParams.delete('remote');
  else url.searchParams.set('remote', id);
  window.history.pushState(null, '', url);
  remoteId.value = id;
}

const onPopState = () => {
  remoteId.value = readRemote();
};
onMounted(() => window.addEventListener('popstate', onPopState));
onUnmounted(() => window.removeEventListener('popstate', onPopState));
</script>

<template>
  <v-app>
    <RemoteView v-if="remoteId !== null" :initial-id="remoteId" @close="openRemote(null)" />
    <DeviceView v-else @open-remote="openRemote('')" />
    <AppPrompt />
    <v-snackbar-queue v-model="ui.messages" location="bottom center" closable />
  </v-app>
</template>
