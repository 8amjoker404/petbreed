import { defineConfig, devices } from '@playwright/test';

process.env.PETLOV_API_ORIGIN = 'http://127.0.0.1:8078';
process.env.PETLOV_BROWSER_DATABASE_URL = 'mysql://petlov:petlov_dev_password@127.0.0.1:3306/petlov_browser';

const browserEnv = {
  ...process.env,
  PORT: '8078',
  DATABASE_URL: process.env.PETLOV_BROWSER_DATABASE_URL,
  REDIS_URL: 'redis://127.0.0.1:6380/1',
  PAYMENT_MODE: 'sandbox',
  LOCAL_UPLOAD_DIR: 'uploads/browser-test',
  CORS_ORIGIN: 'http://127.0.0.1:5178',
  APP_URL: 'http://127.0.0.1:5178',
  API_PUBLIC_URL: 'http://127.0.0.1:8078',
};

export default defineConfig({
  testDir: './e2e',
  timeout: 300000,
  expect: { timeout: 20000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  globalTeardown: './e2e/global-teardown.ts',
  use: {
    baseURL: 'http://127.0.0.1:5178',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'node scripts/prepare-browser-database.js && node server.js',
      cwd: '../backend',
      port: 8078,
      reuseExistingServer: !process.env.CI,
      timeout: 180000,
      env: browserEnv,
    },
    {
      command: 'npx vite --host 127.0.0.1 --port 5178 --strictPort',
      port: 5178,
      reuseExistingServer: !process.env.CI,
      timeout: 120000,
      env: {
        ...process.env,
        PETLOV_WEB_PORT: '5178',
        PETLOV_API_ORIGIN: 'http://127.0.0.1:8078',
      },
    },
  ],
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
  ],
});
