<script setup>
import {
  mdiConsole,
  mdiFolderOutline,
  mdiInformationOutline,
  mdiPackageVariantClosed,
  mdiTextBoxSearchOutline,
} from '@mdi/js';
import { defineAsyncComponent, ref } from 'vue';
import OverviewPanel from './OverviewPanel.vue';

const tabs = [
  { id: 'overview', title: 'Overview', icon: mdiInformationOutline, panel: OverviewPanel },
  {
    id: 'apps',
    title: 'Apps',
    icon: mdiPackageVariantClosed,
    panel: defineAsyncComponent(() => import('./AppsPanel.vue')),
  },
  {
    id: 'files',
    title: 'Files',
    icon: mdiFolderOutline,
    panel: defineAsyncComponent(() => import('./FilesPanel.vue')),
  },
  {
    id: 'terminal',
    title: 'Terminal',
    icon: mdiConsole,
    panel: defineAsyncComponent(() => import('./TerminalPanel.vue')),
  },
  {
    id: 'logcat',
    title: 'Logcat',
    icon: mdiTextBoxSearchOutline,
    panel: defineAsyncComponent(() => import('./LogcatPanel.vue')),
  },
];

const tab = ref('overview');
/** Panels load on first use, then stay alive so shells and logs keep running. */
const opened = ref(new Set([tab.value]));
</script>

<template>
  <div class="panel">
    <v-tabs
      v-model="tab"
      color="primary"
      density="comfortable"
      show-arrows
      class="tabs"
      @update:model-value="(id) => opened.add(id)"
    >
      <v-tab v-for="item in tabs" :key="item.id" :value="item.id" :prepend-icon="item.icon" class="text-none">
        {{ item.title }}
      </v-tab>
    </v-tabs>
    <div class="content">
      <template v-for="item in tabs" :key="item.id">
        <component
          :is="item.panel"
          v-if="opened.has(item.id)"
          v-show="tab === item.id"
          :active="tab === item.id"
        />
      </template>
    </div>
  </div>
</template>

<style scoped>
.tabs {
  flex: none;
  border-bottom: 1px solid var(--line);
}

.content {
  flex: 1;
  min-height: 0;
}
</style>
