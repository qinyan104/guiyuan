import { createPinia, setActivePinia } from 'pinia'
import { beforeEach } from 'vitest'

function createMemoryStorage(): Storage {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    clear() {
      store.clear()
    },
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null
    },
    removeItem(key: string) {
      store.delete(key)
    },
    setItem(key: string, value: string) {
      store.set(key, String(value))
    },
  }
}

function ensureStorage(name: 'localStorage' | 'sessionStorage'): void {
  const current = globalThis[name] as Storage | undefined
  if (current && typeof current.clear === 'function' && typeof current.getItem === 'function') {
    return
  }
  const fallback = createMemoryStorage()
  Object.defineProperty(globalThis, name, {
    value: fallback,
    configurable: true,
    writable: true,
  })
  if (typeof window !== 'undefined') {
    Object.defineProperty(window, name, {
      value: fallback,
      configurable: true,
      writable: true,
    })
  }
}

ensureStorage('localStorage')
ensureStorage('sessionStorage')

if (typeof globalThis.ResizeObserver === 'undefined') {
  class ResizeObserverStub {
    observe() {
      /* noop */
    }
    unobserve() {
      /* noop */
    }
    disconnect() {
      /* noop */
    }
  }
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver
}

beforeEach(() => {
  setActivePinia(createPinia())
})
