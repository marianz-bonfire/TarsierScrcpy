<script setup>
import DeviceMenu from '@/components/DeviceMenu.vue';
import DeviceScreen from '@/components/DeviceScreen.vue';
import DeviceTools from '@/components/DeviceTools.vue';
import SettingsDialog from '@/components/SettingsDialog.vue';
import ShareButton from '@/components/ShareButton.vue';
import WelcomePanel from '@/components/WelcomePanel.vue';
import WirelessDialog from '@/components/WirelessDialog.vue';
import { useDeviceStore } from '@/stores/device';
import { useMirrorStore } from '@/stores/mirror';
import { mdiCast, mdiCogOutline, mdiDockRight, mdiHelpCircleOutline } from '@mdi/js';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useDisplay } from 'vuetify';

defineEmits(['open-remote']);

const device = useDeviceStore();
const mirror = useMirrorStore();
const { width: windowWidth } = useDisplay();
/** Opens in a new tab, so reading it never interrupts mirroring. */
const docsUrl = `${import.meta.env.BASE_URL}docs/index.html`;
const logo = `${import.meta.env.BASE_URL}logo.svg`;

const showSettings = ref(false);
const showWireless = ref(false);

const wide = computed(() => windowWidth.value >= 960);
const showTools = ref(true);
/** On small screens only one side fits at a time. */
const side = ref('screen');
const screenVisible = computed(() => wide.value || side.value === 'screen');
const toolsVisible = computed(() => (wide.value ? showTools.value : side.value === 'tools'));

const MIN_SCREEN = 300;
const MIN_TOOLS = 400;
const screenWidth = ref(460);
const layout = ref(null);
const clampWidth = (value) =>
  Math.max(MIN_SCREEN, Math.min(value, (layout.value?.clientWidth ?? 1200) - MIN_TOOLS));
const screenStyle = computed(() =>
  wide.value && toolsVisible.value ? { flex: `0 0 ${screenWidth.value}px` } : { flex: '1 1 0' }
);

function resize(event) {
  if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
  screenWidth.value = clampWidth(event.clientX - layout.value.getBoundingClientRect().left);
}
const nudge = (step) => {
  screenWidth.value = clampWidth(screenWidth.value + step);
};

function warnBeforeUnload(event) {
  if (mirror.recording) event.preventDefault();
}

onMounted(() => {
  device.init();
  window.addEventListener('beforeunload', warnBeforeUnload);
});
onUnmounted(() => window.removeEventListener('beforeunload', warnBeforeUnload));
</script>

<template>
  <v-app-bar flat height="56" color="surface" class="bar">
    <div class="bar-inner">
      <img :src="logo" width="30" height="30" alt="" />
      <span class="brand">TarsierScrcpy</span>
      <DeviceMenu @add-wireless="showWireless = true" />
      <v-spacer />
      <ShareButton v-if="mirror.running" />
      <v-btn
        :icon="mdiCast"
        variant="text"
        size="small"
        title="Watch a shared screen"
        aria-label="Watch a shared screen"
        @click="$emit('open-remote')"
      />
      <v-btn
        v-if="device.connected && wide"
        :icon="mdiDockRight"
        variant="text"
        size="small"
        :title="showTools ? 'Hide tools' : 'Show tools'"
        :aria-label="showTools ? 'Hide tools' : 'Show tools'"
        :aria-pressed="showTools"
        @click="showTools = !showTools"
      />
      <v-btn
        :icon="mdiCogOutline"
        variant="text"
        size="small"
        title="Settings"
        aria-label="Settings"
        @click="showSettings = true"
      />
      <v-btn
        :icon="mdiHelpCircleOutline"
        :href="docsUrl"
        target="_blank"
        variant="text"
        size="small"
        class="help"
        title="Help"
        aria-label="Help (opens in a new tab)"
      />
    </div>
  </v-app-bar>

  <v-main class="main">
    <div v-if="device.connected" ref="layout" class="layout" :class="{ stacked: !wide }">
      <section v-show="screenVisible" class="pane" :style="screenStyle" aria-label="Device screen">
        <DeviceScreen />
      </section>
      <div
        v-if="wide && showTools"
        class="divider"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize the screen"
        tabindex="0"
        @pointerdown.prevent="$event.currentTarget.setPointerCapture($event.pointerId)"
        @pointermove="resize"
        @keydown.left.prevent="nudge(-24)"
        @keydown.right.prevent="nudge(24)"
      />
      <section v-show="toolsVisible" class="pane tools" aria-label="Device tools">
        <DeviceTools :key="device.current.serial" />
      </section>
      <v-tabs v-if="!wide" v-model="side" grow color="primary" density="comfortable" class="sides">
        <v-tab value="screen" class="text-none">Screen</v-tab>
        <v-tab value="tools" class="text-none">Tools</v-tab>
      </v-tabs>
    </div>
    <WelcomePanel v-else @add-wireless="showWireless = true" />
  </v-main>

  <SettingsDialog v-model="showSettings" />
  <WirelessDialog v-model="showWireless" />
</template>

<style scoped>
.bar {
  border-bottom: 1px solid var(--line) !important;
}

.bar-inner {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 0 16px;
}

/* A link button gets smaller text, and so a smaller icon, than the real buttons beside it. */
.help {
  font-size: 1rem;
}

.brand {
  margin-right: 12px;
  font-size: 1.0625rem;
  font-weight: 650;
  letter-spacing: -0.01em;
}

.main {
  height: 100dvh;
}

.layout {
  display: flex;
  height: 100%;
}

.layout.stacked {
  flex-direction: column;
}

.sides {
  flex: none;
  border-top: 1px solid var(--line);
  background: rgb(var(--v-theme-surface));
}

.pane {
  min-width: 0;
  min-height: 0;
}

.tools {
  flex: 1 1 0;
  background: rgb(var(--v-theme-surface));
}

.divider {
  position: relative;
  flex: 0 0 9px;
  cursor: col-resize;
  touch-action: none;
}

.divider::after {
  position: absolute;
  inset: 0 0 0 auto;
  width: 1px;
  background: var(--line);
  content: '';
}

.divider:hover::after,
.divider:focus-visible::after {
  width: 3px;
  background: rgb(var(--v-theme-primary));
}

@media (max-width: 700px) {
  .brand {
    display: none;
  }

  .bar-inner {
    gap: 4px;
    padding: 0 10px;
  }
}
</style>
