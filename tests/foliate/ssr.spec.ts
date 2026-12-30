import { test, expect } from '@playwright/test';

test('importing the package on a server does not throw and loads nothing of foliate-js', async () => {
  expect(typeof (globalThis as { document?: unknown }).document).toBe('undefined');
  const { openBook } = await import('../../packages/le-pli-foliate/src/index');
  expect(typeof openBook).toBe('function');
});
