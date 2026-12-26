require('dotenv').config();
const { defineConfig } = require('@playwright/test');
const { devices } = require('@playwright/test');

const testDatabaseUrl = process.env.TEST_DATABASE_URL
  || process.env.E2E_DATABASE_URL
  || 'postgresql://postgres:postgres@127.0.0.1:5432/selfup_test';
process.env.DATABASE_URL = testDatabaseUrl;

module.exports = defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    browserName: 'chromium',
    headless: true,
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
      : {},
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] }, testMatch: 'app.spec.js' },
    { name: 'android-chromium', use: { ...devices['Pixel 7'] }, testMatch: 'pwa.spec.js' },
    { name: 'iphone-webkit', use: { ...devices['iPhone 13'] }, testMatch: 'pwa.spec.js' },
  ],
  webServer: {
    command: 'node server.js',
    url: 'http://127.0.0.1:4173/api/health/live',
    reuseExistingServer: !process.env.CI,
    timeout: 30000,
    env: {
      ...process.env,
      PORT: '4173',
      TRUST_PROXY: '1',
      JWT_SECRET: process.env.JWT_SECRET || 'playwright-test-secret-with-at-least-32-characters',
      DATABASE_URL: testDatabaseUrl,
      DATABASE_SSL_MODE: 'disable',
    },
  },
});
