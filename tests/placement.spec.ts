import { test, expect } from '@playwright/test';
import { computeRect } from '../packages/le-pli/src/capture/placement';

const sheet = { width: 600, height: 800 };

test('layout: matching size fills the sheet', () => {
  expect(computeRect({ width: 600.4, height: 799.6 }, sheet, 'layout')).toEqual({ fit: 'layout', rect: { x: 0, y: 0, width: 1, height: 1 } });
});
test('layout: mismatch falls back to none', () => {
  expect(computeRect({ width: 300, height: 400 }, sheet, 'layout')).toEqual({ fit: 'none', rect: { x: 0, y: 0, width: 0.5, height: 0.5 } });
});
test('none: align center', () => {
  expect(computeRect({ width: 300, height: 400 }, sheet, 'none', { x: 'center', y: 'center' }).rect).toEqual({ x: 0.25, y: 0.25, width: 0.5, height: 0.5 });
});
test('none: align end, overflow keeps real size', () => {
  expect(computeRect({ width: 900, height: 400 }, sheet, 'none', { x: 'end', y: 'end' }).rect).toEqual({ x: -0.5, y: 0.5, width: 1.5, height: 0.5 });
});
test('contain: narrow element is centred by default', () => {
  expect(computeRect({ width: 300, height: 800 }, sheet, 'contain').rect).toEqual({ x: 0.25, y: 0, width: 0.5, height: 1 });
});
test('contain: wide element is scaled down', () => {
  expect(computeRect({ width: 1200, height: 800 }, sheet, 'contain').rect).toEqual({ x: 0, y: 0.25, width: 1, height: 0.5 });
});
test('zero-size element gives an empty rect', () => {
  expect(computeRect({ width: 0, height: 0 }, sheet, 'contain').rect).toEqual({ x: 0, y: 0, width: 0, height: 0 });
});
