<script setup>
import { useUiStore } from '@/stores/ui';
import { ref, watch } from 'vue';

const ui = useUiStore();
const text = ref('');

watch(
  () => ui.prompt,
  (prompt) => {
    if (prompt) text.value = prompt.input?.value ?? '';
  }
);

function submit() {
  if (!ui.prompt.input) return ui.answer(true);
  const value = text.value.trim();
  if (value) ui.answer(value);
}
</script>

<template>
  <v-dialog
    :model-value="Boolean(ui.prompt)"
    max-width="420"
    @update:model-value="(open) => !open && ui.answer(false)"
  >
    <v-card v-if="ui.prompt">
      <form @submit.prevent="submit">
        <h2 class="dialog-title">{{ ui.prompt.title }}</h2>
        <div class="dialog-body">
          <p v-if="ui.prompt.text" class="muted prompt-text">{{ ui.prompt.text }}</p>
          <v-text-field v-if="ui.prompt.input" v-model="text" :label="ui.prompt.input.label" autofocus />
        </div>
        <div class="dialog-actions">
          <v-btn variant="text" @click="ui.answer(false)">Cancel</v-btn>
          <v-btn type="submit" :color="ui.prompt.color">{{ ui.prompt.action }}</v-btn>
        </div>
      </form>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.prompt-text {
  margin: 0;
  overflow-wrap: anywhere;
}
</style>
