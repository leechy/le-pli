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
  webServer: { command: 'npx vite --host 127.0.0.1 --port 5187 --strictPort', url: `${baseURL}/lab/fixture/page.css`, reuseExistingServer: true },
});
