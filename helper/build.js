// Compiles AppDetails.java to src/assets/app-details.jar.
// Needs a JDK (JAVA_HOME) and the Android SDK (ANDROID_HOME) with a platform and build tools.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { ANDROID_HOME, JAVA_HOME } = process.env;
if (!ANDROID_HOME || !JAVA_HOME) {
  console.error('Set ANDROID_HOME and JAVA_HOME first.');
  process.exit(1);
}

const latest = (folder) =>
  readdirSync(join(ANDROID_HOME, folder))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .at(-1);
const java = (tool, args) =>
  execFileSync(join(JAVA_HOME, 'bin', tool), args, { stdio: 'inherit' });

const platform = join(ANDROID_HOME, 'platforms', latest('platforms'), 'android.jar');
const d8 = join(ANDROID_HOME, 'build-tools', latest('build-tools'), 'lib', 'd8.jar');
const output = join(import.meta.dirname, '../src/assets/app-details.jar');
const temp = mkdtempSync(join(tmpdir(), 'app-details-'));

try {
  java('javac', [
    '-Xlint:-options',
    ...['-source', '8', '-target', '8', '-classpath', platform, '-d', temp],
    join(import.meta.dirname, 'AppDetails.java'),
  ]);
  const classes = readdirSync(join(temp, 'tarsier')).map((name) => join(temp, 'tarsier', name));
  java('java', [
    ...['-cp', d8, 'com.android.tools.r8.D8', '--release', '--min-api', '24'],
    ...['--lib', platform, '--output', output, ...classes],
  ]);
  console.log(`Built ${output}`);
} finally {
  rmSync(temp, { recursive: true });
}
