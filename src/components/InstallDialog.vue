<script setup>
import { installApks } from '@/services/packages';
import { useDeviceStore } from '@/stores/device';
import { useUiStore } from '@/stores/ui';
import { reactive, ref, watch } from 'vue';

const open = defineModel({ type: Boolean });
const emit = defineEmits(['installed']);

const device = useDeviceStore();
const ui = useUiStore();

const files = ref([]);
const progress = ref(null);
const error = ref('');
const options = reactive({
  grantRuntimePermissions: true,
  allowTest: true,
  requestDowngrade: false,
});

const labels = {
  grantRuntimePermissions: 'Grant all permissions',
  allowTest: 'Allow test builds',
  requestDowngrade: 'Allow installing an older version',
};

watch(open, () => {
  files.value = [];
  error.value = '';
});

async function install() {
  progress.value = 0;
  error.value = '';
  try {
    await installApks(device.adb, files.value, { ...options }, (value) => {
      progress.value = value;
    });
    ui.notify('App installed');
    emit('installed');
    open.value = false;
  } catch (reason) {
    error.value = reason.message;
  } finally {
    progress.value = null;
  }
}
</script>

<template>
  <v-dialog v-model="open" max-width="480" :persistent="progress !== null">
    <v-card>
      <form @submit.prevent="install">
        <h2 class="dialog-title">Install an app</h2>
        <div class="dialog-body">
          <v-file-input
            v-model="files"
            label="APK file"
            accept=".apk"
            multiple
            variant="outlined"
            density="comfortable"
            hint="For a split app, choose all of its APK files together."
            persistent-hint
            show-size
            :disabled="progress !== null"
            class="mb-3"
          />
          <v-checkbox
            v-for="(label, key) in labels"
            :key="key"
            v-model="options[key]"
            :label="label"
            :disabled="progress !== null"
          />
          <div v-if="progress !== null" class="mt-4" role="status">
            <v-progress-linear
              :model-value="progress * 100"
              :indeterminate="progress >= 1"
              color="primary"
              height="6"
              rounded
            />
            <p class="muted mt-2 mb-0">
              {{ progress < 1 ? `Copying, ${Math.floor(progress * 100)}%` : 'Installing' }}
            </p>
          </div>
          <v-alert v-if="error" type="error" title="The app was not installed" class="mt-4">
            {{ error }}
          </v-alert>
        </div>
        <div class="dialog-actions">
          <v-btn variant="text" :disabled="progress !== null" @click="open = false">Cancel</v-btn>
          <v-btn type="submit" color="primary" :disabled="!files.length" :loading="progress !== null">
            Install
          </v-btn>
        </div>
      </form>
    </v-card>
  </v-dialog>
</template>
