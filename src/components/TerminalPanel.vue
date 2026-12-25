<script setup>
import { useDeviceStore } from '@/stores/device';
import { mdiBroom, mdiRestart } from '@mdi/js';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue';

const props = defineProps({ active: Boolean });

const device = useDeviceStore();
const container = ref(null);

const terminal = new Terminal({
  cursorBlink: true,
  fontFamily: "'Cascadia Mono', 'SF Mono', Menlo, Consolas, monospace",
  fontSize: 14,
  scrollback: 5000,
  theme: {
    background: '#0b1214',
    foreground: '#dfe9e9',
    cursor: '#2dd4bf',
    selectionBackground: '#2dd4bf55',
  },
});
const fit = new FitAddon();
terminal.loadAddon(fit);

const encoder = new TextEncoder();
let shell = null;
let writer = null;
let observer = null;

async function start() {
  await stop();
  terminal.reset();
  const { shellProtocol, noneProtocol } = device.adb.subprocess;
  try {
    const current = await (shellProtocol?.isSupported === false ? noneProtocol : (shellProtocol ?? noneProtocol)).pty();
    shell = current;
    writer = current.input.getWriter();
    resize();
    current.output
      .pipeTo(
        new WritableStream({
          write: (chunk) => new Promise((resolve) => terminal.write(chunk, resolve)),
        })
      )
      .catch(() => {})
      .finally(() => {
        if (shell !== current) return;
        shell = null;
        writer = null;
        terminal.write('\r\n\x1b[2mThe shell has ended. Press Restart to open a new one.\x1b[0m\r\n');
      });
  } catch (error) {
    terminal.write(`\x1b[31mCould not open a shell: ${error.message}\x1b[0m\r\n`);
  }
}

async function stop() {
  const previous = shell;
  shell = null;
  writer = null;
  try {
    await previous?.kill();
  } catch {
    // The device may already be gone.
  }
}

function resize() {
  if (!props.active || !container.value?.clientWidth) return;
  fit.fit();
  shell?.resize?.(terminal.rows, terminal.cols).catch(() => {});
}

terminal.onData((data) => writer?.write(encoder.encode(data)).catch(() => {}));

onMounted(() => {
  terminal.open(container.value);
  observer = new ResizeObserver(resize);
  observer.observe(container.value);
  start();
});
onUnmounted(() => {
  observer.disconnect();
  stop();
  terminal.dispose();
});

watch(
  () => props.active,
  async (active) => {
    await nextTick();
    if (active) terminal.focus();
  },
  { immediate: true }
);
</script>

<template>
  <div class="panel">
    <div class="panel-toolbar">
      <span class="muted">ADB shell</span>
      <v-spacer />
      <v-btn variant="text" size="small" :prepend-icon="mdiBroom" @click="terminal.clear()">Clear</v-btn>
      <v-btn variant="text" size="small" :prepend-icon="mdiRestart" @click="start">Restart</v-btn>
    </div>
    <div class="terminal">
      <div ref="container" class="fill" />
    </div>
  </div>
</template>

<style scoped>
.terminal {
  flex: 1;
  min-height: 0;
  padding: 12px 4px 12px 16px;
  background: #0b1214;
}

.fill {
  width: 100%;
  height: 100%;
}
</style>
