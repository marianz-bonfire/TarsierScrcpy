<script setup>
import { readAppDetails } from '@/services/app-details';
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
import { useSettingsStore } from '@/stores/settings';
import { useUiStore } from '@/stores/ui';
import { downloadBlob } from '@/utils/files';
import {
  mdiDotsVertical,
  mdiMagnify,
  mdiOpenInNew,
  mdiPlus,
  mdiRefresh,
  mdiViewGridOutline,
  mdiViewList,
} from '@mdi/js';
import { computed, onMounted, ref, shallowRef } from 'vue';
import AppIcon from './AppIcon.vue';
import InstallDialog from './InstallDialog.vue';

defineProps({ active: Boolean });

const device = useDeviceStore();
const ui = useUiStore();
const settings = useSettingsStore();

const apps = ref([]);
const loading = ref(false);
const error = ref('');
const search = ref('');
const filter = ref('user');
const showInstall = ref(false);
/** Package name -> export progress (0-1), or `true` while another task runs. */
const busy = ref({});

/** Package name -> `{ label, version, icon }`, filled in after the list shows. */
const details = shallowRef(new Map());
/** Details belong to one version of an app, so an update reads them again. */
const known = new Map();

/** One menu serves every app. */
const menu = ref({ open: false, target: null, app: null });

const FILTERS = [
  { title: 'Installed', value: 'user', test: (app) => !app.system },
  { title: 'System', value: 'system', test: (app) => app.system },
  { title: 'Disabled', value: 'disabled', test: (app) => !app.enabled },
  { title: 'All', value: 'all', test: () => true },
];
const filters = computed(() =>
  FILTERS.map(({ title, value, test }) => ({
    value,
    title: apps.value.length ? `${title} (${apps.value.filter(test).length})` : title,
  }))
);

const visible = computed(() => {
  const query = search.value?.trim().toLowerCase();
  const { test } = FILTERS.find(({ value }) => value === filter.value);
  return apps.value
    .filter(test)
    .map((app) => {
      const { label, version, icon } = details.value.get(app.name) ?? {};
      return { ...app, label: label || app.name, version: version || app.versionCode, icon };
    })
    .filter(
      ({ label, name }) =>
        !query || label.toLowerCase().includes(query) || name.toLowerCase().includes(query)
    )
    .sort(
      (a, b) =>
        // Packages without a name of their own go last.
        (a.label === a.name) - (b.label === b.name) || a.label.localeCompare(b.label)
    );
});

async function refresh() {
  loading.value = true;
  try {
    apps.value = await listPackages(device.adb);
    error.value = '';
  } catch (reason) {
    error.value = reason.message;
    return;
  } finally {
    loading.value = false;
  }
  loadDetails();
}
onMounted(refresh);

let loadingDetails = false;
let reloadDetails = false;

/** Names and icons are extras: when a phone refuses them, the list still works. */
async function loadDetails() {
  if (loadingDetails) {
    reloadDetails = true;
    return;
  }
  loadingDetails = true;
  const versions = new Map(apps.value.map(({ name, versionCode }) => [name, versionCode]));
  const missing = [...versions.keys()].filter((name) => known.get(name) !== versions.get(name));

  // Icons arrive one by one. Showing them in batches keeps scrolling smooth.
  const found = new Map(details.value);
  const show = () => {
    details.value = new Map(found);
  };
  const timer = setInterval(show, 400);
  try {
    if (missing.length) {
      await readAppDetails(device.adb, missing, (name, part) => {
        found.set(name, { ...found.get(name), ...part });
        if (part.icon) known.set(name, versions.get(name));
      });
    }
  } catch (reason) {
    console.warn('App names and icons are not available', reason);
  } finally {
    clearInterval(timer);
    show();
    loadingDetails = false;
  }
  if (reloadDetails) {
    reloadDetails = false;
    loadDetails();
  }
}

function openMenu(event, app) {
  menu.value = { open: true, target: event.currentTarget, app };
}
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
  run(app, { done: `${app.label} stopped`, failed: 'Could not stop the app' }, stopApp);

const toggleEnabled = (app) =>
  run(
    app,
    {
      done: `${app.label} ${app.enabled ? 'disabled' : 'enabled'}`,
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
    text: `This deletes all accounts, files and settings of ${app.label}. It cannot be undone.`,
    action: 'Clear data',
    color: 'error',
  });
  if (ok) run(app, { done: 'App data cleared', failed: 'Could not clear the data' }, clearApp);
}

async function uninstall(app) {
  const ok = await ui.confirm({
    title: 'Uninstall this app?',
    text: `${app.label} and its data will be removed from the phone.`,
    action: 'Uninstall',
    color: 'error',
  });
  if (ok) {
    run(
      app,
      { done: `${app.label} uninstalled`, failed: 'Could not uninstall', reload: true },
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
        placeholder="Search apps"
        aria-label="Search apps"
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
      <v-btn
        :icon="settings.appsView === 'grid' ? mdiViewList : mdiViewGridOutline"
        variant="text"
        size="small"
        :aria-label="settings.appsView === 'grid' ? 'Show as list' : 'Show as grid'"
        :title="settings.appsView === 'grid' ? 'Show as list' : 'Show as grid'"
        @click="settings.appsView = settings.appsView === 'grid' ? 'list' : 'grid'"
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
    <div v-else-if="settings.appsView === 'grid'" class="panel-body">
      <ul class="grid">
        <li v-for="app in visible" :key="app.name" class="tile" :class="{ off: !app.enabled }">
          <button
            type="button"
            class="tile-main"
            :disabled="!app.enabled"
            :title="`Open ${app.label}`"
            @click="launch(app)"
            @contextmenu.prevent="openMenu($event, app)"
          >
            <AppIcon :src="app.icon" :label="app.label" :size="52" />
            <span class="tile-label">{{ app.label }}</span>
          </button>
          <v-progress-circular
            v-if="busy[app.name]"
            :indeterminate="busy[app.name] === true"
            :model-value="busy[app.name] * 100"
            color="primary"
            size="20"
            width="3"
            class="tile-more"
            aria-label="Working"
          />
          <v-btn
            v-else
            :icon="mdiDotsVertical"
            variant="text"
            size="x-small"
            class="tile-more"
            :aria-label="`More actions for ${app.label}`"
            @click="openMenu($event, app)"
          />
        </li>
      </ul>
    </div>
    <v-virtual-scroll v-else :items="visible" :item-height="64" class="panel-body">
      <template #default="{ item }">
        <div class="app" :class="{ off: !item.enabled }" @contextmenu.prevent="openMenu($event, item)">
          <AppIcon :src="item.icon" :label="item.label" />
          <div class="app-text">
            <div class="truncate" :title="item.label">{{ item.label }}</div>
            <div class="muted small truncate" :title="item.name">{{ item.name }}</div>
          </div>
          <span class="muted small version truncate" :title="`Version ${item.version}`">
            {{ item.enabled ? item.version : 'Disabled' }}
          </span>
          <v-progress-circular
            v-if="busy[item.name]"
            :indeterminate="busy[item.name] === true"
            :model-value="busy[item.name] * 100"
            color="primary"
            size="22"
            width="3"
            class="mx-2"
            aria-label="Working"
          />
          <template v-else>
            <v-btn
              :icon="mdiOpenInNew"
              :disabled="!item.enabled"
              variant="text"
              size="small"
              :aria-label="`Open ${item.label}`"
              title="Open on the phone"
              @click="launch(item)"
            />
            <v-btn
              :icon="mdiDotsVertical"
              variant="text"
              size="small"
              :aria-label="`More actions for ${item.label}`"
              title="More actions"
              @click="openMenu($event, item)"
            />
          </template>
        </div>
      </template>
    </v-virtual-scroll>

    <v-menu v-model="menu.open" :target="menu.target" location="bottom end">
      <v-list v-if="menu.app">
        <v-list-item title="Force stop" @click="stop(menu.app)" />
        <v-list-item title="Export APK" @click="exportApk(menu.app)" />
        <v-list-item
          :title="menu.app.enabled ? 'Disable' : 'Enable'"
          @click="toggleEnabled(menu.app)"
        />
        <v-list-item title="Clear data" base-color="error" @click="clear(menu.app)" />
        <v-list-item
          v-if="!menu.app.system"
          title="Uninstall"
          base-color="error"
          @click="uninstall(menu.app)"
        />
      </v-list>
    </v-menu>
    <InstallDialog v-model="showInstall" @installed="refresh" />
  </div>
</template>

<style scoped>
.search {
  flex: 1 1 180px;
}

.filter {
  flex: 0 0 160px;
}

.panel-body {
  container-type: inline-size;
}

.app {
  display: flex;
  align-items: center;
  gap: 4px;
  height: 64px;
  padding: 0 12px 0 20px;
  border-bottom: 1px solid var(--line);
}

.app:hover {
  background: rgba(var(--v-theme-on-surface), 0.04);
}

.app-text {
  flex: 1;
  min-width: 0;
  margin-left: 12px;
  font-size: 0.9375rem;
}

.small {
  font-size: 0.8125rem;
}

.version {
  flex: 0 1 auto;
  max-width: 130px;
  margin: 0 8px;
}

.off img,
.off .letter {
  filter: grayscale(1);
  opacity: 0.5;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
  gap: 4px;
  margin: 0;
  padding: 12px;
  list-style: none;
}

.tile {
  position: relative;
  contain-intrinsic-size: auto 116px;
  content-visibility: auto;
}

.tile-main {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: 100%;
  height: 116px;
  padding: 14px 8px 8px;
  border: 0;
  border-radius: 12px;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.tile-main:disabled {
  cursor: default;
}

.tile:hover .tile-main,
.tile-main:focus-visible {
  background: rgba(var(--v-theme-on-surface), 0.06);
}

.tile-main:focus-visible {
  outline-offset: -2px;
}

.tile-label {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  font-size: 0.8125rem;
  line-height: 1.25;
  overflow-wrap: anywhere;
  text-align: center;
}

.tile-more {
  position: absolute;
  top: 4px;
  right: 4px;
}

@media (hover: hover) {
  .tile:not(:hover, :focus-within) .tile-more.v-btn {
    opacity: 0;
  }
}

@container (max-width: 460px) {
  .version {
    display: none;
  }
}
</style>
