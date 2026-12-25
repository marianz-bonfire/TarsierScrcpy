import { describe, expect, it } from 'vitest';
import { clientToNormalized } from '@/utils/coords';
import { fileKind } from '@/utils/files';
import { formatBytes, formatDuration, formatUptime, timestampedName } from '@/utils/format';

describe('clientToNormalized', () => {
  const rect = { left: 100, top: 50, width: 400, height: 400 };
  it('ignores letterbox bars', () => {
    // A 1:2 picture in a square box is 200 px wide, centred at x = 300.
    expect(clientToNormalized(200, 50, rect, 500, 1000)).toEqual({ x: 0, y: 0 });
    expect(clientToNormalized(300, 250, rect, 500, 1000)).toEqual({ x: 0.5, y: 0.5 });
    expect(clientToNormalized(400, 450, rect, 500, 1000)).toEqual({ x: 1, y: 1 });
  });
  it('clamps positions outside the picture', () => {
    expect(clientToNormalized(0, 0, rect, 500, 1000)).toEqual({ x: 0, y: 0 });
    expect(clientToNormalized(999, 999, rect, 500, 1000)).toEqual({ x: 1, y: 1 });
  });
});

describe('format', () => {
  it('formats sizes', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(5 * 1024 ** 3)).toBe('5.0 GB');
    expect(formatBytes(Number.NaN)).toBe('—');
  });
  it('formats durations', () => {
    expect(formatDuration(3725)).toBe('01:02:05');
    expect(formatUptime(90061)).toBe('1d 1h 1m');
    expect(formatUptime(30)).toBe('0m');
  });
  it('builds safe file names', () => {
    const date = new Date(2026, 0, 5, 9, 8, 7);
    expect(timestampedName('shot', 'Pixel 9/Pro', 'png', date)).toBe(
      'shot_Pixel_9_Pro_20260105_090807.png'
    );
  });
});

describe('fileKind', () => {
  it('uses the extension', () => {
    expect(fileKind('a.JPG')).toBe('image');
    expect(fileKind('b.tar.gz')).toBe('archive');
    expect(fileKind('README')).toBe('other');
    expect(fileKind('.zip')).toBe('other');
  });
});
