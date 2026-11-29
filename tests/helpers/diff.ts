import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

/** Share of visibly different pixels (pixelmatch, threshold 0.1); Infinity when the sizes differ. */
export function diffRatio(actualPng: Buffer, expectedPng: Buffer): number {
  const a = PNG.sync.read(actualPng), e = PNG.sync.read(expectedPng);
  if (a.width !== e.width || a.height !== e.height) return Infinity;
  return pixelmatch(a.data, e.data, undefined, a.width, a.height, { threshold: 0.1 }) / (a.width * a.height);
}

export const fromDataUrl = (url: string): Buffer => Buffer.from(url.split(',')[1], 'base64');

/** Allowed difference for the foreignObject path, per browser (see the design doc). */
export const foLimit = (browserName: string): number => (browserName === 'webkit' ? 0.005 : 0.0005);
