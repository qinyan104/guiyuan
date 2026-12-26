import type { DataAdapter } from '@guiyuan/core'
import { IndexedDbDataAdapter, MemoryDataAdapter } from './indexedDbAdapter'
import { TauriSqliteDataAdapter } from './tauriSqliteAdapter'

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

export function createDesktopAdapter(): DataAdapter {
  if (isTauriRuntime()) {
    return new TauriSqliteDataAdapter()
  }
  if (typeof indexedDB !== 'undefined') {
    return new IndexedDbDataAdapter()
  }
  return new MemoryDataAdapter()
}
