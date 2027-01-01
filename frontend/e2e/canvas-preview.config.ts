import { defineConfig } from '@playwright/test'

// 完全模拟服务，不启动后端，也不访问真实资料。
// 通过 npm run test:e2e:canvas 运行；默认 e2e 配置会忽略这些用例。
export default defineConfig({
  testDir: './specs',
  testMatch: 'canvas-preview*.spec.ts',
  use: {
    baseURL: 'http://localhost:5179',
    viewport: { width: 1440, height: 900 },
    ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}),
  },
  webServer: {
    command: 'npm run dev -- --host localhost --port 5179 --strictPort --bypass-lock',
    url: 'http://localhost:5179',
    reuseExistingServer: false,
  },
})
