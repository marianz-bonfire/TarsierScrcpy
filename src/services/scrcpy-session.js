import { AdbNoneProtocolSpawner } from '@yume-chan/adb';
import { AdbScrcpyClient, AdbScrcpyExitedError, AdbScrcpyOptions3_3_3 } from '@yume-chan/adb-scrcpy';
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
import { withTimeout } from '@/utils/timeout';
import serverUrl from '@/assets/scrcpy-server-v3.3.3?url&no-inline';
import { KeyboardInjector } from './keyboard';
import { Recorder } from './recorder';

const TOUCH_ACTIONS = {
  down: AndroidMotionEventAction.Down,
  move: AndroidMotionEventAction.Move,
  up: AndroidMotionEventAction.Up,
};

const DOWNLOAD_LIMIT = 60_000;
const COPY_LIMIT = 30_000;
const START_LIMIT = 15_000;
const CLOSE_LIMIT = 3_000;
const CAPTURE_FRAME_RATE = 30;

/** Some phones never answer on the usual connection or while capturing sound, so try without. */
const ATTEMPTS = [
  { step: 'Starting mirroring', options: {} },
  { step: 'No answer yet, trying another connection', options: { tunnelForward: true } },
  { step: 'No answer yet, trying without sound', options: { tunnelForward: true, audio: false } },
];

let serverBinary;

/** Called early as well, so that connecting does not wait for the download. */
export function loadServer() {
  serverBinary ??= fetch(serverUrl, { signal: AbortSignal.timeout(DOWNLOAD_LIMIT) })
    .then((response) => {
      if (!response.ok) throw new Error('The scrcpy server could not be downloaded');
      return response.arrayBuffer();
    })
    .catch((error) => {
      serverBinary = undefined;
      throw new Error(
        'Part of the app could not be downloaded. Check your internet connection and try again.',
        { cause: error }
      );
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
  #process;
  #controller;
  #decoder;
  #player;
  #recorder;
  #keyboard;
  /** Receives a copy of every frame while the screen is shared. */
  #frameWriter;
  #stopped = false;
  #muted = false;
  #log = [];

  /** @param events `onStep`, `onResize`, `onAudio`, `onClipboard`, `onRecording` and `onEnd` callbacks */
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
      const problems = this.#log.filter((line) => /ERROR|WARN|Exception|denied/i.test(line));
      const detail = (problems.length ? problems : this.#log).slice(-4).join('\n');
      const reason = error instanceof AdbScrcpyExitedError ? 'Mirroring stopped on the phone.' : error.message;
      throw new Error([reason, detail].filter(Boolean).join('\n'), { cause: error });
    }
  }

  async #start() {
    this.#events.onStep?.('Downloading the mirroring server');
    const server = await loadServer();
    if (this.#stopped) return;

    const { client, video } = await this.#launch(server);
    if (this.#stopped) return void client?.close().catch(() => {});

    this.#controller = client.controller;
    this.#keyboard = new KeyboardInjector(this.#controller);
    client.exited.then(
      () => this.#handleEnd(),
      () => this.#handleEnd()
    );

    this.#startVideo(video);
    // Audio is optional: older or locked phones refuse it, and mirroring goes on.
    client.audioStream?.then((audio) => this.#startAudio(audio)).catch(() => {});
    this.#startClipboard(client.clipboard);
  }

  async #copyServer(server) {
    this.#events.onStep?.('Copying the mirroring server to the phone');
    await withTimeout(
      AdbScrcpyClient.pushServer(
        this.#adb,
        new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(server));
            controller.close();
          },
        })
      ),
      COPY_LIMIT,
      'Copying the mirroring server to the phone took too long. Reconnect the phone and try again.'
    );
  }

  async #launch(server) {
    let failure;
    for (const { step, options } of ATTEMPTS) {
      // Every time, because the server deletes its own file once it runs.
      await this.#copyServer(server);
      if (this.#stopped) return {};
      this.#events.onStep?.(step);
      this.#log = [];
      const attempt = this.#connect(options);
      try {
        return await withTimeout(attempt, START_LIMIT, 'The phone did not start mirroring in time.');
      } catch (error) {
        // A late answer from an abandoned attempt must not keep running on the phone.
        attempt.then(({ client }) => client.close()).catch(() => {});
        await this.#killProcess();
        failure = error;
      }
    }
    if (failure instanceof AdbScrcpyExitedError) throw failure;
    throw new Error('The phone did not start mirroring in time.', { cause: failure });
  }

  async #connect(overrides) {
    const s = this.#settings;
    const client = await AdbScrcpyClient.start(
      this.#adb,
      DefaultServerPath,
      new AdbScrcpyOptions3_3_3(
        {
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
          ...overrides,
        },
        { spawner: new AdbNoneProtocolSpawner((command) => this.#spawn(command)) }
      )
    );
    // Unread output would block the connection. It is already logged by `#spawn`.
    client.output.pipeTo(new WritableStream({ write() {} })).catch(() => {});
    client.audioStream?.catch(() => {});
    return { client, video: await client.videoStream };
  }

  /** Start the server and keep what it prints, even when it never connects. */
  async #spawn(command) {
    const process = await this.#adb.subprocess.noneProtocol.spawn(command);
    this.#process = process;
    const decoder = new TextDecoder();
    const output = process.output.pipeThrough(
      new InspectStream((chunk) => {
        const lines = decoder.decode(chunk, { stream: true }).split('\n');
        this.#log.push(...lines.map((line) => line.trim()).filter(Boolean));
      })
    );
    return {
      stdin: process.stdin,
      output,
      exited: process.exited,
      kill: () => process.kill(),
    };
  }

  /** Never waits long, so a phone that stopped answering cannot freeze the app. */
  async #killProcess() {
    const process = this.#process;
    this.#process = undefined;
    if (process) await withTimeout(process.kill(), CLOSE_LIMIT).catch(() => {});
  }
  #startVideo(video) {
    const codec = video.metadata.codec ?? ScrcpyVideoCodecId.H264;
    const renderer = WebGLVideoFrameRenderer.isSupported
      ? new WebGLVideoFrameRenderer(this.canvas, true)
      : new BitmapVideoFrameRenderer(this.canvas);
    const draw = renderer.draw.bind(renderer);
    renderer.draw = (frame) => {
      this.#copyFrame(frame);
      return draw(frame);
    };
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

  #copyFrame(frame) {
    const writer = this.#frameWriter;
    // Skip frames that the stream cannot take yet.
    if (!writer || writer.desiredSize <= 0) return;
    // Real time, because the phone's own timestamps start over on every refresh.
    const copy = new VideoFrame(frame, { timestamp: Math.round(performance.now() * 1000) });
    writer.write(copy).catch(() => {
      copy.close();
      if (this.#frameWriter === writer) this.#frameWriter = undefined;
    });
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
    await this.#killProcess();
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

  /** The picture as a live stream. */
  captureStream() {
    // Capturing the canvas pauses while the tab is in the background, so it is only the fallback.
    if (!('MediaStreamTrackGenerator' in window)) {
      return this.canvas.captureStream(CAPTURE_FRAME_RATE);
    }
    const track = new window.MediaStreamTrackGenerator({ kind: 'video' });
    // On a slow connection, lose frames before readable text.
    track.contentHint = 'detail';
    this.#frameWriter = track.writable.getWriter();
    return new MediaStream([track]);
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
