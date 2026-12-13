/**
 * 工作台同步状态词表。
 *
 * 界面与 E2E 断言共用同一份文案：改词表即同时改到用例，
 * 不会再出现「界面统一了措辞、9 分钟的 E2E 里才发现断言停在旧词」的漂移。
 */
export const SYNC_STATUS_LABELS = {
  saved: '已保存',
  pending: '待保存',
  syncing: '保存中…',
  error: '保存失败',
  conflict: '存在冲突',
} as const

export type SyncStatus = keyof typeof SYNC_STATUS_LABELS
