<script setup>
import {
  clearApp,
  exportApks,
  launchApp,
  listPackages,
  setAppEnabled,
  stopApp,
  uninstallApp,
} from '@/services/packages';
import { useDeviceStore } from '@/stores/device';
import { useUiStore } from '@/stores/ui';
import { downloadBlob } from '@/utils/files';
import { mdiDotsVertical, mdiMagnify, mdiPlay, mdiPlus, mdiRefresh } from '@mdi/js';
import { computed, onMounted, ref } from 'vue';
import InstallDialog from './InstallDialog.vue';

defineProps({ active: Boolean });

const device = useDeviceStore();
const ui = useUiStore();

const apps = ref([]);
const loading = ref(false);
const error = ref('');
const search = ref('');
const filter = ref('user');
const showInstall = ref(false);
/** Package name -> export progress (0-1), or `true` while another task runs. */
const busy = ref({});

const filters = [
  { title: 'Installed apps', value: 'user' },
  { title: 'System apps', value: 'system' },
  { title: 'Disabled apps', value: 'disabled' },
  { title: 'All apps', value: 'all' },
];

const visible = computed(() => {
  const query = search.value.trim().toLowerCase();
  return apps.value.filter((app) => {
    if (query && !app.name.toLowerCase().includes(query)) return false;
    if (filter.value === 'user') return !app.system;
    if (filter.value === 'system') return app.system;
    if (filter.value === 'disabled') return !app.enabled;
    return true;
  });
});

async function refresh() {
  loading.value = true;
  try {
    apps.value = await listPackages(device.adb);
    error.value = '';
  } catch (reason) {
    error.value = reason.message;
  } finally {
    loading.value = false;
  }
}
onMounted(refresh);

async function run(app, { done, failed, reload }, task) {
  if (busy.value[app.name]) return;
  busy.value[app.name] = true;
  try {
    await task(device.adb, app.name);
    if (done) ui.notify(done);
    if (reload) await refresh();
  } catch (reason) {
    ui.notifyError(failed, reason);
  } finally {
    delete busy.value[app.name];
  }
}

const launch = (app) => run(app, { failed: 'Could not open the app' }, launchApp);

const stop = (app) =>
  run(app, { done: `${app.name} stopped`, failed: 'Could not stop the app' }, stopApp);

const toggleEnabled = (app) =>
  run(
    app,
    {
      done: `${app.name} ${app.enabled ? 'disabled' : 'enabled'}`,
      failed: 'Could not change the app',
      reload: true,
    },
    (adb, name) => setAppEnabled(adb, name, !app.enabled)
  );

const exportApk = (app) =>
  run(app, { done: 'APK saved', failed: 'Export failed' }, async (adb, name) => {
    const files = await exportApks(adb, name, (progress) => {
      busy.value[name] = progress || true;
    });
    for (const { blob, fileName } of files) downloadBlob(blob, fileName);
  });

async function clear(app) {
  const ok = await ui.confirm({
    title: 'Clear app data?',
    text: `This deletes all accounts, files and settings of ${app.name}. It cannot be undone.`,
    action: 'Clear data',
    color: 'error',
  });
  if (ok) run(app, { done: 'App data cleared', failed: 'Could not clear the data' }, clearApp);
}

async function uninstall(app) {
  const ok = await ui.confirm({
    title: 'Uninstall this app?',
    text: `${app.name} and its data will be removed from the phone.`,
    action: 'Uninstall',
    color: 'error',
  });
  if (ok) {
    run(
      app,
      { done: `${app.name} uninstalled`, failed: 'Could not uninstall', reload: true },
      uninstallApp
    );
  }
}
</script>

<template>
  <div class="panel">
    <div class="panel-toolbar">
      <v-text-field
        v-model="search"
        :prepend-inner-icon="mdiMagnify"
        placeholder="Search packages"
        aria-label="Search packages"
        clearable
        class="search"
        @click:clear="search = ''"
      />
      <v-select v-model="filter" :items="filters" aria-label="Show" class="filter" />
      <v-btn
        :icon="mdiRefresh"
        :loading="loading"
        variant="text"
        size="small"
        aria-label="Refresh"
        title="Refresh"
        @click="refresh"
      />
      <v-btn color="primary" :prepend-icon="mdiPlus" @click="showInstall = true">Install APK</v-btn>
    </div>

    <div v-if="error" class="empty">
      <div>
        <p>The app list could not be read. {{ error }}</p>
        <v-btn variant="tonal" @click="refresh">Try again</v-btn>
      </div>
    </div>
    <div v-else-if="!visible.length" class="empty">
      <v-progress-circular v-if="loading" indeterminate color="primary" aria-label="Loading" />
      <span v-else>No apps match this view.</span>
    </div>
    <v-virtual-scroll v-else :items="visible" :item-height="60" class="panel-body">
      <template #default="{ item }">
        <div class="app">
          <div class="app-text">
            <div class="truncate" :title="item.name">{{ item.name }}</div>
            <div class="muted small">
              Version code {{ item.versionCode || 'unknown' }}<template v-if="!item.enabled">, disabled</template>
            </div>
          </div>
          <v-progress-circular
            v-if="busy[item.name]"
            :indeterminate="busy[item.name] === true"
            :model-value="busy[item.name] * 100"
            color="primary"
            size="22"
            width="3"
            aria-label="Working"
          />
          <template v-else>
            <v-btn
              :icon="mdiPlay"
              :disabled="!item.enabled"
              variant="text"
              size="small"
              :aria-label="`Open ${item.name}`"
              title="Open"
              @click="launch(item)"
            />
            <v-menu>
              <template #activator="{ props }">
                <v-btn
                  v-bind="props"
                  :icon="mdiDotsVertical"
                  variant="text"
                  size="small"
                  :aria-label="`More actions for ${item.name}`"
                />
              </template>
              <v-list>
                <v-list-item title="Force stop" @click="stop(item)" />
                <v-list-item title="Export APK" @click="exportApk(item)" />
                <v-list-item :title="item.enabled ? 'Disable' : 'Enable'" @click="toggleEnabled(item)" />
                <v-list-item title="Clear data" base-color="error" @click="clear(item)" />
                <v-list-item
                  v-if="!item.system"
                  title="Uninstall"
                  base-color="error"
                  @click="uninstall(item)"
                />
              </v-list>
            </v-menu>
          </template>
        </div>
      </template>
    </v-virtual-scroll>

    <InstallDialog v-model="showInstall" @installed="refresh" />
  </div>
</template>

<style scoped>
.search {
  flex: 1 1 180px;
}

.filter {
  flex: 0 0 170px;
}

.app {
  display: flex;
  align-items: center;
  gap: 4px;
  height: 60px;
  padding: 0 12px 0 20px;
  border-bottom: 1px solid var(--line);
}

.app-text {
  flex: 1;
  min-width: 0;
  font-size: 0.9375rem;
}

.small {
  font-size: 0.8125rem;
}
</style>
