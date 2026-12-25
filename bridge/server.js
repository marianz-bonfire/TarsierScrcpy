/**
 * TarsierScrcpy wireless bridge.
 *
 * Relays WebSocket traffic from the browser to an Android device's ADB TCP
 * port, because web pages cannot open raw TCP sockets.
 *
 * It listens on loopback only, accepts only known page origins, and connects
 * only to private network addresses.
 */
import { isIPv4, connect } from 'node:net';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { WebSocketServer } from 'ws';

const DEFAULT_PORT = 8765;
const DEFAULT_ORIGINS = ['https://marianz-bonfire.github.io'];
const CONNECT_TIMEOUT = 8000;
const HIGH_WATER_MARK = 4 * 1024 * 1024;

export function isPrivateAddress(host) {
  if (!isIPv4(host)) return false;
  const [a, b] = host.split('.').map(Number);
  return (
    a === 10 ||
    a === 127 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    (a === 100 && b >= 64 && b <= 127) // CGNAT range, used by Tailscale
  );
}

export function isAllowedOrigin(origin, allowed) {
  if (!origin) return false;
  if (allowed.includes(origin)) return true;
  try {
    return ['localhost', '127.0.0.1'].includes(new URL(origin).hostname);
  } catch {
    return false;
  }
}

function relay(socket, host, port) {
  const label = `${host}:${port}`;
  const tcp = connect({ host, port });
  tcp.setNoDelay(true);

  const timer = setTimeout(() => tcp.destroy(new Error('connection timed out')), CONNECT_TIMEOUT);

  tcp.once('connect', () => {
    clearTimeout(timer);
    console.log(`Connected to ${label}`);
    socket.send('ready');
  });

  tcp.on('data', (chunk) => {
    socket.send(chunk, () => {
      if (tcp.isPaused() && socket.bufferedAmount < HIGH_WATER_MARK) tcp.resume();
    });
    if (socket.bufferedAmount > HIGH_WATER_MARK) tcp.pause();
  });

  tcp.on('error', (error) => {
    console.warn(`${label}: ${error.message}`);
    socket.close(1011, `Could not reach ${label}: ${error.message}`.slice(0, 120));
  });

  tcp.on('close', () => {
    clearTimeout(timer);
    socket.close();
  });

  socket.on('message', (data) => {
    if (!tcp.write(data)) {
      socket.pause();
      tcp.once('drain', () => socket.resume());
    }
  });
  socket.on('error', () => tcp.destroy());
  socket.on('close', () => {
    console.log(`Closed ${label}`);
    tcp.destroy();
  });
}

export function startBridge({ port = DEFAULT_PORT, origins = DEFAULT_ORIGINS } = {}) {
  const server = new WebSocketServer({
    host: '127.0.0.1',
    port,
    perMessageDeflate: false,
    verifyClient: ({ origin }) => isAllowedOrigin(origin, origins),
  });

  server.on('connection', (socket, request) => {
    const { searchParams } = new URL(request.url, 'ws://bridge');
    const host = searchParams.get('host') ?? '';
    const targetPort = Number(searchParams.get('port'));

    if (!isPrivateAddress(host)) {
      socket.close(1008, 'Only private IPv4 addresses are allowed');
    } else if (!Number.isInteger(targetPort) || targetPort < 1 || targetPort > 65535) {
      socket.close(1008, 'Invalid port');
    } else {
      relay(socket, host, targetPort);
    }
  });

  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({
    options: {
      port: { type: 'string', default: String(DEFAULT_PORT) },
      origin: { type: 'string', multiple: true, default: [] },
    },
  });
  const server = startBridge({
    port: Number(values.port),
    origins: [...DEFAULT_ORIGINS, ...values.origin],
  });
  server.on('listening', () => {
    console.log(`TarsierScrcpy bridge ready on ws://127.0.0.1:${values.port}`);
    console.log('Leave this window open while using wireless devices. Press Ctrl+C to stop.');
  });
  server.on('error', (error) => {
    console.error(
      error.code === 'EADDRINUSE'
        ? `Port ${values.port} is in use. The bridge may already be running.`
        : error.message
    );
    process.exitCode = 1;
  });
}
