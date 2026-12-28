import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { defaultSettings, samplePublication } from '../../data/sampleFamily'
import type { PublicationData } from '../../types/family'
import { DRAFT_PACKAGE_VERSION } from '../../types/family'
import { fetchBinaryResource } from '../../api/http'
import {
  createDraftPackage,
  createPortablePublication,
  parseDraftJson,
  parseLocalDraftState,
  serializeDraftPackage,
  serializeLocalDraftState,
} from './draftPersistence'

// 草稿导出改用带鉴权的 http 客户端（裸 fetch 会 401），因此这里 mock 该客户端。
vi.mock('../../api/http', () => ({
  fetchBinaryResource: vi.fn(),
}))

describe('draft persistence', () => {
  const originalFileReader = globalThis.FileReader

  beforeEach(() => {
    class MockFileReader {
      result: string | null = null
      onloadend: (() => void) | null = null
      onerror: ((error: unknown) => void) | null = null

      readAsDataURL(blob: Blob) {
        blob
          .arrayBuffer()
          .then(buffer => {
            this.result = `data:${blob.type};base64,${Buffer.from(buffer).toString('base64')}`
            this.onloadend?.()
          })
          .catch(error => {
            this.onerror?.(error)
          })
      }
    }

    globalThis.FileReader = MockFileReader as typeof FileReader
  })

  afterEach(() => {
    globalThis.FileReader = originalFileReader
    vi.restoreAllMocks()
  })

  it('serializes and parses a draft package', () => {
    const draft = createDraftPackage(samplePublication, defaultSettings, '2026-04-17T00:00:00.000Z')
    const parsed = parseDraftJson(serializeDraftPackage(draft))

    expect(parsed).toEqual({
      ok: true,
      value: expect.objectContaining({
        version: DRAFT_PACKAGE_VERSION,
        savedAt: '2026-04-17T00:00:00.000Z',
        publication: expect.objectContaining({ focusFamilyId: samplePublication.focusFamilyId }),
        settings: expect.objectContaining({ paper: defaultSettings.paper }),
      }),
    })
  })

  it('rejects malformed JSON with a readable issue', () => {
    expect(parseDraftJson('{broken')).toEqual({
      ok: false,
      issues: [
        {
          code: 'invalid-json',
          path: 'json',
          message: 'JSON 格式错误，无法解析。',
        },
      ],
    })
  })

  it('preserves selected person for local draft state only when the person exists', () => {
    const state = serializeLocalDraftState(samplePublication, defaultSettings, 'p3', '2026-04-17T00:00:00.000Z')
    const parsed = parseLocalDraftState(state)

    expect(parsed).toEqual({
      ok: true,
      value: expect.objectContaining({
        selectedPersonId: 'p3',
      }),
    })
  })

  it('converts legacy uploads avatar urls to base64 when exporting a portable draft', async () => {
    const publication = structuredClone(samplePublication) as PublicationData
    publication.people.p1.avatarUrl = 'http://localhost:8080/uploads/legacy-person.png'

    vi.mocked(fetchBinaryResource).mockResolvedValue(new Blob(['legacy-image'], { type: 'image/png' }))

    const portablePublication = await createPortablePublication(publication)

    expect(fetchBinaryResource).toHaveBeenCalledWith('http://localhost:8080/uploads/legacy-person.png')
    expect(portablePublication.people.p1.avatarUrl).toMatch(/^data:.+;base64,.+$/)
  })

  it('fails the portable export instead of silently keeping an unusable photo url', async () => {
    const publication = structuredClone(samplePublication) as PublicationData
    publication.people.p1.avatarUrl = '/api/photos/42'

    vi.mocked(fetchBinaryResource).mockRejectedValue(new Error('401 Unauthorized'))

    await expect(createPortablePublication(publication)).rejects.toThrow(/照片无法内嵌/)
  })

  it('preserves embedded gallery photos and tags through draft package round trip', () => {
    const draft = createDraftPackage(samplePublication, defaultSettings, '2026-04-17T00:00:00.000Z')
    draft.galleryPhotos = [
      {
        title: '全家福',
        takenYear: 1998,
        takenDate: '1998-05',
        location: '福州',
        story: '老宅前',
        mimeType: 'image/png',
        dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
        tags: [{ personId: 'p1', personName: '张大明', posX: 0.25, posY: 0.5 }],
      },
    ]

    const parsed = parseDraftJson(serializeDraftPackage(draft))
    expect(parsed.ok).toBe(true)
    if (parsed.ok) {
      expect(parsed.value.galleryPhotos).toEqual(draft.galleryPhotos)
    }
  })

  it('rejects draft packages whose gallery photos are malformed', () => {
    const draft = createDraftPackage(samplePublication, defaultSettings, '2026-04-17T00:00:00.000Z')
    const raw = JSON.parse(serializeDraftPackage(draft)) as Record<string, unknown>
    raw.galleryPhotos = [{ title: '坏照片', dataUrl: 'not-a-data-url' }]

    const parsed = parseDraftJson(JSON.stringify(raw))
    expect(parsed.ok).toBe(false)
    if (!parsed.ok) {
      expect(parsed.issues.some(issue => issue.code === 'invalid-gallery')).toBe(true)
    }
  })
})
