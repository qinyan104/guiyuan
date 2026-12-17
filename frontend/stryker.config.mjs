// 前端变异测试（Stryker）：验证关键工具的单元测试能否“杀死”人为注入的缺陷。
// 运行：npx stryker run
// 报告：reports/mutation/index.html
export default {
  mutate: ['src/features/canvas/cardTextureCache.ts'],
  testRunner: 'vitest',
  vitest: {
    configFile: 'vitest.config.ts',
  },
  plugins: ['@stryker-mutator/vitest-runner'],
  reporters: ['html', 'clear-text', 'progress'],
  htmlReporter: { fileName: 'reports/mutation/index.html' },
  coverageAnalysis: 'all',
  thresholds: { high: 80, low: 25, break: 31 },
  concurrency: 2,
  tempDirName: '.stryker-tmp',
  cleanTempDir: 'always',
}
