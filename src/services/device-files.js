import { LinuxFileType } from '@yume-chan/adb';
import { fileStream, streamToBlob } from '@/utils/files';
import { quote, shell } from './adb';

export const HOME = '/sdcard';
export const UPLOAD_FOLDER = '/sdcard/Download';

export const joinPath = (folder, name) => `${folder === '/' ? '' : folder}/${name}`;

export const parentPath = (path) => path.slice(0, path.lastIndexOf('/')) || '/';

/** Reject names that would point somewhere other than the current folder. */
export function isValidName(name) {
  return Boolean(name) && name !== '.' && name !== '..' && !/[/\0]/.test(name);
}

async function withSync(adb, task) {
  const sync = await adb.sync();
  try {
    return await task(sync);
  } finally {
    await sync.dispose();
  }
}

export function listFolder(adb, path) {
  return withSync(adb, async (sync) => {
    const stat = await sync.isDirectory(`${path}/`).catch(() => false);
    if (!stat) throw new Error(`Cannot open ${path}`);
    const entries = await sync.readdir(`${path}/`);
    const items = [];
    for (const entry of entries) {
      if (entry.name === '.' || entry.name === '..') continue;
      const fullPath = joinPath(path, entry.name);
      let isFolder = entry.type === LinuxFileType.Directory;
      if (entry.type === LinuxFileType.Link) {
        isFolder = await sync.isDirectory(`${fullPath}/`).catch(() => false);
      }
      items.push({
        name: entry.name,
        path: fullPath,
        isFolder,
        size: Number(entry.size),
        modified: new Date(Number(entry.mtime) * 1000),
      });
    }
    return items.sort(
      (a, b) =>
        b.isFolder - a.isFolder || a.name.localeCompare(b.name, undefined, { numeric: true })
    );
  });
}

export const uploadFile = (adb, folder, file, onProgress) =>
  withSync(adb, (sync) =>
    sync.write({
      filename: joinPath(folder, file.name),
      file: fileStream(file, (sent) => onProgress?.(file.size ? sent / file.size : 1)),
      mtime: Math.floor(file.lastModified / 1000),
    })
  );

export const readFile = (adb, item, onProgress) =>
  withSync(adb, (sync) =>
    streamToBlob(sync.read(item.path), (received) =>
      onProgress?.(item.size ? received / item.size : 1)
    )
  );

/** These tools print nothing when they succeed. */
async function runQuiet(adb, command) {
  const output = (await shell(adb, `${command} 2>&1`)).trim();
  if (output) throw new Error(output);
}

export const deleteItem = (adb, path) => runQuiet(adb, `rm -rf ${quote(path)}`);

export const createFolder = (adb, path) => runQuiet(adb, `mkdir ${quote(path)}`);

export const renameItem = (adb, from, to) => runQuiet(adb, `mv -n ${quote(from)} ${quote(to)}`);
