import { defineConfig, devices } from '@playwright/test';

// Three servers: the laboratory pages, the stand, the website. LE_PLI_PORT moves all three (its value, +2 and +4), for a
// run beside another checkout's servers: those on the usual ports may be somebody else's, with other code.
const own = process.env.LE_PLI_PORT !== undefined, base = Number(process.env.LE_PLI_PORT ?? 5187);
const baseURL = `http://127.0.0.1:${base}`;
// (Read by the tests.)
const STAND = process.env.LE_PLI_STAND = `http://127.0.0.1:${base + 2}`, SITE = process.env.LE_PLI_SITE = `http://127.0.0.1:${base + 4}`;
// (Beside a server of this same checkout that is already running, as a preview may be.)
const beside = own ? ' --bypass-lock' : '';

export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  reporter: 'line',
  use: { baseURL },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: [
    { command: `npx vite --host 127.0.0.1 --port ${base} --strictPort${beside}`, url: `${baseURL}/lab/fixture/page.css`, reuseExistingServer: true },
    // The stand has its own Vite config (and its local store plugin).
    { command: `npx vite -c vite.stand.config.ts --host 127.0.0.1 --port ${base + 2} --strictPort${beside}`, url: `${STAND}/index.html`, reuseExistingServer: true },
    // The website (site/), an Astro dev server.
    own ? { command: `npx astro dev --host 127.0.0.1 --port ${base + 4}`, cwd: 'site', url: `${SITE}/`, reuseExistingServer: true, timeout: 120_000 }
      : { command: 'npm run site:dev', url: `${SITE}/`, reuseExistingServer: true, timeout: 120_000 },
  ],
});
