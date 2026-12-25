import { AdbScrcpyClient, AdbScrcpyOptions3_3_3 } from '@yume-chan/adb-scrcpy';
import { Int16PcmPlayer } from '@yume-chan/pcm-player';
import {
  AndroidKeyEventAction,
  AndroidMotionEventAction,
  AndroidMotionEventButton,
  AndroidScreenPowerMode,
  DefaultServerPath,
  ScrcpyInstanceId,
  ScrcpyPointerId,
  ScrcpyVideoCodecId,
} from '@yume-chan/scrcpy';
import {
  BitmapVideoFrameRenderer,
  WebCodecsVideoDecoder,
  WebGLVideoFrameRenderer,
} from '@yume-chan/scrcpy-decoder-webcodecs';
import { InspectStream, ReadableStream, WritableStream } from '@yume-chan/stream-extra';
import serverUrl from '@/assets/scrcpy-server-v3.3.3?url&no-inline';
import { KeyboardInjector } from './keyboard';
import { Recorder } from './recorder';

const TOUCH_ACTIONS = {
  down: AndroidMotionEventAction.Down,
  move: AndroidMotionEventAction.Move,
  up: AndroidMotionEventAction.Up,
};

let serverBinary;

function loadServer() {
  serverBinary ??= fetch(serverUrl)
    .then((response) => {
      if (!response.ok) throw new Error('The scrcpy server could not be downloaded');
      return response.arrayBuffer();
    })
    .catch((error) => {
      serverBinary = undefined;
      throw error;
    });
  return serverBinary;
}

export const isVideoSupported = () => WebCodecsVideoDecoder.isSupported;

export async function isHevcSupported() {
  try {
    const { supported } = await VideoDecoder.isConfigSupported({ codec: 'hev1.1.60.L153.B0' });
    return supported;
  } catch {
    return false;
  }
}

/** One mirroring session: video, audio, input and recording. */
export class ScrcpySession {
  canvas = document.createElement('canvas');
  width = 0;
  height = 0;
  hasAudio = false;
  stats = { bytes: 0 };

  #adb;
  #settings;
  #events;
  #client;
  #controller;
  #decoder;
  #player;
  #recorder;
  #keyboard;
  #stopped = false;
  #muted = false;
  #log = [];

  /** @param events `onResize`, `onClipboard`, `onRecording` and `onEnd` callbacks */
  constructor(adb, settings, events) {
    this.#adb = adb;
    this.#settings = settings;
    this.#events = events;
  }

  get keyboard() {
    return this.#keyboard;
  }

  get framesRendered() {
    return this.#decoder?.framesRendered ?? 0;
  }

  get recording() {
    return this.#recorder?.recording ?? false;
  }

  async start() {
    try {
      await this.#start();
    } catch (error) {
      await this.stop();
      const detail = error?.output?.join('\n') || this.#log.slice(-3).join('\n');
      throw new Error(detail || error.message, { cause: error });
    }
  }

  async #start() {
    const server = await loadServer();
    await AdbScrcpyClient.pushServer(
      this.#adb,
      new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(server));
          controller.close();
        },
      })
    );
    if (this.#stopped) return;

    const s = this.#settings;
    this.#client = await AdbScrcpyClient.start(
      this.#adb,
      DefaultServerPath,
      new AdbScrcpyOptions3_3_3({
        scid: ScrcpyInstanceId.random(),
        videoCodec: s.videoCodec,
        videoBitRate: s.videoBitRate * 1_000_000,
        maxSize: s.maxSize,
        maxFps: s.maxFps,
        audio: s.audio,
        audioCodec: 'raw',
        stayAwake: s.stayAwake,
        showTouches: s.showTouches,
        clipboardAutosync: s.clipboardSync,
        logLevel: 'info',
      })
    );
    const client = this.#client;
    this.#controller = client.controller;
    this.#keyboard = new KeyboardInjector(this.#controller);

    client.output
      .pipeTo(new WritableStream({ write: (line) => void this.#log.push(line) }))
      .catch(() => {});
    client.exited.then(
      () => this.#handleEnd(),
      () => this.#handleEnd()
    );

    const video = await client.videoStream;
    this.#startVideo(video);
    // Audio is optional: older or locked phones refuse it, and mirroring goes on.
    client.audioStream?.then((audio) => this.#startAudio(audio)).catch(() => {});
    this.#startClipboard(client.clipboard);

    if (this.#stopped) await client.close();
  }

  #startVideo(video) {
    const codec = video.metadata.codec ?? ScrcpyVideoCodecId.H264;
    const renderer = WebGLVideoFrameRenderer.isSupported
      ? new WebGLVideoFrameRenderer(this.canvas, true)
      : new BitmapVideoFrameRenderer(this.canvas);
    this.#decoder = new WebCodecsVideoDecoder({ codec, renderer });
    this.#recorder = new Recorder({ codec, onFile: this.#events.onRecording });

    const resize = ({ width, height }) => {
      if (!width || !height) return;
      this.width = width;
      this.height = height;
      this.#events.onResize?.(width, height);
    };
    video.sizeChanged(resize);
    resize(video);

    video.stream
      .pipeThrough(
        new InspectStream((packet) => {
          this.stats.bytes += packet.data.byteLength;
          this.#recorder.addVideo(packet, { width: video.width, height: video.height });
        })
      )
      .pipeTo(this.#decoder.writable)
      .catch((error) => this.#handleEnd(error));
  }

  async #startAudio(audio) {
    if (audio.type !== 'success' || this.#stopped) return;
    this.hasAudio = true;
    this.#recorder.enableAudio();
    this.#player = new Int16PcmPlayer(48000, 2);
    this.#player.start().catch(() => {});
    this.#events.onAudio?.();

    await audio.stream.pipeTo(
      new WritableStream({
        write: (packet) => {
          if (packet.type !== 'data') return;
          this.#recorder.addAudio(packet);
          if (this.#muted || this.#stopped) return;
          // Copied, because the player takes ownership of the buffer.
          this.#player.feed(new Int16Array(packet.data.slice().buffer));
        },
      })
    );
  }

  #startClipboard(clipboard) {
    clipboard
      ?.pipeTo(new WritableStream({ write: (text) => this.#events.onClipboard?.(text) }))
      .catch(() => {});
  }

  #handleEnd(error) {
    if (this.#stopped) return;
    this.stop();
    this.#events.onEnd?.(error);
  }

  async stop() {
    if (this.#stopped) return;
    this.#stopped = true;
    if (this.recording) this.#recorder.stop();
    this.#player?.stop().catch(() => {});
    this.#decoder?.dispose();
    await this.#client?.close().catch(() => {});
  }

  /* ---------- Input ---------- */

  /** @param x,y normalized (0-1) position on the screen */
  touch(action, { x, y, pointerId = ScrcpyPointerId.Finger, pressure = 1 }) {
    const released = action === 'up';
    return this.#controller?.injectTouch({
      action: TOUCH_ACTIONS[action],
      pointerId: BigInt(pointerId),
      // The server ignores events whose video size is out of date.
      videoWidth: this.width,
      videoHeight: this.height,
      pointerX: x * this.width,
      pointerY: y * this.height,
      pressure: released ? 0 : pressure,
      actionButton: AndroidMotionEventButton.Primary,
      buttons: released ? 0 : AndroidMotionEventButton.Primary,
    });
  }

  scroll({ x, y, deltaX, deltaY }) {
    return this.#controller?.injectScroll({
      videoWidth: this.width,
      videoHeight: this.height,
      pointerX: x * this.width,
      pointerY: y * this.height,
      scrollX: -deltaX / 100,
      scrollY: -deltaY / 100,
      buttons: 0,
    });
  }

  press(code) {
    return this.#keyboard?.press(code);
  }

  /** Goes back, or wakes the screen when it is off. */
  async back() {
    await this.#controller?.backOrScreenOn(AndroidKeyEventAction.Down);
    await this.#controller?.backOrScreenOn(AndroidKeyEventAction.Up);
  }

  paste(content) {
    return this.#controller?.setClipboard({ sequence: 0n, paste: true, content });
  }

  setDisplayPower(on) {
    return this.#controller?.setScreenPowerMode(
      on ? AndroidScreenPowerMode.Normal : AndroidScreenPowerMode.Off
    );
  }

  rotate() {
    return this.#controller?.rotateDevice();
  }

  expandNotifications() {
    return this.#controller?.expandNotificationPanel();
  }

  collapseNotifications() {
    return this.#controller?.collapseNotificationPanel();
  }

  /* ---------- Capture ---------- */

  setMuted(muted) {
    this.#muted = muted;
  }

  screenshot() {
    return this.#decoder?.snapshot();
  }

  async startRecording() {
    this.#recorder.start();
    // Without a key frame the recording could not begin.
    await this.refresh();
  }

  /** Ask for a fresh key frame, which also redraws a still screen. */
  refresh() {
    return this.#controller?.resetVideo();
  }

  stopRecording() {
    return this.#recorder?.stop() ?? false;
  }
}
