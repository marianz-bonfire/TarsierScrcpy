import { shell } from './adb';

const MARK = '@@';

/** Everything is read in one round trip instead of dozens of shell calls. */
const COMMANDS = {
  props: 'getprop',
  battery: 'dumpsys battery',
  memory: 'cat /proc/meminfo',
  storage: 'df -k /data',
  size: 'wm size',
  density: 'wm density',
  uptime: 'cat /proc/uptime',
  kernel: 'uname -r',
  wifi: 'ip -f inet addr show wlan0',
  su: 'which su',
};

const SCRIPT = Object.entries(COMMANDS)
  .map(([key, command]) => `echo ${MARK}${key}; ${command} 2>/dev/null`)
  .join('; ');

export async function readDeviceInfo(adb) {
  return parseDeviceInfo(await shell(adb, SCRIPT));
}

export function parseDeviceInfo(output) {
  const sections = splitSections(output);
  const props = parseProps(sections.props);
  const prop = (...keys) => keys.map((key) => props[key]).find(Boolean) ?? '';

  return {
    model: prop('ro.product.model'),
    brand: prop('ro.product.brand'),
    codename: prop('ro.product.device'),
    androidVersion: prop('ro.build.version.release'),
    sdk: prop('ro.build.version.sdk'),
    securityPatch: prop('ro.build.version.security_patch'),
    build: prop('ro.build.display.id'),
    abi: prop('ro.product.cpu.abi'),
    chipset: [prop('ro.soc.manufacturer'), prop('ro.soc.model')].filter(Boolean).join(' ') ||
      prop('ro.hardware'),
    serial: prop('ro.serialno'),
    bootloader: { green: 'Locked', yellow: 'Locked (custom key)', orange: 'Unlocked' }[
      prop('ro.boot.verifiedbootstate')
    ] ?? 'Unknown',
    slot: prop('ro.boot.slot_suffix').replace('_', '').toUpperCase(),
    resolution: lastMatch(sections.size, /size: (\d+x\d+)/g),
    density: lastMatch(sections.density, /density: (\d+)/g),
    ip: sections.wifi?.match(/inet ([\d.]+)/)?.[1] ?? '',
    kernel: sections.kernel?.trim() ?? '',
    uptime: Number.parseFloat(sections.uptime),
    rooted: Boolean(sections.su?.trim()),
    battery: parseBattery(sections.battery),
    memory: parseMemory(sections.memory),
    storage: parseStorage(sections.storage),
  };
}

function splitSections(output) {
  const sections = {};
  let current;
  for (const line of output.replaceAll('\r', '').split('\n')) {
    if (line.startsWith(MARK)) {
      current = line.slice(MARK.length).trim();
      sections[current] = '';
    } else if (current) {
      sections[current] += `${line}\n`;
    }
  }
  return sections;
}

function parseProps(text = '') {
  return Object.fromEntries(
    Array.from(text.matchAll(/^\[(.+?)\]: \[(.*)\]$/gm), ([, key, value]) => [key, value])
  );
}

/** Overrides are printed after the physical value, so the last one wins. */
function lastMatch(text = '', pattern) {
  return Array.from(text.matchAll(pattern)).at(-1)?.[1] ?? '';
}

const BATTERY_STATUS = { 2: 'Charging', 3: 'Discharging', 4: 'Not charging', 5: 'Full' };
const BATTERY_HEALTH = { 2: 'Good', 3: 'Overheating', 4: 'Dead', 5: 'Over voltage', 6: 'Failure', 7: 'Cold' };

export function parseBattery(text = '') {
  const read = (key) => {
    const value = text.match(new RegExp(`^\\s*${key}: (-?\\d+)`, 'm'))?.[1];
    return value === undefined ? undefined : Number(value);
  };
  const temperature = read('temperature');
  const voltage = read('voltage');
  return {
    level: read('level'),
    status: BATTERY_STATUS[read('status')] ?? 'Unknown',
    health: BATTERY_HEALTH[read('health')] ?? 'Unknown',
    temperature: temperature === undefined ? undefined : temperature / 10,
    voltage: voltage === undefined ? undefined : voltage / 1000,
  };
}

function usage(used, total) {
  return total > 0 ? { used, total, percent: Math.round((used / total) * 100) } : undefined;
}

export function parseMemory(text = '') {
  const read = (key) => Number(text.match(new RegExp(`^${key}:\\s+(\\d+)`, 'm'))?.[1]) * 1024;
  const total = read('MemTotal');
  return usage(total - read('MemAvailable'), total);
}

export function parseStorage(text = '') {
  const columns = text.trim().split('\n').at(-1).trim().split(/\s+/);
  return usage(Number(columns[2]) * 1024, Number(columns[1]) * 1024);
}
