import { DEFAULT_BRIDGE_URL } from '@/services/bridge';
import { defineStore } from 'pinia';
import { reactive, toRefs, watch } from 'vue';

const STORAGE_KEY = 'tarsier-settings';

export const DEFAULT_SETTINGS = Object.freeze({
  theme: 'system',
  videoCodec: 'h264',
  maxSize: 1920,
  videoBitRate: 8,
  maxFps: 60,
  audio: true,
  stayAwake: true,
  showTouches: false,
  clipboardSync: true,
  autoReconnect: true,
  appsView: 'list',
  bridgeUrl: DEFAULT_BRIDGE_URL,
});

/** Settings that only take effect when mirroring restarts. */
export const STREAM_SETTINGS = [
  'videoCodec',
  'maxSize',
  'videoBitRate',
  'maxFps',
  'audio',
  'stayAwake',
  'showTouches',
  'clipboardSync',
];

/** Keep saved values only when they still match the expected type. */
export function mergeSettings(saved) {
  const merged = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(merged)) {
    if (typeof saved?.[key] === typeof merged[key]) merged[key] = saved[key];
  }
  return merged;
}

function load() {
  try {
    return mergeSettings(JSON.parse(localStorage.getItem(STORAGE_KEY)));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export const useSettingsStore = defineStore('settings', () => {
  const settings = reactive(load());
  watch(settings, (value) => localStorage.setItem(STORAGE_KEY, JSON.stringify(value)));

  const reset = () => Object.assign(settings, DEFAULT_SETTINGS);

  return { ...toRefs(settings), reset };
});
