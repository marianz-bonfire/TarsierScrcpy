import { loadServer, ScrcpySession } from '@/services/scrcpy-session';
import { downloadBlob } from '@/utils/files';
import { timestampedName } from '@/utils/format';
import { defineStore } from 'pinia';
import { computed, markRaw, ref, shallowRef, watch } from 'vue';
import { useDeviceStore } from './device';
import { useSettingsStore } from './settings';
import { useUiStore } from './ui';

/** The screen mirroring session of the connected device. */
export const useMirrorStore = defineStore('mirror', () => {
  const deviceStore = useDeviceStore();
  const settings = useSettingsStore();
  const ui = useUiStore();

  const session = shallowRef(null);
  const status = ref('idle');
  const error = ref('');
  const step = ref('');
  const size = ref({ width: 0, height: 0 });
  const stats = ref({ fps: 0, bitRate: 0 });
  const hasAudio = ref(false);
  const muted = ref(false);
  const displayOn = ref(true);
  const recording = ref(false);
  const recordingSeconds = ref(0);

  const running = computed(() => status.value === 'running');
  const deviceName = computed(() => deviceStore.current?.name ?? 'device');

  let timer;
  let runId = 0;

  // Fetched ahead of time. A failure is reported when mirroring starts.
  loadServer().catch(() => {});

  // Mirroring follows the connection.
  watch(
    () => deviceStore.adb,
    (adb) => (adb ? start() : stop())
  );

  async function start() {
    const previous = session.value;
    const id = ++runId;
    reset();
    const adb = deviceStore.adb;
    if (!adb) return previous?.stop();
    // Set before waiting, so a restart never looks like the end of mirroring.
    status.value = 'starting';
    await previous?.stop();
    if (id !== runId) return;

    const isCurrent = () => id === runId;
    const name = deviceName.value;

    const next = markRaw(
      new ScrcpySession(
        adb,
        { ...settings.$state },
        {
          onStep: (text) => {
            if (isCurrent()) step.value = text;
          },
          onResize: (width, height) => {
            if (isCurrent()) size.value = { width, height };
          },
          onAudio: () => {
            if (isCurrent()) hasAudio.value = true;
          },
          onClipboard: (text) => {
            // Browsers only allow this while the page has focus.
            navigator.clipboard?.writeText(text).catch(() => {});
          },
          onRecording: (blob) => {
            downloadBlob(blob, timestampedName('recording', name, 'mkv'));
            ui.notify('Recording saved');
          },
          onEnd: () => {
            if (!isCurrent()) return;
            reset();
            if (!deviceStore.connected) return;
            status.value = 'error';
            error.value = 'Mirroring stopped on the device.';
          },
        }
      )
    );
    session.value = next;

    try {
      await next.start();
      if (!isCurrent()) return;
      status.value = 'running';
      next.setMuted(muted.value);
      startTimer(next);
    } catch (reason) {
      if (!isCurrent()) return;
      reset();
      status.value = 'error';
      error.value = reason.message;
    }
  }

  async function stop() {
    runId += 1;
    const previous = session.value;
    reset();
    await previous?.stop();
  }

  function reset() {
    clearInterval(timer);
    session.value = null;
    status.value = 'idle';
    error.value = '';
    step.value = '';
    size.value = { width: 0, height: 0 };
    stats.value = { fps: 0, bitRate: 0 };
    hasAudio.value = false;
    displayOn.value = true;
    recording.value = false;
    recordingSeconds.value = 0;
  }

  function startTimer(active) {
    let lastFrames = active.framesRendered;
    let lastBytes = active.stats.bytes;
    clearInterval(timer);
    timer = setInterval(() => {
      const frames = active.framesRendered;
      const { bytes } = active.stats;
      stats.value = { fps: frames - lastFrames, bitRate: ((bytes - lastBytes) * 8) / 1e6 };
      lastFrames = frames;
      lastBytes = bytes;
      if (recording.value) recordingSeconds.value += 1;
    }, 1000);
  }

  /** Run a session action and report failures instead of throwing. */
  async function act(label, task) {
    if (!session.value) return;
    try {
      await task(session.value);
    } catch (reason) {
      ui.notifyError(label, reason);
    }
  }

  const screenshot = () =>
    act('Screenshot failed', async (active) => {
      const blob = await active.screenshot();
      if (!blob) throw new Error('no picture yet');
      downloadBlob(blob, timestampedName('screenshot', deviceName.value, 'png'));
      ui.notify('Screenshot saved');
    });

  const toggleRecording = () =>
    act('Recording failed', async (active) => {
      if (recording.value) {
        recording.value = false;
        recordingSeconds.value = 0;
        if (!active.stopRecording()) ui.notify('Nothing was recorded', 'warning');
      } else {
        await active.startRecording();
        recording.value = true;
      }
    });

  const toggleDisplay = () =>
    act('Could not switch the display', async (active) => {
      await active.setDisplayPower(!displayOn.value);
      displayOn.value = !displayOn.value;
    });

  const toggleMuted = () => {
    muted.value = !muted.value;
    session.value?.setMuted(muted.value);
  };

  return {
    session,
    status,
    running,
    error,
    step,
    size,
    stats,
    hasAudio,
    muted,
    displayOn,
    recording,
    recordingSeconds,
    start,
    stop,
    act,
    screenshot,
    toggleRecording,
    toggleDisplay,
    toggleMuted,
  };
});
