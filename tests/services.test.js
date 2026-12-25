import { AndroidKeyCode, AndroidKeyEventAction, AndroidKeyEventMeta } from '@yume-chan/scrcpy';
import { describe, expect, it } from 'vitest';
import { describeConnectionError, quote } from '@/services/adb';
import { parseDetailsLine } from '@/services/app-details';
import { isValidName, joinPath, parentPath } from '@/services/device-files';
import { parseDeviceInfo } from '@/services/device-info';
import { KeyboardInjector } from '@/services/keyboard';
import { parsePackages } from '@/services/packages';
import { generateShareId, parseShareInput } from '@/services/peer';
import { createAvcConfig, toLengthPrefixed } from '@/services/recorder';
import { parseCommand } from '@/services/remote-commands';
import { DEFAULT_SETTINGS, mergeSettings } from '@/stores/settings';

describe('quote', () => {
  it('neutralizes shell syntax', () => {
    expect(quote('a b; rm $x')).toBe("'a b; rm $x'");
    expect(quote("it's")).toBe(`'it'\\''s'`);
  });
});

describe('describeConnectionError', () => {
  it('explains common failures', () => {
    const title = (error) => describeConnectionError(error).title;
    expect(title({ code: 'BRIDGE_DOWN' })).toMatch(/bridge/);
    expect(title(new Error('The device is already in used by another program'))).toMatch(/in use/);
    expect(title(new Error('The transfer was cancelled.'))).toMatch(/interrupted/);
  });
});

describe('parseCommand', () => {
  const touch = { type: 'touch', action: 'down', x: 0.5, y: 1, pointerId: 1 };
  it('accepts valid commands and drops extra fields', () => {
    expect(parseCommand({ ...touch, extra: true })).toEqual(touch);
    expect(parseCommand({ type: 'key', key: 'home' })).toEqual({ type: 'key', key: 'home' });
  });
  it.each([
    null,
    'text',
    {},
    { type: 'key', key: 'power' },
    { ...touch, action: 'hover' },
    { ...touch, x: 1.2 },
    { ...touch, y: Number.NaN },
    { ...touch, pointerId: -1 },
    { ...touch, pointerId: 1.5 },
  ])('rejects %j', (value) => expect(parseCommand(value)).toBeNull());
});

describe('share codes', () => {
  it('are unique and readable from a link', () => {
    const id = generateShareId();
    expect(id).toMatch(/^TARSIER-[A-Z2-9]{16}$/);
    expect(generateShareId()).not.toBe(id);
    expect(parseShareInput(` ${id} `)).toBe(id);
    expect(parseShareInput(`https://x.example/app/?remote=${id}`)).toBe(id);
    expect(parseShareInput('https://x.example/')).toBe('');
  });
});

describe('parsePackages', () => {
  it('reads paths that contain "="', () => {
    const output =
      'package:/data/app/~~a==/com.a-b==/base.apk=com.a versionCode:42\r\npackage:/system/b.apk=com.b\n';
    expect(parsePackages(output)).toEqual([
      { name: 'com.a', path: '/data/app/~~a==/com.a-b==/base.apk', versionCode: '42' },
      { name: 'com.b', path: '/system/b.apk', versionCode: '' },
    ]);
  });
});

describe('device paths', () => {
  it('join and split', () => {
    expect(joinPath('/', 'a')).toBe('/a');
    expect(joinPath('/sdcard', 'a')).toBe('/sdcard/a');
    expect(parentPath('/sdcard/a')).toBe('/sdcard');
    expect(parentPath('/sdcard')).toBe('/');
  });
  it('rejects names that leave the folder', () => {
    expect(isValidName('photo 1.jpg')).toBe(true);
    for (const name of ['', '.', '..', '../x', 'a/b']) expect(isValidName(name)).toBe(false);
  });
});

describe('parseDeviceInfo', () => {
  const output = `@@props
[ro.product.model]: [Pixel 9]
[ro.build.version.release]: [16]
[ro.boot.verifiedbootstate]: [orange]
[ro.boot.slot_suffix]: [_b]
@@battery
  level: 81
  status: 2
  health: 2
  voltage: 4210
  temperature: 305
@@memory
MemTotal:        8000 kB
MemAvailable:    2000 kB
@@storage
Filesystem 1K-blocks Used Available Use% Mounted on
/dev/block/dm-1 1000 250 750 25% /data
@@size
Physical size: 1080x2400
Override size: 720x1600
@@uptime
3661.50 100.00
@@su
`;
  it('reads every section', () => {
    expect(parseDeviceInfo(output.replaceAll('\n', '\r\n'))).toMatchObject({
      model: 'Pixel 9',
      androidVersion: '16',
      bootloader: 'Unlocked',
      slot: 'B',
      resolution: '720x1600',
      uptime: 3661.5,
      rooted: false,
      battery: { level: 81, status: 'Charging', health: 'Good', voltage: 4.21, temperature: 30.5 },
      memory: { percent: 75 },
      storage: { percent: 25, total: 1024000 },
    });
  });
  it('survives missing data', () => {
    const info = parseDeviceInfo('');
    expect(info.model).toBe('');
    expect(info.memory).toBeUndefined();
    expect(info.storage).toBeUndefined();
  });
});

describe('KeyboardInjector', () => {
  const setup = () => {
    const sent = [];
    const controller = { injectKeyCode: async (message) => void sent.push(message) };
    return { sent, keyboard: new KeyboardInjector(controller) };
  };
  it('applies modifiers', async () => {
    const { sent, keyboard } = setup();
    await keyboard.down('ShiftLeft');
    await keyboard.press('KeyA');
    expect(sent[1].keyCode).toBe(AndroidKeyCode.KeyA);
    expect(sent[1].metaState & AndroidKeyEventMeta.ShiftLeft).toBeTruthy();
  });
  it('releases held keys on reset and ignores unknown keys', async () => {
    const { sent, keyboard } = setup();
    await keyboard.down('KeyA');
    await keyboard.down('NotAKey');
    await keyboard.reset();
    await keyboard.reset();
    expect(sent.map(({ action }) => action)).toEqual([
      AndroidKeyEventAction.Down,
      AndroidKeyEventAction.Up,
    ]);
  });
});

describe('recording helpers', () => {
  it('replaces start codes with lengths', () => {
    const data = new Uint8Array([0, 0, 0, 1, 0x65, 9, 0, 0, 0, 1, 0x41, 8, 7]);
    expect([...toLengthPrefixed(data)]).toEqual([0, 0, 0, 2, 0x65, 9, 0, 0, 0, 3, 0x41, 8, 7]);
  });
  it('builds an avcC record', () => {
    const sps = [0x67, 0x42, 0xc0, 0x1f, 5];
    const pps = [0x68, 0xce];
    const config = createAvcConfig(new Uint8Array([0, 0, 0, 1, ...sps, 0, 0, 0, 1, ...pps]));
    expect([...config]).toEqual([1, 0x42, 0xc0, 0x1f, 0xff, 0xe1, 0, 5, ...sps, 1, 0, 2, ...pps]);
  });
});

describe('mergeSettings', () => {
  it('keeps valid values and drops the rest', () => {
    const merged = mergeSettings({ maxFps: 30, audio: 'yes', unknown: 1 });
    expect(merged).toEqual({ ...DEFAULT_SETTINGS, maxFps: 30 });
    expect(mergeSettings(null)).toEqual(DEFAULT_SETTINGS);
  });
});

describe('parseDetailsLine', () => {
  it('reads names and icons', () => {
    expect(parseDetailsLine('N\tcom.a\t1.2 (3)\tMy App\r')).toEqual([
      'com.a',
      { version: '1.2 (3)', label: 'My App' },
    ]);
    expect(parseDetailsLine('I\tcom.a\tUklGR')).toEqual([
      'com.a',
      { icon: 'data:image/webp;base64,UklGR' },
    ]);
  });
  it('ignores anything else', () => {
    expect(parseDetailsLine('WARNING: linker')).toBeNull();
    expect(parseDetailsLine('I\tcom.a\t')).toBeNull();
  });
});
