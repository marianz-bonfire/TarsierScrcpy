import { PackageManager, PackageManagerInstallSession } from '@yume-chan/android-bin';
import { fileStream, streamToBlob } from '@/utils/files';
import { quote, shell } from './adb';

/** Parse `pm list packages -f --show-versioncode` output. */
export function parsePackages(output) {
  return Array.from(
    output.matchAll(/^package:(.+)=([\w.]+)(?: versionCode:(\d+))?.*$/gm),
    ([, path, name, versionCode]) => ({ name, path, versionCode: versionCode ?? '' })
  );
}

export async function listPackages(adb) {
  const list = (flags) => shell(adb, `pm list packages ${flags}`);
  const [all, user, disabled] = await Promise.all([
    list('-f --show-versioncode'),
    list('-3'),
    list('-d'),
  ]);
  const names = (output) =>
    new Set(Array.from(output.matchAll(/^package:(\S+)/gm), ([, name]) => name));
  const userNames = names(user);
  const disabledNames = names(disabled);
  return parsePackages(all)
    .map((item) => ({
      ...item,
      system: !userNames.has(item.name),
      enabled: !disabledNames.has(item.name),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

async function run(adb, command, isSuccess) {
  const output = (await shell(adb, command)).trim();
  if (!isSuccess(output)) throw new Error(output || 'The command failed');
}

export const launchApp = (adb, name) =>
  run(
    adb,
    `monkey -p ${quote(name)} -c android.intent.category.LAUNCHER 1`,
    (output) => output.includes('Events injected: 1')
  ).catch(() => {
    throw new Error('This app has no screen to open');
  });

export const stopApp = (adb, name) =>
  run(adb, `am force-stop ${quote(name)}`, (output) => output === '');

export const clearApp = (adb, name) =>
  run(adb, `pm clear ${quote(name)}`, (output) => output.includes('Success'));

export const uninstallApp = (adb, name) =>
  run(adb, `pm uninstall ${quote(name)}`, (output) => output.includes('Success'));

export const setAppEnabled = (adb, name, enabled) =>
  run(
    adb,
    enabled ? `pm enable ${quote(name)}` : `pm disable-user --user 0 ${quote(name)}`,
    (output) => output.includes('new state')
  );

/** Install one APK, or a set of split APKs that belong to the same app. */
export async function installApks(adb, files, options, onProgress) {
  const pm = new PackageManager(adb);
  const total = files.reduce((sum, file) => sum + file.size, 0);
  let finished = 0;
  const stream = (file) => fileStream(file, (sent) => onProgress?.((finished + sent) / total));

  if (files.length === 1) {
    await pm.installStream(files[0].size, stream(files[0]), options);
    return;
  }

  const session = await PackageManagerInstallSession.create(pm, options);
  try {
    for (const [index, file] of files.entries()) {
      await session.addSplitStream(`split${index}.apk`, file.size, stream(file));
      finished += file.size;
    }
    await session.commit();
  } catch (error) {
    await session.abandon().catch(() => {});
    throw error;
  }
}

/** Download every APK of an app. Apps from Google Play often have several. */
export async function exportApks(adb, name, onProgress) {
  const output = await shell(adb, `pm path ${quote(name)}`);
  const paths = Array.from(output.matchAll(/^package:(.+)$/gm), ([, path]) => path.trim());
  if (!paths.length) throw new Error('The APK could not be found');

  const sync = await adb.sync();
  try {
    const sizes = [];
    for (const path of paths) sizes.push(Number((await sync.lstat(path)).size));
    const total = sizes.reduce((sum, size) => sum + size, 0);
    const files = [];
    let finished = 0;
    for (const [index, path] of paths.entries()) {
      const blob = await streamToBlob(
        sync.read(path),
        (received) => onProgress?.((finished + received) / total),
        'application/vnd.android.package-archive'
      );
      finished += sizes[index];
      const fileName = paths.length === 1 ? `${name}.apk` : `${name}-${path.split('/').at(-1)}`;
      files.push({ blob, fileName });
    }
    return files;
  } finally {
    await sync.dispose();
  }
}
