import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { useLexiconStore } from './lexicon'

describe('lexicon store', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('defaults to standard plain lexicon', () => {
    const store = useLexiconStore()
    expect(store.currentLexiconId).toBe('standard')
    expect(store.lexicon.name).toBe('常规通用')
    expect(store.lexicon.dashboard.label).toBe('工作台')
    expect(store.lexicon.publications.label).toBe('我的族谱')
    expect(store.lexicon.users.label).toBe('用户管理')
    expect(store.lexicon.logs.label).toBe('操作日志')
  })

  it('keeps unified standard lexicon even if legacy setLexicon or storage is invoked', async () => {
    localStorage.setItem('genealogy-lexicon-theme', 'shrine')
    const store = useLexiconStore()
    expect(store.currentLexiconId).toBe('standard')
    expect(store.lexicon.name).toBe('常规通用')

    store.setLexicon('archive')
    await nextTick()
    expect(store.currentLexiconId).toBe('standard')
    expect(store.lexicon.dashboard.label).toBe('工作台')
    expect(store.lexicons).toHaveLength(1)
  })
})
