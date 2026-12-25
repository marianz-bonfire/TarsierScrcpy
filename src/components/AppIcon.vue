<script setup>
import { computed } from 'vue';

const props = defineProps({
  /** Data URL. A coloured letter stands in while it is missing. */
  src: { type: String, default: '' },
  label: { type: String, required: true },
  size: { type: Number, default: 40 },
});

const hue = computed(() => {
  let hash = 0;
  for (const char of props.label) hash = (hash * 31 + char.codePointAt(0)) % 360;
  return hash;
});
</script>

<template>
  <img v-if="src" :src="src" :width="size" :height="size" alt="" class="icon" draggable="false" />
  <span
    v-else
    class="icon letter"
    aria-hidden="true"
    :style="{ width: `${size}px`, height: `${size}px`, fontSize: `${size * 0.45}px`, '--hue': hue }"
  >
    {{ [...label][0]?.toUpperCase() }}
  </span>
</template>

<style scoped>
.icon {
  display: block;
  flex: none;
  border-radius: 22%;
}

.letter {
  display: grid;
  place-items: center;
  background: hsl(var(--hue) 38% 36%);
  color: #fff;
  font-weight: 600;
}
</style>
