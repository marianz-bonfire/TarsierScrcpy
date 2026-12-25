<script setup>
import { useShareStore } from '@/stores/share';
import { useUiStore } from '@/stores/ui';
import { mdiContentCopy, mdiShareVariantOutline } from '@mdi/js';
import { computed, ref } from 'vue';

const share = useShareStore();
const ui = useUiStore();
const open = ref(false);

const label = computed(() => (share.sharing ? `Sharing (${share.viewerCount})` : 'Share'));
const viewers = computed(() => {
  if (!share.viewerCount) return 'Nobody is watching yet.';
  return share.viewerCount === 1 ? '1 person is watching.' : `${share.viewerCount} people are watching.`;
});

async function onClick() {
  if (!share.sharing) await share.start();
  open.value = share.sharing;
}

async function copy() {
  try {
    await navigator.clipboard.writeText(share.link);
    ui.notify('Link copied');
  } catch (error) {
    ui.notifyError('Could not copy the link', error);
  }
}

function stop() {
  open.value = false;
  share.stop();
}
</script>

<template>
  <v-btn
    :prepend-icon="mdiShareVariantOutline"
    :color="share.sharing ? 'error' : undefined"
    :variant="share.sharing ? 'tonal' : 'text'"
    :loading="share.status === 'starting'"
    size="small"
    class="share"
    :aria-label="label"
    :title="label"
    @click="onClick"
  >
    <span class="share-label">{{ label }}</span>
  </v-btn>

  <v-dialog v-model="open" max-width="480">
    <v-card>
      <h2 class="dialog-title">This screen is being shared</h2>
      <div class="dialog-body">
        <p class="muted mt-0">Anyone with this link can watch until you stop sharing.</p>
        <v-text-field
          :model-value="share.link"
          readonly
          aria-label="Share link"
          :append-inner-icon="mdiContentCopy"
          @focus="$event.target.select()"
          @click:append-inner="copy"
        />
        <v-switch v-model="share.allowControl" label="Let viewers control the phone" class="mt-3" />
        <p class="muted" role="status">{{ viewers }}</p>
      </div>
      <div class="dialog-actions">
        <v-btn variant="text" color="error" @click="stop">Stop sharing</v-btn>
        <v-spacer />
        <v-btn color="primary" :prepend-icon="mdiContentCopy" @click="copy">Copy link</v-btn>
      </div>
    </v-card>
  </v-dialog>
</template>

<style scoped>
@media (max-width: 700px) {
  .share {
    min-width: 0;
    padding: 0 10px;
  }

  .share-label {
    display: none;
  }

  .share :deep(.v-btn__prepend) {
    margin: 0;
  }
}
</style>
