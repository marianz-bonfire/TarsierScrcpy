<script setup>
import {
  createFolder,
  deleteItem,
  HOME,
  isValidName,
  joinPath,
  listFolder,
  parentPath,
  readFile,
  renameItem,
  uploadFile,
} from '@/services/device-files';
import { useDeviceStore } from '@/stores/device';
import { useUiStore } from '@/stores/ui';
import { downloadBlob, fileKind } from '@/utils/files';
import { formatBytes, formatDate } from '@/utils/format';
import {
  mdiAndroid,
  mdiArrowUp,
  mdiDotsVertical,
  mdiFileDocumentOutline,
  mdiFileImageOutline,
  mdiFileMusicOutline,
  mdiFileOutline,
  mdiFileVideoOutline,
  mdiFolder,
  mdiFolderPlusOutline,
  mdiFolderZipOutline,
  mdiHomeOutline,
  mdiRefresh,
  mdiUpload,
} from '@mdi/js';
import { onMounted, ref } from 'vue';

defineProps({ active: Boolean });

const device = useDeviceStore();
const ui = useUiStore();

const KIND_ICONS = {
  image: mdiFileImageOutline,
  video: mdiFileVideoOutline,
  audio: mdiFileMusicOutline,
  document: mdiFileDocumentOutline,
  archive: mdiFolderZipOutline,
  app: mdiAndroid,
};
const iconFor = (item) =>
  item.isFolder ? mdiFolder : (KIND_ICONS[fileKind(item.name)] ?? mdiFileOutline);

const path = ref(HOME);
const address = ref(HOME);
const items = ref([]);
const loading = ref(false);
const task = ref(null);
const picker = ref(null);

let request = 0;

async function open(target) {
  const id = ++request;
  loading.value = true;
  try {
    const list = await listFolder(device.adb, target);
    if (id !== request) return;
    items.value = list;
    path.value = target;
  } catch (reason) {
    if (id === request) ui.notifyError('Could not open the folder', reason);
  } finally {
    if (id === request) {
      loading.value = false;
      address.value = path.value;
    }
  }
}
const refresh = () => open(path.value);
onMounted(refresh);

function openAddress() {
  const target = `/${address.value.split('/').filter(Boolean).join('/')}`;
  open(target);
}

async function run(failed, action) {
  try {
    await action();
  } catch (reason) {
    ui.notifyError(failed, reason);
  }
}

async function transfer(label, action) {
  if (task.value) return;
  task.value = { label, progress: 0 };
  await run(`${label} failed`, () =>
    action((progress) => {
      task.value.progress = progress;
    })
  );
  task.value = null;
}

async function upload(event) {
  const files = [...event.target.files];
  event.target.value = '';
  const folder = path.value;

  const existing = new Set(items.value.map(({ name }) => name));
  const replaced = files.filter(({ name }) => existing.has(name));
  if (replaced.length) {
    const ok = await ui.confirm({
      title: 'Replace existing files?',
      text: `Already in this folder: ${replaced.map(({ name }) => name).join(', ')}`,
      action: 'Replace',
      color: 'error',
    });
    if (!ok) return;
  }

  for (const file of files) {
    await transfer(`Uploading ${file.name}`, (report) =>
      uploadFile(device.adb, folder, file, report)
    );
  }
  await refresh();
}

const download = (item) =>
  transfer(`Downloading ${item.name}`, async (report) => {
    downloadBlob(await readFile(device.adb, item, report), item.name);
  });

async function askName(title, action, value = '') {
  const name = await ui.confirm({ title, action, input: { label: 'Name', value } });
  if (!name) return '';
  if (isValidName(name)) return name;
  ui.notify('That name cannot be used', 'error');
  return '';
}

async function addFolder() {
  const name = await askName('New folder', 'Create');
  if (!name) return;
  await run('Could not create the folder', () =>
    createFolder(device.adb, joinPath(path.value, name))
  );
  await refresh();
}

async function rename(item) {
  const name = await askName('Rename', 'Rename', item.name);
  if (!name || name === item.name) return;
  if (items.value.some((other) => other.name === name)) {
    ui.notify(`${name} already exists`, 'error');
    return;
  }
  await run('Could not rename', () =>
    renameItem(device.adb, item.path, joinPath(path.value, name))
  );
  await refresh();
}

async function remove(item) {
  const ok = await ui.confirm({
    title: `Delete ${item.name}?`,
    text: item.isFolder
      ? 'The folder and everything inside it will be deleted from the phone.'
      : 'The file will be deleted from the phone.',
    action: 'Delete',
    color: 'error',
  });
  if (!ok) return;
  await run('Could not delete', () => deleteItem(device.adb, item.path));
  await refresh();
}

const activate = (item) => (item.isFolder ? open(item.path) : download(item));
</script>

<template>
  <div class="panel">
    <div class="panel-toolbar">
      <v-btn
        :icon="mdiHomeOutline"
        variant="text"
        size="small"
        aria-label="Home folder"
        title="Home folder"
        @click="open(HOME)"
      />
      <v-btn
        :icon="mdiArrowUp"
        variant="text"
        size="small"
        aria-label="Parent folder"
        title="Parent folder"
        :disabled="path === '/'"
        @click="open(parentPath(path))"
      />
      <form class="address" @submit.prevent="openAddress">
        <v-text-field v-model="address" aria-label="Folder path" spellcheck="false" />
      </form>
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
        :icon="mdiFolderPlusOutline"
        variant="text"
        size="small"
        aria-label="New folder"
        title="New folder"
        @click="addFolder"
      />
      <v-btn color="primary" :prepend-icon="mdiUpload" :disabled="Boolean(task)" @click="picker.click()">
        Upload
      </v-btn>
      <input ref="picker" type="file" multiple hidden @change="upload" />
    </div>

    <div v-if="task" class="task" role="status">
      <span class="truncate">{{ task.label }}</span>
      <v-progress-linear :model-value="task.progress * 100" color="primary" height="4" rounded />
    </div>

    <div v-if="!items.length" class="empty">
      <v-progress-circular v-if="loading" indeterminate color="primary" aria-label="Loading" />
      <span v-else>This folder is empty.</span>
    </div>
    <v-virtual-scroll v-else :items="items" :item-height="52" class="panel-body">
      <template #default="{ item }">
        <div class="file">
          <button
            type="button"
            class="file-main"
            :title="item.isFolder ? 'Open' : 'Download'"
            @click="activate(item)"
          >
            <v-icon
              :icon="iconFor(item)"
              :color="item.isFolder ? 'accent' : 'secondary'"
              size="22"
            />
            <span class="truncate name">{{ item.name }}</span>
            <span class="muted size">{{ item.isFolder ? '' : formatBytes(item.size) }}</span>
            <span class="muted date">{{ formatDate(item.modified) }}</span>
          </button>
          <v-menu>
            <template #activator="{ props }">
              <v-btn
                v-bind="props"
                :icon="mdiDotsVertical"
                variant="text"
                size="small"
                :aria-label="`Actions for ${item.name}`"
              />
            </template>
            <v-list>
              <v-list-item v-if="!item.isFolder" title="Download" @click="download(item)" />
              <v-list-item title="Rename" @click="rename(item)" />
              <v-list-item title="Delete" base-color="error" @click="remove(item)" />
            </v-list>
          </v-menu>
        </div>
      </template>
    </v-virtual-scroll>
  </div>
</template>

<style scoped>
.address {
  flex: 1 1 160px;
}

.task {
  flex: none;
  padding: 10px 20px;
  border-bottom: 1px solid var(--line);
  font-size: 0.875rem;
}

.file {
  display: flex;
  align-items: center;
  height: 52px;
  padding-right: 12px;
  border-bottom: 1px solid var(--line);
}

.file-main {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 12px;
  min-width: 0;
  height: 100%;
  padding: 0 8px 0 20px;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 0.9375rem;
  text-align: left;
  cursor: pointer;
}

.file-main:hover {
  background: rgba(var(--v-theme-on-surface), 0.04);
}

.name {
  flex: 1;
}

.size,
.date {
  flex: none;
  font-size: 0.8125rem;
  font-variant-numeric: tabular-nums;
}

.size {
  width: 76px;
  text-align: right;
}

.date {
  width: 120px;
  text-align: right;
}

.panel-body {
  container-type: inline-size;
}

@container (max-width: 520px) {
  .date {
    display: none;
  }
}
</style>
