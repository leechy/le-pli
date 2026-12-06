import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { PAPERS } from '../../packages/le-pli/src/paper/rod-model';
import { scenarios } from '../../stand/scenarios';
import { referenceRun, type Reference } from './reference';

// With the cone switched off and the edge always held, the model does what it did before the cone existed.
const NEUTRAL = { cone: 0, follow: 0, peel: 90 };
const FILE = path.resolve(import.meta.dirname, 'fixtures/rod-reference.json');

test('with the cone off and the edge always held, every old scenario plays exactly as before', () => {
  test.setTimeout(240000);
  if (process.env.UPDATE_REFERENCE) {
    const out: Record<string, Reference> = {};
    for (const name of Object.keys(scenarios)) for (const [paper, values] of Object.entries(PAPERS)) out[`${name}/${paper}`] = referenceRun(name, { ...values, ...NEUTRAL });
    fs.writeFileSync(FILE, JSON.stringify(out, null, 1) + '\n');
    return;
  }
  const reference = JSON.parse(fs.readFileSync(FILE, 'utf8')) as Record<string, Reference>;
  expect(Object.keys(reference).length).toBeGreaterThan(30);
  for (const [key, was] of Object.entries(reference)) {
    const [name, paper] = key.split('/');
    expect(referenceRun(name, { ...PAPERS[paper as keyof typeof PAPERS], ...NEUTRAL }), key).toEqual(was);
  }
});
