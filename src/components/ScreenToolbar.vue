<script setup>
import { useDeviceStore } from '@/stores/device';
import { useMirrorStore } from '@/stores/mirror';
import { useUiStore } from '@/stores/ui';
import {
  mdiArrowLeft,
  mdiBellOutline,
  mdiCameraOutline,
  mdiCircleOutline,
  mdiDotsHorizontal,
  mdiEyeOffOutline,
  mdiEyeOutline,
  mdiFullscreen,
  mdiFullscreenExit,
  mdiPower,
  mdiRecordCircleOutline,
  mdiRestart,
  mdiScreenRotation,
  mdiSpeaker,
  mdiSpeakerOff,
  mdiSquareOutline,
  mdiStop,
  mdiVolumeMinus,
  mdiVolumePlus,
} from '@mdi/js';
import { computed, onMounted, onUnmounted, ref } from 'vue';

const props = defineProps({
  /** Element shown in full screen. */
  stage: { type: Object, default: null },
});

const device = useDeviceStore();
const mirror = useMirrorStore();
const ui = useUiStore();

const fullscreen = ref(false);
const notificationsOpen = ref(false);

const syncFullscreen = () => {
  fullscreen.value = Boolean(document.fullscreenElement);
};
onMounted(() => document.addEventListener('fullscreenchange', syncFullscreen));
onUnmounted(() => document.removeEventListener('fullscreenchange', syncFullscreen));

const toggleFullscreen = () =>
  document.fullscreenElement
    ? document.exitFullscreen()
    : props.stage.requestFullscreen().catch((error) => ui.notifyError('Full screen failed', error));

const press = (label, code) => () => mirror.act(`${label} failed`, (session) => session.press(code));

const toggleNotifications = () =>
  mirror.act('Could not open notifications', async (session) => {
    if (notificationsOpen.value) await session.collapseNotifications();
    else await session.expandNotifications();
    notificationsOpen.value = !notificationsOpen.value;
  });

const groups = computed(() => [
  [
    { label: 'Back', icon: mdiArrowLeft, run: () => mirror.act('Back failed', (s) => s.back()) },
    { label: 'Home', icon: mdiCircleOutline, run: press('Home', 'AndroidHome') },
    { label: 'Recent apps', icon: mdiSquareOutline, run: press('Recent apps', 'AndroidAppSwitch') },
  ],
  [
    { label: 'Screenshot', icon: mdiCameraOutline, run: mirror.screenshot },
    {
      label: mirror.recording ? 'Stop recording' : 'Record',
      icon: mirror.recording ? mdiStop : mdiRecordCircleOutline,
      color: mirror.recording ? 'error' : undefined,
      run: mirror.toggleRecording,
    },
    {
      label: fullscreen.value ? 'Leave full screen' : 'Full screen',
      icon: fullscreen.value ? mdiFullscreenExit : mdiFullscreen,
      run: toggleFullscreen,
    },
  ],
  [
    { label: 'Volume up', icon: mdiVolumePlus, run: press('Volume up', 'VolumeUp') },
    { label: 'Volume down', icon: mdiVolumeMinus, run: press('Volume down', 'VolumeDown') },
    mirror.hasAudio && {
      label: mirror.muted ? 'Play sound on this computer' : 'Mute sound on this computer',
      icon: mirror.muted ? mdiSpeakerOff : mdiSpeaker,
      run: mirror.toggleMuted,
    },
  ].filter(Boolean),
  [
    {
      label: 'Rotate',
      icon: mdiScreenRotation,
      run: () => mirror.act('Rotate failed', (session) => session.rotate()),
    },
    { label: 'Notifications', icon: mdiBellOutline, run: toggleNotifications },
    {
      label: mirror.displayOn ? 'Turn off the phone display' : 'Turn on the phone display',
      icon: mirror.displayOn ? mdiEyeOutline : mdiEyeOffOutline,
      run: mirror.toggleDisplay,
    },
    { label: 'Power button', icon: mdiPower, run: press('Power button', 'Power') },
  ],
]);

const powerActions = [
  { title: 'Restart', run: (power) => power.reboot() },
  { title: 'Restart to recovery', run: (power) => power.recovery() },
  { title: 'Restart to bootloader', run: (power) => power.bootloader() },
  { title: 'Shut down', run: (power) => power.powerOff() },
];

async function runPower({ title, run }) {
  const ok = await ui.confirm({
    title: `${title}?`,
    text: `${device.current.name} will disconnect.`,
    action: title,
    color: 'error',
  });
  // The phone drops the connection before it can reply.
  if (ok) await run(device.adb.power).catch(() => {});
}
</script>

<template>
  <div class="toolbar" role="toolbar" aria-label="Device controls" aria-orientation="vertical">
    <template v-for="(group, index) in groups" :key="index">
      <v-divider v-if="index" class="separator" />
      <v-btn
        v-for="button in group"
        :key="button.label"
        :icon="button.icon"
        :color="button.color"
        :aria-label="button.label"
        :title="button.label"
        :disabled="!mirror.running"
        variant="text"
        size="small"
        density="comfortable"
        @click="button.run"
      />
    </template>
    <v-divider class="separator" />
    <v-menu location="end">
      <template #activator="{ props: menu }">
        <v-btn
          v-bind="menu"
          :icon="mdiDotsHorizontal"
          aria-label="Power options"
          title="Power options"
          variant="text"
          size="small"
          density="comfortable"
        />
      </template>
      <v-list>
        <v-list-item :prepend-icon="mdiRestart" title="Restart mirroring" @click="mirror.start()" />
        <v-divider class="my-1" />
        <v-list-item
          v-for="action in powerActions"
          :key="action.title"
          :title="action.title"
          @click="runPower(action)"
        />
      </v-list>
    </v-menu>
  </div>
</template>

<style scoped>
.toolbar {
  display: flex;
  flex-direction: column;
  align-items: center;
  align-self: center;
  max-height: 100%;
  padding: 6px;
  overflow-y: auto;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: rgb(var(--v-theme-surface));
}

.separator {
  flex: none;
  width: 24px;
  margin: 5px 0;
}
</style>
