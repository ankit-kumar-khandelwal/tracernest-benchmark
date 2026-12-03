import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: '**/*.spec.mts',
  outputDir: '../.benchmark-tmp/browser-tests',
  reporter: 'list',
  workers: 2,
  use: { browserName: 'chromium', baseURL: process.env.PORTAL_TEST_URL ?? 'http://127.0.0.1:4193/', trace: 'retain-on-failure' },
});

