import { ReadableStream } from '@yume-chan/stream-extra';
import helperUrl from '@/assets/app-details.jar?url&no-inline';
import { withTimeout } from '@/utils/timeout';
import { quote } from './adb';

/** Built from helper/AppDetails.java. */
const HELPER_PATH = '/data/local/tmp/tarsier-app-details.jar';
const TIME_LIMIT = 90_000;
/** Above this many apps, ask for all of them instead of naming each. */
const MAX_NAMED = 100;

let helperBinary;

function loadHelper() {
  helperBinary ??= fetch(helperUrl)
    .then((response) => {
      if (!response.ok) throw new Error('The app details helper could not be downloaded');
      return response.arrayBuffer();
    })
    .catch((error) => {
      helperBinary = undefined;
      throw error;
    });
  return helperBinary;
}

/** Parse one line printed by the helper into `[package, details]`. */
export function parseDetailsLine(line) {
  const [type, name, ...values] = line.trimEnd().split('\t');
  if (type === 'N' && name) return [name, { version: values[0] ?? '', label: values[1] ?? '' }];
  if (type === 'I' && values[0]) return [name, { icon: `data:image/webp;base64,${values[0]}` }];
  return null;
}

/**
 * Read the name, version and icon of installed apps.
 * `onDetails(package, details)` runs as results arrive: every name first, then the icons.
 */
export async function readAppDetails(adb, names, onDetails) {
  const helper = await loadHelper();
  const sync = await adb.sync();
  try {
    await sync.write({
      filename: HELPER_PATH,
      file: new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(helper));
          controller.close();
        },
      }),
    });
  } finally {
    await sync.dispose();
  }

  const args = names.length > MAX_NAMED ? '' : names.map(quote).join(' ');
  const process = await adb.subprocess.noneProtocol.spawn([
    `CLASSPATH=${HELPER_PATH} app_process / tarsier.AppDetails ${args} 2>/dev/null; rm -f ${HELPER_PATH}`,
  ]);

  const read = async () => {
    const decoder = new TextDecoder();
    const reader = process.output.getReader();
    let rest = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      const lines = (rest + decoder.decode(value, { stream: true })).split('\n');
      rest = lines.pop();
      for (const line of lines) {
        const parsed = parseDetailsLine(line);
        if (parsed) onDetails(...parsed);
      }
    }
  };
  try {
    await withTimeout(read(), TIME_LIMIT, 'Reading the app icons took too long');
  } catch (error) {
    await process.kill();
    throw error;
  }
}
