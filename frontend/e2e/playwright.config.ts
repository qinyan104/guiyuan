import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './specs',
  // 这些用例需要独立配置/服务编排，分别由 person-photos.config.ts、backup-restore.config.ts 与 desktop-offline.config.ts 运行。
  testIgnore: ['person-photos*.spec.ts', 'backup-restore.spec.ts', 'desktop-offline.spec.ts'],
  globalSetup: './global-setup.ts',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: process.env.CI ? 'github' : 'list',
  timeout: 30_000,
  expect: {
    timeout: 10_000,
  },
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:5173',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
})
