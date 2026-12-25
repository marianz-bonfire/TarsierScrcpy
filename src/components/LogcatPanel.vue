<script setup>
import { useDeviceStore } from '@/stores/device';
import { useUiStore } from '@/stores/ui';
import { downloadBlob } from '@/utils/files';
import { formatLogTime, timestampedName } from '@/utils/format';
import {
  mdiArrowCollapseDown,
  mdiDeleteOutline,
  mdiDownload,
  mdiMagnify,
  mdiPause,
  mdiPlay,
} from '@mdi/js';
import {
  AndroidLogPriority,
  AndroidLogPriorityToCharacter,
  deserializeAndroidLogEntry,
  Logcat,
} from '@yume-chan/android-bin';
import { BufferedTransformStream } from '@yume-chan/stream-extra';
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';

const props = defineProps({ active: Boolean });

const MAX_LINES = 10_000;
const FLUSH_INTERVAL = 200;
const ROW_HEIGHT = 24;

const device = useDeviceStore();
const ui = useUiStore();

const lines = shallowRef([]);
const running = ref(false);
const level = ref(AndroidLogPriority.Verbose);
const search = ref('');
const follow = ref(true);
const list = ref(null);

const levels = ['Verbose', 'Debug', 'Info', 'Warn', 'Error', 'Fatal'].map((title) => ({
  title,
  value: AndroidLogPriority[title],
}));

const visible = computed(() => {
  const query = search.value.trim().toLowerCase();
  return lines.value.filter(
    (line) => line.priority >= level.value && (!query || line.text.includes(query))
  );
});

let reader = null;
let pending = [];
let nextId = 0;

function toLine(entry) {
  return {
    id: nextId++,
    time: formatLogTime(new Date(entry.seconds * 1000 + entry.nanoseconds / 1e6)),
    pid: entry.pid,
    priority: entry.priority,
    letter: AndroidLogPriorityToCharacter[entry.priority] ?? '?',
    tag: entry.tag,
    message: entry.message.trimEnd(),
    text: `${entry.tag} ${entry.message} ${entry.pid}`.toLowerCase(),
  };
}

/** Lines arrive far faster than they can be drawn, so they are batched. */
function flush() {
  if (!pending.length) return;
  lines.value = lines.value.concat(pending).slice(-MAX_LINES);
  pending = [];
}
const timer = setInterval(flush, FLUSH_INTERVAL);

/**
 * Show the last lines, then keep following. `Logcat.binary()` cannot do this:
 * its `tail` option maps to `-t`, which prints the lines and exits.
 */
async function openLog(tail) {
  const process = await device.adb.subprocess.noneProtocol.spawn([
    'logcat',
    '-B',
    '-T',
    String(tail),
  ]);
  return process.output
    .pipeThrough(new BufferedTransformStream(deserializeAndroidLogEntry))
    .getReader();
}

let runId = 0;

async function start() {
  if (running.value) return;
  running.value = true;
  const id = ++runId;
  try {
    const active = await openLog(lines.value.length ? 1 : 500);
    if (id !== runId) {
      active.cancel().catch(() => {});
      return;
    }
    reader = active;
    for (;;) {
      const { done, value } = await active.read();
      if (done) break;
      pending.push(toLine(value));
      if (pending.length > MAX_LINES) pending = pending.slice(-MAX_LINES);
    }
  } catch (error) {
    if (id === runId && device.connected) ui.notifyError('Logcat stopped', error);
  } finally {
    if (id === runId) {
      reader = null;
      running.value = false;
    }
  }
}

function stop() {
  runId += 1;
  const active = reader;
  reader = null;
  running.value = false;
  active?.cancel().catch(() => {});
}

async function clear() {
  try {
    await new Logcat(device.adb).clear();
  } catch (error) {
    ui.notifyError('Could not clear the log on the phone', error);
  }
  pending = [];
  lines.value = [];
}

function exportLines() {
  const text = visible.value
    .map(({ time, pid, letter, tag, message }) => `${time} ${pid} ${letter} ${tag}: ${message}`)
    .join('\n');
  downloadBlob(
    new Blob([text], { type: 'text/plain' }),
    timestampedName('logcat', device.current?.name, 'txt')
  );
}

async function scrollToEnd() {
  await nextTick();
  const element = list.value?.$el;
  if (element) element.scrollTop = element.scrollHeight;
}

watch([visible, follow, () => props.active], () => {
  if (follow.value && props.active) scrollToEnd();
});

/** Scrolling up pauses following; returning to the end resumes it. */
function onWheel(event) {
  if (event.deltaY < 0) follow.value = false;
}
function onScroll({ target }) {
  if (target.scrollHeight - target.scrollTop - target.clientHeight < 2) follow.value = true;
}

onMounted(start);
onUnmounted(() => {
  clearInterval(timer);
  stop();
});
</script>

<template>
  <div class="panel">
    <div class="panel-toolbar">
      <v-text-field
        v-model="search"
        :prepend-inner-icon="mdiMagnify"
        placeholder="Search tag, message or PID"
        aria-label="Search logs"
        clearable
        class="search"
        @click:clear="search = ''"
      />
      <v-select v-model="level" :items="levels" aria-label="Lowest level" class="level" />
      <v-btn
        :icon="running ? mdiPause : mdiPlay"
        variant="text"
        size="small"
        :aria-label="running ? 'Pause' : 'Resume'"
        :title="running ? 'Pause' : 'Resume'"
        @click="running ? stop() : start()"
      />
      <v-btn
        :icon="mdiArrowCollapseDown"
        :color="follow ? 'primary' : undefined"
        :aria-pressed="follow"
        variant="text"
        size="small"
        aria-label="Follow new lines"
        title="Follow new lines"
        @click="follow = !follow"
      />
      <v-btn
        :icon="mdiDownload"
        :disabled="!visible.length"
        variant="text"
        size="small"
        aria-label="Save log"
        title="Save log"
        @click="exportLines"
      />
      <v-btn
        :icon="mdiDeleteOutline"
        variant="text"
        size="small"
        aria-label="Clear log"
        title="Clear log"
        @click="clear"
      />
    </div>
    <div v-if="!visible.length" class="empty">
      {{ lines.length ? 'No lines match.' : running ? 'Waiting for log lines.' : 'Logcat is paused.' }}
    </div>
    <v-virtual-scroll
      v-else
      ref="list"
      :items="visible"
      :item-height="ROW_HEIGHT"
      item-key="id"
      class="panel-body mono"
      @wheel.passive="onWheel"
      @scroll.passive="onScroll"
    >
      <template #default="{ item }">
        <div class="line" :class="`level-${item.letter}`" :title="item.message">
          <span class="muted">{{ item.time }}</span>
          <span class="letter">{{ item.letter }}</span>
          <span class="tag truncate">{{ item.tag }}</span>
          <span class="message truncate">{{ item.message }}</span>
        </div>
      </template>
    </v-virtual-scroll>
  </div>
</template>

<style scoped>
.search {
  flex: 1 1 200px;
}

.level {
  flex: 0 0 130px;
}

.line {
  display: flex;
  gap: 12px;
  height: 24px;
  padding: 0 20px;
  font-size: 0.75rem;
  line-height: 24px;
  white-space: pre;
  user-select: text;
}

.letter {
  flex: 0 0 1ch;
  font-weight: 700;
}

.tag {
  flex: 0 0 150px;
  color: rgb(var(--v-theme-secondary));
}

.message {
  flex: 1;
}

.level-W .letter,
.level-W .message {
  color: rgb(var(--v-theme-warning));
}

.level-E .letter,
.level-E .message,
.level-F .letter,
.level-F .message {
  color: rgb(var(--v-theme-error));
}

.level-D .letter {
  color: rgb(var(--v-theme-info));
}

.level-I .letter {
  color: rgb(var(--v-theme-success));
}
</style>
