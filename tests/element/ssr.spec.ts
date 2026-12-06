import { test, expect } from '@playwright/test';

test('importing the packages on a server defines nothing and does not throw', async () => {
  expect(typeof (globalThis as { HTMLElement?: unknown }).HTMLElement).toBe('undefined');
  const core = await import('../../packages/le-pli/src/index');
  const element = await import('../../packages/le-pli-element/src/index');
  expect(typeof core.createBook).toBe('function');
  expect(typeof element.LePliElement).toBe('function');
  expect(typeof element.define).toBe('function');
  expect(typeof (globalThis as { customElements?: unknown }).customElements).toBe('undefined');
});
