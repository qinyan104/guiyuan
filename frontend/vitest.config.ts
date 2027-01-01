import { existsSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import { shareViewerWatch } from './share-viewer/watchPlugin'

function resolveCoreEntry(): string {
  const direct = fileURLToPath(new URL('../packages/core/src/index.ts', import.meta.url))
  if (existsSync(direct)) return direct
  // Fallback when running inside Stryker sandbox (.stryker-tmp/sandbox-*)
  return fileURLToPath(new URL('../../../packages/core/src/index.ts', import.meta.url))
}

export default defineConfig({
  plugins: [vue(), shareViewerWatch()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@guiyuan/core': resolveCoreEntry(),
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
    setupFiles: ['src/test-setup.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'lcov'],
      reportsDirectory: 'coverage',
      include: ['src/**/*.{ts,vue}'],
      exclude: [
        'src/**/*.test.ts',
        'src/test-setup.ts',
        'src/**/*.d.ts',
        'src/types/**',
        'src/data/**',
        'src/main.ts',
      ],
      thresholds: {
        // vitest 5 的 @vitest/coverage-v8 换了统计口径（同一批 845 个用例，语句总数 36922 → 16574，
        // 分支总数 7511 → 13501），与 vitest 3 的旧数字不可比。
        // 以 2027-01-01 实测基线（stmt 63.87% / branch 56.35% / func 57.05% / line 65.75%）下调约 1.5pt 作为回归门禁：
        // 覆盖率只允许升，不允许降。真正提高门槛时请同步更新这里的数字。
        statements: 62,
        branches: 55,
        functions: 55,
        lines: 64,
      },
    },
  },
})
