import { once } from 'node:events';
import { createServer } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { isAllowedOrigin, isPrivateAddress, startBridge } from '../bridge/server.js';

describe('isPrivateAddress', () => {
  it.each(['10.0.0.1', '127.0.0.1', '172.16.0.1', '172.31.255.1', '192.168.1.5', '100.64.0.1'])(
    'accepts %s',
    (host) => expect(isPrivateAddress(host)).toBe(true)
  );
  it.each(['8.8.8.8', '172.32.0.1', '192.169.0.1', 'example.com', 'localhost', '', '::1', '10.1'])(
    'rejects "%s"',
    (host) => expect(isPrivateAddress(host)).toBe(false)
  );
});

describe('isAllowedOrigin', () => {
  const allowed = ['https://app.example'];
  it('accepts listed origins and local pages', () => {
    expect(isAllowedOrigin('https://app.example', allowed)).toBe(true);
    expect(isAllowedOrigin('http://localhost:5173', allowed)).toBe(true);
  });
  it('rejects other pages and missing origins', () => {
    expect(isAllowedOrigin('https://evil.example', allowed)).toBe(false);
    expect(isAllowedOrigin('https://localhost.evil.example', allowed)).toBe(false);
    expect(isAllowedOrigin(undefined, allowed)).toBe(false);
  });
});

describe('bridge', () => {
  let echo;
  let bridge;
  let base;

  beforeAll(async () => {
    echo = createServer((socket) => socket.pipe(socket)).listen(0, '127.0.0.1');
    bridge = startBridge({ port: 0, origins: [] });
    await Promise.all([once(echo, 'listening'), once(bridge, 'listening')]);
    base = `ws://127.0.0.1:${bridge.address().port}`;
  });
  afterAll(() => {
    echo.close();
    bridge.close();
  });

  const connect = (query, origin = 'http://localhost') =>
    new WebSocket(`${base}/?${query}`, { origin });

  it('relays bytes in both directions', async () => {
    const socket = connect(`host=127.0.0.1&port=${echo.address().port}`);
    const [ready] = await once(socket, 'message');
    expect(String(ready)).toBe('ready');
    socket.send(Buffer.from([1, 2, 3]));
    const [reply] = await once(socket, 'message');
    expect([...reply]).toEqual([1, 2, 3]);
    socket.close();
  });

  it('refuses public addresses', async () => {
    const [code] = await once(connect('host=8.8.8.8&port=5555'), 'close');
    expect(code).toBe(1008);
  });

  it('refuses unknown origins', async () => {
    const [error] = await once(connect('host=127.0.0.1&port=1', 'https://evil.example'), 'error');
    expect(error.message).toContain('401');
  });
});
