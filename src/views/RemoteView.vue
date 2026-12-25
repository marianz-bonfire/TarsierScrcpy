<script setup>
import { useViewer } from '@/composables/use-viewer';
import { parseShareInput } from '@/services/peer';
import { keyCommand, touchCommand } from '@/services/remote-commands';
import { clientToNormalized } from '@/utils/coords';
import { mdiArrowLeft, mdiCircleOutline, mdiSquareOutline } from '@mdi/js';
import { computed, onMounted, ref, watch } from 'vue';

const props = defineProps({ initialId: { type: String, default: '' } });
defineEmits(['close']);

const { status, error, stream, canControl, connect, disconnect, send } = useViewer();

const input = ref(props.initialId);
const video = ref(null);
const hasPicture = ref(false);
const shareId = computed(() => parseShareInput(input.value));

const submit = () => shareId.value && connect(shareId.value);
onMounted(submit);

watch(
  [stream, video],
  ([media, element]) => {
    if (!element) return;
    hasPicture.value = false;
    element.srcObject = media;
  },
  { flush: 'post' }
);

const pointers = new Map();

function onPointer(event) {
  if (!canControl.value) return;
  const { type, pointerId, clientX, clientY } = event;
  const action = { pointerdown: 'down', pointermove: 'move' }[type] ?? 'up';
  if (action === 'down') {
    if (event.button !== 0) return;
    video.value.setPointerCapture(pointerId);
  } else if (!pointers.has(pointerId)) {
    return;
  }
  event.preventDefault();

  const { videoWidth, videoHeight } = video.value;
  const rect = video.value.getBoundingClientRect();
  const { x, y } = clientToNormalized(clientX, clientY, rect, videoWidth, videoHeight);
  if (action === 'up') pointers.delete(pointerId);
  else pointers.set(pointerId, true);
  send(touchCommand(action, x, y, pointerId));
}

const keys = [
  { key: 'back', label: 'Back', icon: mdiArrowLeft },
  { key: 'home', label: 'Home', icon: mdiCircleOutline },
  { key: 'recents', label: 'Recent apps', icon: mdiSquareOutline },
];
</script>

<template>
  <v-app-bar flat height="56" color="surface" class="bar">
    <v-btn
      :icon="mdiArrowLeft"
      variant="text"
      size="small"
      class="ml-2"
      aria-label="Back to my devices"
      title="Back to my devices"
      @click="$emit('close')"
    />
    <strong class="ml-2">Shared screen</strong>
    <v-spacer />
    <template v-if="status === 'connected'">
      <span class="muted mr-3">{{ canControl ? 'You can control this phone' : 'View only' }}</span>
      <v-btn variant="tonal" size="small" class="mr-4" @click="disconnect">Leave</v-btn>
    </template>
  </v-app-bar>

  <v-main class="main">
    <div v-if="status === 'connected'" class="viewer">
      <video
        ref="video"
        autoplay
        muted
        playsinline
        :class="{ controllable: canControl }"
        aria-label="Shared device screen"
        @loadeddata="hasPicture = true"
        @pointerdown="onPointer"
        @pointermove="onPointer"
        @pointerup="onPointer"
        @pointercancel="onPointer"
        @lostpointercapture="onPointer"
        @contextmenu.prevent
      />
      <div v-if="!hasPicture" class="waiting" role="status">
        <v-progress-circular indeterminate size="36" width="3" />
        Waiting for the picture
      </div>
      <div v-if="canControl" class="keys">
        <v-btn
          v-for="item in keys"
          :key="item.key"
          :icon="item.icon"
          :aria-label="item.label"
          :title="item.label"
          variant="text"
          color="white"
          @click="send(keyCommand(item.key))"
        />
      </div>
    </div>

    <form v-else class="join" @submit.prevent="submit">
      <h1>Watch a shared screen</h1>
      <p class="muted">Paste the link or code you were given.</p>
      <v-text-field
        v-model="input"
        label="Share link or code"
        density="comfortable"
        autofocus
        :disabled="status === 'connecting'"
      />
      <v-alert v-if="error" type="error">{{ error }}</v-alert>
      <v-btn v-if="status === 'connecting'" variant="tonal" size="large" @click="disconnect">
        <v-progress-circular indeterminate size="18" width="2" class="mr-3" />
        Connecting. Cancel
      </v-btn>
      <v-btn v-else type="submit" color="primary" size="large" :disabled="!shareId">Watch</v-btn>
    </form>
  </v-main>
</template>

<style scoped>
.bar {
  border-bottom: 1px solid var(--line) !important;
}

.main {
  height: 100dvh;
}

.waiting {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  color: #e8f0f0;
  pointer-events: none;
}

.viewer {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
  background: #05090a;
}

video {
  flex: 1;
  width: 100%;
  min-height: 0;
  object-fit: contain;
}

video.controllable {
  touch-action: none;
}

.keys {
  display: flex;
  justify-content: center;
  gap: 24px;
  padding: 4px;
}

.join {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 16px;
  width: min(440px, 100%);
  height: 100%;
  margin: 0 auto;
  padding: 24px;
}

h1 {
  margin: 0;
  font-size: 1.75rem;
  font-weight: 650;
  letter-spacing: -0.02em;
}

.join p {
  margin: -8px 0 4px;
}
</style>
