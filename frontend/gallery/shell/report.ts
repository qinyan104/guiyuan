import { ref } from 'vue'

/**
 * 展台挂载台账（**非响应式数据 + 合并通知**）。
 *
 * 之前这里用 reactive(Map)：每挂一格就写一次 → App 的统计重算 → 所有卡片重渲染
 * → 子组件收到新的 props 对象 → 探针的 deep watch 再记录一次 → 再触发统计……
 * 只要有一张卡挂上，整页就进入持续重渲染。实测证据：
 *   无卡片挂载时，空闲 3 秒脚本耗时 0ms；
 *   滚动挂载开始后，6 屏滚动 60 秒都收敛不了。
 *
 * 现在：普通 Map 存数据，只有「状态真的变了」才 bump 一个版本号交给 UI，
 * 且用 rAF 合并，一帧最多通知一次。
 */
export interface ProbeStatus {
  key: string
  id: string
  state: 'pending' | 'ok' | 'error' | 'skipped'
  error?: string
  at?: number
}

const statuses = new Map<string, ProbeStatus>()

/** UI 只依赖这个版本号；数据本身不进响应式系统 */
export const reportVersion = ref(0)

let flushScheduled = false

function scheduleFlush(): void {
  if (flushScheduled) return
  flushScheduled = true
  const flush = () => {
    flushScheduled = false
    reportVersion.value += 1
    publishReport()
  }
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(flush)
  else setTimeout(flush, 16)
}

export function recordProbe(key: string, id: string, state: ProbeStatus['state'], error?: string): void {
  const prev = statuses.get(key)
  // 幂等：同样的状态不重复写，杜绝「记录 → 渲染 → 再记录」的回路
  if (prev && prev.state === state && prev.error === error) return
  statuses.set(key, { key, id, state, error, at: Date.now() })
  scheduleFlush()
}

export function publishReport(): void {
  const items = [...statuses.values()]
  if (typeof window !== 'undefined') {
    window.__GALLERY_REPORT__ = {
      total: items.length,
      ok: items.filter(i => i.state === 'ok').length,
      error: items.filter(i => i.state === 'error').length,
      skipped: items.filter(i => i.state === 'skipped').length,
      items,
    }
  }
}

export function statusOf(id: string): ProbeStatus | undefined {
  for (const status of statuses.values()) {
    if (status.id === id) return status
  }
  return undefined
}

export function summarize(): { mounted: number; ok: number; error: number } {
  const items = [...statuses.values()]
  return {
    mounted: items.length,
    ok: items.filter(i => i.state === 'ok').length,
    error: items.filter(i => i.state === 'error').length,
  }
}

export function resetProbes(): void {
  statuses.clear()
  scheduleFlush()
}

declare global {
  interface Window {
    __GALLERY_REPORT__?: {
      total: number
      ok: number
      error: number
      skipped: number
      items: ProbeStatus[]
    }
  }
}
