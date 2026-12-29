import { defineConfig, devices } from '@playwright/test';

const baseURL = 'http://127.0.0.1:5187';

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
    { command: 'npx vite --host 127.0.0.1 --port 5187 --strictPort', url: `${baseURL}/lab/fixture/page.css`, reuseExistingServer: true },
    // The stand has its own Vite config (and its local store plugin).
    { command: 'npx vite -c vite.stand.config.ts --host 127.0.0.1 --port 5189 --strictPort', url: 'http://127.0.0.1:5189/index.html', reuseExistingServer: true },
    // The website (site/), an Astro dev server.
    { command: 'npm run site:dev', url: 'http://127.0.0.1:5191/', reuseExistingServer: true, timeout: 120_000 },
  ],
});
