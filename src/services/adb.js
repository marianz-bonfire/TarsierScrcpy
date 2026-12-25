import { Adb, AdbDaemonTransport } from '@yume-chan/adb';
import AdbWebCredentialStore from '@yume-chan/adb-credential-web';
import { AdbDaemonWebUsbDeviceManager } from '@yume-chan/adb-daemon-webusb';
import { openBridge } from './bridge';

const credentialStore = new AdbWebCredentialStore('TarsierScrcpy');

/** `undefined` when the browser has no WebUSB support. */
export const usbManager = AdbDaemonWebUsbDeviceManager.BROWSER;

/** Quote one argument for the device shell. */
export const quote = (arg) => `'${String(arg).replaceAll("'", `'\\''`)}'`;

/** Run a shell command line and return its combined output. */
export const shell = (adb, command) => adb.subprocess.noneProtocol.spawnWaitText([command]);

async function authenticate(serial, connection) {
  const adb = new Adb(
    await AdbDaemonTransport.authenticate({ serial, connection, credentialStore })
  );
  const model = (await adb.getProp('ro.product.model')) || serial;
  return { adb, model };
}

/**
 * Start connecting to a device. Authentication waits until the user accepts
 * the prompt on the phone, so callers get a `cancel` function straight away.
 */
export function openDevice(target, { bridgeUrl }) {
  let cancel = () => {};
  let cancelled = false;

  const connect = async () => {
    if (target.type === 'wireless') {
      const connection = await openBridge(bridgeUrl, target.host, target.port, {
        onSocket: (socket) => {
          cancel = () => socket.close();
        },
      });
      return authenticate(target.serial, connection);
    }
    cancel = () => target.device.raw.close().catch(() => {});
    const connection = await target.device.connect();
    return authenticate(target.serial, connection);
  };

  return {
    result: connect().catch((error) => {
      cancel();
      throw cancelled ? Object.assign(new Error('Cancelled'), { code: 'CANCELLED' }) : error;
    }),
    cancel: () => {
      cancelled = true;
      cancel();
    },
  };
}

/** Turn a connection failure into something the user can act on. */
export function describeConnectionError(error) {
  const message = error?.message ?? String(error);
  if (error?.code === 'BRIDGE_DOWN') {
    return {
      title: 'The wireless bridge is not running',
      detail: 'Start it with "npm run bridge" on this computer, then try again.',
    };
  }
  if (/already in used?|unable to claim|access denied|busy/i.test(message)) {
    return {
      title: 'The device is in use by another program',
      detail: 'Close Android Studio and other ADB tools, or run "adb kill-server", then try again.',
    };
  }
  if (/disconnected|transfer|cancelled|NetworkError/i.test(`${error?.name} ${message}`)) {
    return {
      title: 'The connection was interrupted',
      detail: 'Check the cable or Wi-Fi network, unlock the phone, and try again.',
    };
  }
  return { title: 'Could not connect to the device', detail: message };
}

/** Turn on ADB over Wi-Fi and return the phone's address. */
export async function enableWireless(adb, port = 5555) {
  const host = await getWifiAddress(adb);
  if (!host) throw new Error('The phone is not connected to Wi-Fi');
  await adb.tcpip.setPort(port);
  return { host, port };
}

export async function getWifiAddress(adb) {
  const output = await shell(adb, 'ip -f inet addr show wlan0 2>/dev/null');
  return output.match(/inet (\d+\.\d+\.\d+\.\d+)/)?.[1] ?? '';
}
