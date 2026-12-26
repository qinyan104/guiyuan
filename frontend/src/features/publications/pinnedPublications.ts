import { ref } from 'vue'

const STORAGE_KEY = 'guiyuan:pinned-publications'

function readInitialPinned(): number[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return []
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((id): id is number => typeof id === 'number' && Number.isInteger(id) && id > 0)
  } catch {
    return []
  }
}

const pinnedIds = ref<number[]>(readInitialPinned())

function persistPinned(ids: number[]) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids))
  } catch {
    // 忽略隐私模式或存储配额异常
  }
}

export function usePinnedPublications() {
  function isPinned(id: number): boolean {
    return pinnedIds.value.includes(id)
  }

  function togglePin(id: number): boolean {
    const exists = pinnedIds.value.includes(id)
    const next = exists ? pinnedIds.value.filter(item => item !== id) : [id, ...pinnedIds.value]
    pinnedIds.value = next
    persistPinned(next)
    return !exists
  }

  function sortWithPinnedFirst<T extends { id: number }>(items: T[]): T[] {
    if (pinnedIds.value.length === 0) return items
    const pinRank = new Map<number, number>()
    pinnedIds.value.forEach((id, index) => {
      pinRank.set(id, index)
    })
    return [...items].sort((a, b) => {
      const rankA = pinRank.get(a.id)
      const rankB = pinRank.get(b.id)
      if (rankA !== undefined && rankB !== undefined) return rankA - rankB
      if (rankA !== undefined) return -1
      if (rankB !== undefined) return 1
      return 0
    })
  }

  return {
    pinnedIds,
    isPinned,
    togglePin,
    sortWithPinnedFirst,
  }
}
