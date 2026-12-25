<script setup>
import { isHevcSupported } from '@/services/scrcpy-session';
import { useMirrorStore } from '@/stores/mirror';
import { STREAM_SETTINGS, useSettingsStore } from '@/stores/settings';
import { onMounted, ref, watch } from 'vue';

const open = defineModel({ type: Boolean });

const settings = useSettingsStore();
const mirror = useMirrorStore();

const codecs = ref([{ title: 'H.264 (most compatible)', value: 'h264' }]);
onMounted(async () => {
  if (await isHevcSupported()) {
    codecs.value.push({ title: 'H.265 (sharper at the same bit rate)', value: 'h265' });
  }
});

const themes = [
  { title: 'Match system', value: 'system' },
  { title: 'Light', value: 'light' },
  { title: 'Dark', value: 'dark' },
];
const sizes = [
  { title: 'Original', value: 0 },
  { title: '1920 px', value: 1920 },
  { title: '1600 px', value: 1600 },
  { title: '1280 px', value: 1280 },
  { title: '1024 px', value: 1024 },
];
const frameRates = [15, 30, 60, 90, 120].map((value) => ({ title: `${value} fps`, value }));

const snapshot = () => JSON.stringify(STREAM_SETTINGS.map((key) => settings[key]));
let before = '';

/** Apply stream changes once, when the dialog closes. */
watch(open, (isOpen) => {
  if (isOpen) before = snapshot();
  else if (before !== snapshot() && mirror.status !== 'idle') mirror.start();
});
</script>

<template>
  <v-dialog v-model="open" max-width="560" scrollable>
    <v-card>
      <h2 class="dialog-title">Settings</h2>
      <v-card-text class="dialog-body">
        <h3>Video</h3>
        <div class="grid">
          <v-select v-model="settings.maxSize" :items="sizes" label="Longest side" />
          <v-select v-model="settings.maxFps" :items="frameRates" label="Frame rate limit" />
          <v-select v-model="settings.videoCodec" :items="codecs" label="Video format" class="wide" />
        </div>
        <v-slider
          v-model="settings.videoBitRate"
          :min="1"
          :max="32"
          :step="1"
          color="primary"
          label="Bit rate"
          hide-details
        >
          <template #append>
            <span class="rate">{{ settings.videoBitRate }} Mbps</span>
          </template>
        </v-slider>

        <h3>Phone</h3>
        <v-switch v-model="settings.audio" label="Play the phone's sound here (Android 11 or later)" />
        <v-switch v-model="settings.clipboardSync" label="Copy text from the phone to this computer" />
        <v-switch v-model="settings.stayAwake" label="Keep the phone awake while charging" />
        <v-switch v-model="settings.showTouches" label="Show touches on the phone" />

        <h3>App</h3>
        <v-select v-model="settings.theme" :items="themes" label="Appearance" class="mb-2" />
        <v-switch v-model="settings.autoReconnect" label="Reconnect when a USB phone is plugged back in" />
        <v-text-field v-model="settings.bridgeUrl" label="Wireless bridge address" class="mt-3" />
      </v-card-text>
      <div class="dialog-actions">
        <v-btn variant="text" @click="settings.reset()">Restore defaults</v-btn>
        <v-spacer />
        <v-btn color="primary" @click="open = false">Done</v-btn>
      </div>
    </v-card>
  </v-dialog>
</template>

<style scoped>
h3 {
  margin: 24px 0 12px;
  font-size: 0.9375rem;
  font-weight: 600;
}

h3:first-child {
  margin-top: 4px;
}

.grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
  margin-bottom: 14px;
}

.wide {
  grid-column: 1 / -1;
}

.rate {
  min-width: 68px;
  font-variant-numeric: tabular-nums;
  text-align: right;
}
</style>
