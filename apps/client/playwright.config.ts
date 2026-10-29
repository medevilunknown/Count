import { defineConfig, devices } from '@playwright/test';

// Runs the real server, which also serves the built client, then drives independent browser contexts.
export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  fullyParallel: false,
  reporter: [['list'], ['json', { outputFile: 'test-results/e2e.json' }]],
  use: { baseURL: 'http://127.0.0.1:2599', trace: 'retain-on-failure' },
  webServer: {
    command: 'npm run start -w @count/server',
    cwd: '../..',
    env: { PORT: '2599', CLIENT_DIST: new URL('./dist', import.meta.url).pathname },
    url: 'http://127.0.0.1:2599/health',
    reuseExistingServer: false,
    timeout: 30_000,
  },
  projects: [
    { name: 'iphone', use: { ...devices['iPhone 13'], browserName: 'chromium' } },
    { name: 'pixel', use: { ...devices['Pixel 7'] } },
  ],
});
