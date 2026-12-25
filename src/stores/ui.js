import { defineStore } from 'pinia';
import { ref, shallowRef } from 'vue';

/** App-wide notifications and confirmation prompts. */
export const useUiStore = defineStore('ui', () => {
  const messages = ref([]);
  const prompt = shallowRef(null);

  const notify = (text, color = 'success') => {
    messages.value.push({ text, color, timeout: color === 'error' ? 7000 : 3000 });
  };
  const notifyError = (title, error) => {
    const detail = error?.message ?? error;
    notify(detail ? `${title}: ${detail}` : title, 'error');
  };

  /**
   * Ask the user to confirm. Resolves to `false` when dismissed.
   * With `input`, resolves to the entered text instead of `true`.
   */
  const confirm = (options) =>
    new Promise((resolve) => {
      prompt.value?.resolve(false);
      prompt.value = { action: 'OK', color: 'primary', ...options, resolve };
    });

  const answer = (value) => {
    prompt.value?.resolve(value);
    prompt.value = null;
  };

  return { messages, prompt, notify, notifyError, confirm, answer };
});
