import { describe, expect, it } from 'vitest'
import { createStarterPublication, DEFAULT_PUBLICATION_SETTINGS } from '@guiyuan/core'
import { ensureStarterPublication, MemoryDataAdapter } from './indexedDbAdapter'

describe('MemoryDataAdapter (DataAdapter contract)', () => {
  it('bootstraps starter publication and supports full CRUD + cascade photo deletion', async () => {
    const adapter = new MemoryDataAdapter()
    const initial = await ensureStarterPublication(adapter)
    expect(initial).toHaveLength(1)

    const loaded = await adapter.loadPublication(initial[0].id)
    expect(loaded.revision).toBe(1)

    const updatedPub = { ...loaded.publication, title: '修订后的张氏家谱' }
    const saved = await adapter.savePublication(loaded.id, updatedPub, DEFAULT_PUBLICATION_SETTINGS)
    expect(saved.revision).toBe(2)

    const photo = await adapter.addPhoto({
      publicationId: loaded.id,
      title: '春节全家福',
      mimeType: 'image/png',
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      personIds: Object.keys(loaded.publication.people).slice(0, 1),
    })
    expect((await adapter.listPhotos(loaded.id)).map(p => p.id)).toEqual([photo.id])

    const second = await adapter.createPublication({
      title: '第二部族谱',
      publication: createStarterPublication('第二部族谱'),
      settings: DEFAULT_PUBLICATION_SETTINGS,
    })
    expect(await adapter.listPublications()).toHaveLength(2)

    await adapter.deletePublication(loaded.id)
    expect(await adapter.listPhotos(loaded.id)).toEqual([])
    expect((await adapter.listPublications()).map(p => p.id)).toEqual([second.id])
  })
})
