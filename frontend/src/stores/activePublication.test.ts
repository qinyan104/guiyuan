import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PublicationSummary } from '../api/publication'

const { listPublications } = vi.hoisted(() => ({
  listPublications: vi.fn(),
}))

vi.mock('../api/publication', () => ({
  listPublications,
}))

import { useActivePublicationStore } from './activePublication'

function makePub(id: number, title: string): PublicationSummary {
  return {
    id,
    revision: 1,
    title,
    subtitle: '',
    accessRole: 'OWNER',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
  }
}

beforeEach(() => {
  setActivePinia(createPinia())
  localStorage.clear()
  listPublications.mockReset()
})

describe('useActivePublicationStore', () => {
  it('loads publications and defaults active publication to the first item', async () => {
    listPublications.mockResolvedValue([makePub(10, '陈氏宗谱'), makePub(20, '林氏宗谱')])
    const store = useActivePublicationStore()

    await store.loadPublications()

    expect(store.publications).toHaveLength(2)
    expect(store.activePublication?.id).toBe(10)
  })

  it('persists active publication selection and falls back when removed', () => {
    const store = useActivePublicationStore()
    store.syncPublications([makePub(10, '陈氏宗谱'), makePub(20, '林氏宗谱')])

    store.setActivePublication(20)
    expect(store.activePublication?.id).toBe(20)
    expect(localStorage.getItem('guiyuan:active-publication-id')).toBe('20')

    store.syncPublications([makePub(10, '陈氏宗谱')])
    expect(store.activePublication?.id).toBe(10)
    expect(localStorage.getItem('guiyuan:active-publication-id')).toBe('10')
  })
})
