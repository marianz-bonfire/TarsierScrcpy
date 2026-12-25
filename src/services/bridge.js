import { AdbPacket, AdbPacketSerializeStream } from '@yume-chan/adb';
import { Consumable, ReadableStream, StructDeserializeStream } from '@yume-chan/stream-extra';

/**
 * Browsers cannot open raw TCP sockets, so wireless ADB goes through the small
 * local relay in `bridge/server.js` (`npm run bridge`).
 */
export const DEFAULT_BRIDGE_URL = 'ws://127.0.0.1:8765';

const HIGH_WATER_MARK = 1024 * 1024;

/** Open an ADB packet connection to `host:port` through the bridge. */
export function openBridge(bridgeUrl, host, port, { onSocket } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(bridgeUrl);
    url.searchParams.set('host', host);
    url.searchParams.set('port', String(port));

    const socket = new WebSocket(url);
    socket.binaryType = 'arraybuffer';
    onSocket?.(socket);

    let opened = false;
    let ready = false;
    let controller;

    const source = new ReadableStream({
      start(c) {
        controller = c;
      },
      cancel() {
        socket.close();
      },
    });

    const closeReadable = (reason) => {
      try {
        if (reason) controller.error(new Error(reason));
        else controller.close();
      } catch {
        // Already closed.
      }
    };

    socket.onopen = () => {
      opened = true;
    };

    socket.onmessage = ({ data }) => {
      if (ready) {
        controller.enqueue(new Uint8Array(data));
        return;
      }
      // The first message confirms that the bridge reached the device.
      ready = true;
      const serializer = new AdbPacketSerializeStream();
      serializer.readable
        .pipeTo(
          new Consumable.WritableStream({
            write: (bytes) => send(socket, bytes),
            close: () => socket.close(),
          })
        )
        .catch(() => socket.close());
      resolve({
        readable: source.pipeThrough(new StructDeserializeStream(AdbPacket)),
        writable: serializer.writable,
      });
    };

    socket.onclose = ({ reason }) => {
      closeReadable(ready ? '' : reason);
      if (ready) return;
      reject(
        opened
          ? new Error(reason || `Could not reach ${host}:${port}`)
          : Object.assign(new Error('The wireless bridge is not running'), { code: 'BRIDGE_DOWN' })
      );
    };
  });
}

async function send(socket, bytes) {
  while (socket.bufferedAmount > HIGH_WATER_MARK) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  if (socket.readyState !== WebSocket.OPEN) throw new Error('Wireless connection closed');
  socket.send(bytes);
}
