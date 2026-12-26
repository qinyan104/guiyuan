import { defineConfig } from '@playwright/test'

// 针对构建产物（dist）的冒烟配置：用 vite preview 起静态服务，验证发布后的
// 静态资源、前端路由与接口代理在真实构建下都正常，而不是只在 vite dev 下正常。
// 运行方式：先 npm run build，再 npm run test:e2e:preview。
// vite preview 未配置 preview.proxy 时会继承 vite.config.ts 的 server.proxy，
// 因此 /api 依旧转发到本地后端，无需额外代理配置。
export default defineConfig({
  testDir: './specs',
  // performance.spec.ts 只有在 E2E_PERF 设置时才真正执行，未设置时自动跳过。
  testMatch: ['smoke.spec.ts', 'performance.spec.ts'],
  globalSetup: './global-setup.ts',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: process.env.CI ? 'github' : 'list',
  timeout: 120_000,
  expect: {
    timeout: 15_000,
  },
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:4173',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run preview -- --host localhost --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
