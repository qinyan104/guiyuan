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
  // break 35：当前被检变异得分 37.18（covered 100%）；留约 2 分余量，防止测试断言退化后门禁静默变绿
  thresholds: { high: 80, low: 25, break: 35 },
  concurrency: 2,
  tempDirName: '.stryker-tmp',
  cleanTempDir: 'always',
}
