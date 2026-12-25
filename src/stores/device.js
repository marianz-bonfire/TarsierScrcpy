import { describeConnectionError, enableWireless, openDevice, usbManager } from '@/services/adb';
import { defineStore } from 'pinia';
import { computed, markRaw, ref, shallowRef, watch } from 'vue';
import { useSettingsStore } from './settings';
import { useUiStore } from './ui';

const STORAGE_KEY = 'tarsier-wireless-devices';

function loadWireless() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return Array.isArray(saved) ? saved.filter(({ host, port }) => host && port) : [];
  } catch {
    return [];
  }
}

const usbTarget = (device) => ({
  type: 'usb',
  serial: device.serial,
  name: device.name || device.serial,
  device: markRaw(device),
});

const wirelessTarget = ({ host, port, name }) => ({
  type: 'wireless',
  serial: `${host}:${port}`,
  name: name || host,
  host,
  port,
});

/** Known devices and the current ADB connection. */
export const useDeviceStore = defineStore('device', () => {
  const settings = useSettingsStore();
  const ui = useUiStore();

  const usbSupported = Boolean(usbManager);
  const usbDevices = shallowRef([]);
  const wireless = ref(loadWireless());
  const status = ref('disconnected');
  const current = shallowRef(null);
  const adb = shallowRef(null);
  const error = shallowRef(null);

  const devices = computed(() => [
    ...usbDevices.value.map(usbTarget),
    ...wireless.value.map(wirelessTarget),
  ]);
  const connected = computed(() => status.value === 'connected');
  const connecting = computed(() => status.value === 'connecting');

  watch(wireless, (list) => localStorage.setItem(STORAGE_KEY, JSON.stringify(list)), {
    deep: true,
  });

  let attempt = null;
  let lostSerial = null;

  let initialized = false;

  async function init() {
    if (!usbManager || initialized) return;
    initialized = true;
    const observer = await usbManager.trackDevices();
    usbDevices.value = observer.current;
    observer.onListChange((list) => {
      usbDevices.value = list;
      reconnectLost();
    });
  }

  function reconnectLost() {
    if (!lostSerial || !settings.autoReconnect || status.value !== 'disconnected') return;
    const target = devices.value.find((device) => device.serial === lostSerial);
    if (target) connect(target);
  }

  async function connect(target) {
    if (connecting.value) return false;
    if (connected.value) {
      if (current.value.serial === target.serial) return true;
      await disconnect();
    }

    lostSerial = null;
    error.value = null;
    current.value = target;
    status.value = 'connecting';
    attempt = openDevice(target, { bridgeUrl: settings.bridgeUrl });
    try {
      const { adb: connection, model } = await attempt.result;
      if (target.type === 'wireless') rememberWireless({ ...target, name: model });
      current.value = { ...target, name: model };
      adb.value = markRaw(connection);
      status.value = 'connected';
      connection.disconnected.then(
        () => handleLost(connection),
        () => handleLost(connection)
      );
      return true;
    } catch (reason) {
      status.value = 'disconnected';
      current.value = null;
      if (reason.code !== 'CANCELLED') error.value = describeConnectionError(reason);
      return false;
    } finally {
      attempt = null;
    }
  }

  const cancel = () => attempt?.cancel();

  function handleLost(connection) {
    if (adb.value !== connection) return;
    const { name, serial } = current.value;
    adb.value = null;
    current.value = null;
    status.value = 'disconnected';
    lostSerial = serial;
    ui.notify(`${name} was disconnected`, 'warning');
  }

  async function disconnect() {
    const connection = adb.value;
    adb.value = null;
    current.value = null;
    status.value = 'disconnected';
    await connection?.close().catch(() => {});
  }

  /** Show the browser's USB picker, then connect to the chosen device. */
  async function addUsb() {
    error.value = null;
    try {
      const device = await usbManager.requestDevice();
      return device ? await connect(usbTarget(device)) : false;
    } catch (reason) {
      error.value = describeConnectionError(reason);
      return false;
    }
  }

  function rememberWireless({ host, port, name }) {
    const known = wireless.value.find((item) => item.host === host && item.port === port);
    if (known) known.name = name || known.name;
    else wireless.value.push({ host, port, name });
  }

  const addWireless = (host, port) => connect(wirelessTarget({ host, port }));

  async function forget(target) {
    if (current.value?.serial === target.serial) await disconnect();
    if (target.type === 'wireless') {
      wireless.value = wireless.value.filter(
        ({ host, port }) => host !== target.host || port !== target.port
      );
    } else {
      await target.device.raw.forget();
      usbDevices.value = usbDevices.value.filter(({ serial }) => serial !== target.serial);
    }
  }

  /** Switch the connected USB phone to ADB over Wi-Fi and remember it. */
  async function goWireless() {
    const { name } = current.value;
    const address = await enableWireless(adb.value);
    rememberWireless({ ...address, name });
    return address;
  }

  return {
    usbSupported,
    devices,
    status,
    current,
    adb,
    error,
    connected,
    connecting,
    init,
    connect,
    cancel,
    disconnect,
    addUsb,
    addWireless,
    forget,
    goWireless,
  };
});
