import { defineConfig, devices } from '@playwright/test';

// The shared config with ports of its own, to run beside another checkout: npx playwright test -c tests/foliate
const STAND = process.env.LE_PLI_STAND = 'http://127.0.0.1:5389'; // (read by the tests)

export default defineConfig({
  testDir: '.', fullyParallel: true, workers: 2, reporter: 'line', outputDir: '../../test-results/foliate',
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
  ],
  webServer: { command: 'npx vite -c vite.stand.config.ts --host 127.0.0.1 --port 5389 --strictPort', cwd: '../..', url: `${STAND}/epub-test.html`, reuseExistingServer: true },
});
