import { afterEach, describe, expect, it, vi } from 'vitest'
import { reactive, ref } from 'vue'
import http from './http'
import { bootstrapAuthSession, resetAuthBootstrapForTests } from './authSession'
import { clearSession, getAccessToken, setAccessToken } from './tokenStore'
import { buildPublicationMarkdown } from '../features/book-editor/bookPublicationExport'
import { getRasterExportSize } from '../features/export/publicationExport'
import { usePublicationPersistence } from '../composables/usePublicationPersistence'
import { layoutPublication } from '../lib/layout'
import * as publicationApi from '../api/publication'

type ResponseRejected = (error: unknown) => Promise<unknown>
type HttpWithInterceptors = {
  interceptors: {
    response: {
      handlers: Array<{ rejected: ResponseRejected }>
    }
  }
}

afterEach(() => {
  vi.restoreAllMocks()
  resetAuthBootstrapForTests()
  clearSession()
})

describe('Silent-failure regressions (frontend)', () => {
  it('configures an explicit request timeout on the shared http client', () => {
    expect(http.defaults.timeout).toBeGreaterThan(0)
  })

  it('rejects empty refresh tokens and clears session without storing empty string', async () => {
    setAccessToken('expired-token')

    vi.spyOn(http, 'post').mockResolvedValueOnce({
      status: 200,
      data: { code: 200, message: 'ok', data: { token: '' } },
    } as never)

    const rejected = (http as unknown as HttpWithInterceptors).interceptors.response.handlers[0].rejected
    await expect(
      rejected({
        response: { status: 401 },
        config: { url: '/publications', headers: {} },
      }),
    ).rejects.toBeDefined()

    expect(getAccessToken()).toBeNull()
  })

  it('deduplicates concurrent bootstrap refresh and 401 interceptor refresh into a single /auth/refresh request', async () => {
    let resolveRefresh!: (val: unknown) => void
    const postSpy = vi.spyOn(http, 'post').mockImplementation(
      () =>
        new Promise(resolve => {
          resolveRefresh = resolve
        }) as never,
    )
    const retrySpy = vi.fn().mockResolvedValue({ status: 200, data: { ok: true } })
    const origAdapter = http.defaults.adapter
    http.defaults.adapter = retrySpy

    try {
      const bootPromise = bootstrapAuthSession()
      const rejected = (http as unknown as HttpWithInterceptors).interceptors.response.handlers[0].rejected
      const api401Promise = rejected({
        response: { status: 401 },
        config: { url: '/publications', headers: {} },
      })

      expect(postSpy).toHaveBeenCalledTimes(1)

      resolveRefresh({
        status: 200,
        data: { code: 200, data: { token: 'fresh-token', username: 'alice', role: 'USER' } },
      })

      await expect(bootPromise).resolves.toBe(true)
      await expect(api401Promise).resolves.toMatchObject({ status: 200, data: { ok: true } })
      expect(getAccessToken()).toBe('fresh-token')
    } finally {
      http.defaults.adapter = origAdapter
    }
  })

  it('formats chineseNumber >= 10000 with proper units instead of dropping 万', () => {
    const md = buildPublicationMarkdown({
      title: '测试谱',
      focusFamilyId: 'f1',
      people: {
        p1: {
          id: 'p1',
          name: '彭祖',
          gender: 'male',
          age: '10000',
          birth: '',
          death: '',
          deceased: true,
          titleName: '',
          clan: '',
          note: '',
        },
      },
      families: {
        f1: { id: 'f1', adults: ['p1'], children: [], childRelations: {}, adultRelations: {} },
      },
      settings: {} as never,
    } as never)
    expect(md).toContain('一万')
  })

  it('throws on NaN raster export dimensions instead of propagating NaN', () => {
    expect(() =>
      getRasterExportSize({
        width: Number.NaN,
        height: 100,
        scale: 1,
      } as never),
    ).toThrow('导出画布尺寸或像素比无效')
  })

  it('ignores stale in-flight saveToServer completion after switching publications', async () => {
    let resolveOldSave!: (value: number) => void
    vi.spyOn(publicationApi, 'updatePublication').mockImplementation(
      () =>
        new Promise<number>(resolve => {
          resolveOldSave = resolve
        }) as never,
    )

    const serverPublicationId = ref<number | null>(101)
    const serverRevision = ref<number | null>(5)
    const publication = reactive({
      title: 'Pub A',
      people: { p1: { name: 'A' } },
      families: {},
      focusFamilyId: '',
      revision: 5,
    }) as never

    const persistence = usePublicationPersistence({
      publication,
      settings: reactive({}) as never,
      loading: ref(false),
      serverPublicationId,
      serverRevision,
      baselineReady: ref(true),
      feedback: {
        errorMessage: ref(''),
        setError: vi.fn(),
        clearError: vi.fn(),
        successMessage: ref(''),
        setSuccess: vi.fn(),
      } as never,
    })

    const inFlight = persistence.saveToServer()
    expect(persistence.syncStatus.value).toBe('syncing')

    // Switch to Pub B while Pub A save is still in-flight
    serverPublicationId.value = 202
    serverRevision.value = 1
    ;(publication as { revision: number }).revision = 1
    persistence.syncStatus.value = 'pending'

    resolveOldSave(6)
    await inFlight

    // Pub B's revision and syncStatus must remain untouched
    expect(serverRevision.value).toBe(1)
    expect((publication as { revision: number }).revision).toBe(1)
    expect(persistence.syncStatus.value).toBe('pending')
  })

  it('ignores stale in-flight saveToServer on A -> B -> A round-trip switch via resetForPublicationSwitch', async () => {
    let resolveFirstSave!: (value: number) => void
    vi.spyOn(publicationApi, 'updatePublication').mockImplementation(
      () =>
        new Promise<number>(resolve => {
          resolveFirstSave = resolve
        }) as never,
    )

    const serverPublicationId = ref<number | null>(101)
    const serverRevision = ref<number | null>(5)
    const publication = reactive({
      title: 'Pub A',
      people: { p1: { name: 'A' } },
      families: {},
      focusFamilyId: '',
      revision: 5,
    }) as never

    const persistence = usePublicationPersistence({
      publication,
      settings: reactive({}) as never,
      loading: ref(false),
      serverPublicationId,
      serverRevision,
      baselineReady: ref(true),
      feedback: {
        errorMessage: ref(''),
        setError: vi.fn(),
        clearError: vi.fn(),
        successMessage: ref(''),
        setSuccess: vi.fn(),
      } as never,
    })

    const inFlight = persistence.saveToServer()
    // Switch A -> B -> A while first save is still in-flight
    persistence.resetForPublicationSwitch()
    serverPublicationId.value = 202
    persistence.resetForPublicationSwitch()
    serverPublicationId.value = 101
    serverRevision.value = 8
    ;(publication as { revision: number }).revision = 8
    persistence.syncStatus.value = 'pending'

    resolveFirstSave(6)
    await inFlight

    expect(serverRevision.value).toBe(8)
    expect(persistence.syncStatus.value).toBe('pending')
  })

  it('layoutPublication sanitizes NaN settings and unknown paper presets without propagating NaN', () => {
    const result = layoutPublication(
      {
        title: '边界测试',
        focusFamilyId: 'f1',
        people: { p1: { id: 'p1', name: '甲', gender: 'male' } },
        families: { f1: { id: 'f1', adults: ['p1'], children: [] } },
      } as never,
      {
        paper: 'unknown-paper',
        layoutMode: 'modern',
        cardWidth: Number.NaN,
        generationGap: Number.NaN,
        siblingGap: -10,
        partnerGap: Number.NaN,
        paddingX: Number.NaN,
        paddingY: Number.NaN,
      } as never,
    )

    expect(Number.isFinite(result.width)).toBe(true)
    expect(Number.isFinite(result.height)).toBe(true)
    expect(Number.isFinite(result.pageCount)).toBe(true)
    expect(result.displayedPeople).toBe(1)
  })
})
