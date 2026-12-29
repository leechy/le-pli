import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

test('firebase.json has a stand target and a site target', () => {
  const cfg = JSON.parse(readFileSync('firebase.json', 'utf8'));
  const byTarget = Object.fromEntries(cfg.hosting.map((h: any) => [h.target, h.public]));
  expect(byTarget).toEqual({ stand: 'dist-stand', site: 'site/dist' });
  expect(cfg.firestore.rules).toBe('firestore.rules');
});

test('each deploy script deploys only its own target', () => {
  const scripts = JSON.parse(readFileSync('package.json', 'utf8')).scripts;
  expect(scripts['stand:deploy']).toContain('hosting:stand');
  expect(scripts['stand:deploy']).not.toContain('hosting:site');
  expect(scripts['site:deploy']).toContain('hosting:site');
  expect(scripts['site:deploy']).toContain('site:build');
});

test('the README says where the stand and the site live', () => {
  const readme = readFileSync('README.md', 'utf8');
  expect(readme).toMatch(/^## Hosting$/m);
  expect(readme).toContain('https://le-pli-dev.web.app');
  expect(readme).toContain('target:apply hosting stand le-pli-dev');
});
