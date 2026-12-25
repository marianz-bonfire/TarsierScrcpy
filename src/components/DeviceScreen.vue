<script setup>
import { installApks } from '@/services/packages';
import { UPLOAD_FOLDER, uploadFile } from '@/services/device-files';
import { useDeviceStore } from '@/stores/device';
import { useMirrorStore } from '@/stores/mirror';
import { useUiStore } from '@/stores/ui';
import { clientToNormalized } from '@/utils/coords';
import { formatDuration } from '@/utils/format';
import { mdiTrayArrowDown } from '@mdi/js';
import { computed, onUnmounted, ref, watch } from 'vue';
import ScreenToolbar from './ScreenToolbar.vue';

const device = useDeviceStore();
const mirror = useMirrorStore();
const ui = useUiStore();

const stage = ref(null);
const screen = ref(null);
const dropping = ref(false);
const transfer = ref('');

const aspect = computed(() =>
  mirror.size.width ? mirror.size.width / mirror.size.height : 9 / 19.5
);

/** The session owns the canvas; it is placed here while mirroring runs. */
watch(
  [() => mirror.session, screen],
  ([session, element]) => {
    if (!element) return;
    element.querySelector('canvas')?.remove();
    if (session) element.prepend(session.canvas);
  },
  { flush: 'post', immediate: true }
);

/* ---------- Pointer ---------- */

const pointers = new Map();

function locate(event) {
  const { width, height } = mirror.size;
  return clientToNormalized(
    event.clientX,
    event.clientY,
    mirror.session.canvas.getBoundingClientRect(),
    width,
    height
  );
}

const toTouch = (event) => ({
  ...locate(event),
  pointerId: event.pointerType === 'mouse' ? undefined : event.pointerId,
  pressure: event.pressure || 1,
});

function onPointerDown(event) {
  if (!mirror.running) return;
  screen.value.focus({ preventScroll: true });
  event.preventDefault();
  if (event.pointerType === 'mouse' && event.button !== 0) {
    // Same shortcuts as desktop scrcpy: right click is Back, middle is Home.
    if (event.button === 2) mirror.act('Back failed', (session) => session.back());
    if (event.button === 1) mirror.act('Home failed', (session) => session.press('AndroidHome'));
    return;
  }
  screen.value.setPointerCapture(event.pointerId);
  const touch = toTouch(event);
  pointers.set(event.pointerId, touch);
  mirror.session.touch('down', touch);
}

function onPointerMove(event) {
  if (!mirror.running || !pointers.has(event.pointerId)) return;
  const touch = toTouch(event);
  pointers.set(event.pointerId, touch);
  mirror.session.touch('move', touch);
}

/** Also handles lost captures, so the device never keeps a finger pressed. */
function onPointerEnd(event) {
  const touch = pointers.get(event.pointerId);
  if (!touch) return;
  pointers.delete(event.pointerId);
  mirror.session?.touch('up', touch);
}

function onWheel(event) {
  if (!mirror.running) return;
  mirror.session.scroll({ ...locate(event), deltaX: event.deltaX, deltaY: event.deltaY });
}

/* ---------- Keyboard ---------- */

function onKeyDown(event) {
  const keyboard = mirror.session?.keyboard;
  if (!mirror.running || !keyboard) return;
  if ((event.ctrlKey || event.metaKey) && event.code === 'KeyV') {
    // The browser's paste event delivers the text, see onPaste.
    return;
  }
  event.preventDefault();
  keyboard.syncLocks(event);
  keyboard.down(event.code);
}

function onKeyUp(event) {
  const keyboard = mirror.session?.keyboard;
  if (!keyboard) return;
  event.preventDefault();
  keyboard.up(event.code);
}

function onPaste(event) {
  const text = event.clipboardData.getData('text/plain');
  if (!text || !mirror.running) return;
  event.preventDefault();
  mirror.act('Paste failed', async (session) => {
    // Ctrl is still held down here and would alter the paste.
    await session.keyboard.reset();
    await session.paste(text);
  });
}

const releaseKeys = () => mirror.session?.keyboard?.reset();
onUnmounted(releaseKeys);

/* ---------- File drop ---------- */

async function onDrop(event) {
  dropping.value = false;
  if (transfer.value) return;
  const files = [...event.dataTransfer.files];
  const apks = files.filter(({ name }) => name.toLowerCase().endsWith('.apk'));
  const others = files.filter((file) => !apks.includes(file));
  try {
    for (const apk of apks) {
      transfer.value = `Installing ${apk.name}`;
      await installApks(device.adb, [apk], { grantRuntimePermissions: true });
      ui.notify(`${apk.name} installed`);
    }
    for (const file of others) {
      transfer.value = `Copying ${file.name}`;
      await uploadFile(device.adb, UPLOAD_FOLDER, file);
      ui.notify(`${file.name} copied to Download`);
    }
  } catch (error) {
    ui.notifyError('The transfer failed', error);
  } finally {
    transfer.value = '';
  }
}

const onDragLeave = (event) => {
  if (!stage.value.contains(event.relatedTarget)) dropping.value = false;
};
</script>

<template>
  <div
    ref="stage"
    class="stage"
    @dragover.prevent="dropping = true"
    @dragleave="onDragLeave"
    @drop.prevent="onDrop"
  >
    <div class="viewport">
      <div
        ref="screen"
        class="screen"
        :style="{ '--aspect': aspect }"
        tabindex="0"
        role="application"
        aria-label="Mirrored device screen. Click to control it with the mouse and keyboard."
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerEnd"
        @pointercancel="onPointerEnd"
        @lostpointercapture="onPointerEnd"
        @contextmenu.prevent
        @wheel.prevent="onWheel"
        @keydown="onKeyDown"
        @keyup="onKeyUp"
        @paste="onPaste"
        @blur="releaseKeys"
      >
        <div v-if="mirror.status === 'starting'" class="cover" role="status">
          <v-progress-circular indeterminate size="36" width="3" />
          {{ mirror.step || 'Starting mirroring' }}
        </div>
        <div v-else-if="mirror.status === 'error'" class="cover" role="alert">
          <strong>Mirroring is not running</strong>
          <span class="cover-detail">{{ mirror.error }}</span>
          <v-btn color="primary" size="small" @click="mirror.start()">Try again</v-btn>
        </div>
        <div v-if="dropping || transfer" class="cover">
          <v-progress-circular v-if="transfer" indeterminate size="36" width="3" />
          <v-icon v-else :icon="mdiTrayArrowDown" size="40" />
          {{ transfer || 'Drop an APK to install it, or any file to copy it to Download' }}
        </div>
      </div>
    </div>
    <ScreenToolbar :stage="stage" />
    <div v-if="mirror.running" class="status mono">
      <span v-if="mirror.recording" class="recording">Recording {{ formatDuration(mirror.recordingSeconds) }}</span>
      <span>{{ mirror.size.width }}×{{ mirror.size.height }}</span>
      <span>{{ mirror.stats.fps }} fps</span>
      <span>{{ mirror.stats.bitRate.toFixed(1) }} Mbps</span>
    </div>
  </div>
</template>

<style scoped>
.stage {
  display: grid;
  grid-template: minmax(0, 1fr) auto / minmax(0, 1fr) auto;
  gap: 12px;
  height: 100%;
  padding: 16px;
  background: rgb(var(--v-theme-background));
}

/* A size container lets the screen fit both directions without scripting. */
.viewport {
  display: grid;
  place-items: center;
  container-type: size;
}

.screen {
  position: relative;
  width: min(100cqw, calc(100cqh * var(--aspect)));
  aspect-ratio: var(--aspect);
  overflow: hidden;
  border-radius: 18px;
  background: #05090a;
  box-shadow: 0 0 0 4px #1d2a2d, 0 12px 32px rgba(0, 0, 0, 0.22);
  color: #e8f0f0;
  cursor: default;
  touch-action: none;
  user-select: none;
}

.screen:focus {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 5px;
}

.screen :deep(canvas) {
  display: block;
  width: 100%;
  height: 100%;
}

.cover {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 24px;
  background: rgba(5, 9, 10, 0.86);
  text-align: center;
}

.cover-detail {
  max-height: 40%;
  overflow: auto;
  font-size: 0.8125rem;
  overflow-wrap: anywhere;
  white-space: pre-line;
  opacity: 0.8;
}

.status {
  display: flex;
  grid-column: 1 / -1;
  flex-wrap: wrap;
  justify-content: center;
  gap: 4px 18px;
  color: var(--muted);
  font-size: 0.75rem;
}

.recording {
  color: rgb(var(--v-theme-error));
}
</style>
