import { ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createStandalonePublicationSvg: vi.fn(),
  serializeSvg: vi.fn(() => '<svg></svg>'),
  uploadPhoto: vi.fn(async () => 1),
}))

vi.mock('../features/export/publicationExport', () => ({
  createPrintDocument: vi.fn(),
  createPrintLayoutPages: vi.fn(),
  createPrintPageSvg: vi.fn(),
  createStandalonePublicationSvg: mocks.createStandalonePublicationSvg,
  rasterizeSvgToPngBlob: vi.fn(),
  serializeSvg: mocks.serializeSvg,
}))

vi.mock('../features/export/shareHtmlExport', () => ({ generateShareHtml: vi.fn() }))

vi.mock('../api/photo', () => ({
  uploadPhoto: mocks.uploadPhoto,
  getPhotoUrl: (id: number) => `/api/photos/${id}`,
}))

import { useFileOperations } from './useFileOperations'

function createOperations() {
  const statusMessage = ref('')
  const errorMessage = ref('')
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const releaseExportLock = vi.fn()
  const publication = {
    title: '测试族谱',
    focusFamilyId: 'f1',
    people: { p1: { id: 'p1', name: '甲', gender: 'male' } },
    families: { f1: { id: 'f1', adults: ['p1'], children: [] } },
  }
  const layout = {
    width: 100,
    height: 100,
    cards: [{}],
    lines: [],
    displayedPeople: 1,
    generationCount: 1,
    pageCount: 1,
    paperPixelWidth: 100,
    paperPixelHeight: 100,
    titleAreaHeight: 0,
  }

  const operations = useFileOperations({
    pub: {
      publication,
      settings: { paper: 'A4' },
      selectedPersonId: ref('p1'),
      replaceReactiveObject: vi.fn(),
      getDefaultSelectedPersonId: vi.fn(() => 'p1'),
      layout: ref(layout),
    } as never,
    statusMessage,
    errorMessage,
    getErrorMessage: error => (error instanceof Error ? error.message : '导出失败'),
    initializeHistoryBaseline: vi.fn(),
    markHistory: vi.fn(),
    canvasRef: ref({
      prepareForExport: vi.fn(async () => undefined),
      releaseExportLock,
      getSvgElement: () => svg,
    }),
    layout: ref(layout) as never,
    serverPublicationId: ref(null),
  })

  return { operations, statusMessage, errorMessage, releaseExportLock }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.stubGlobal('URL', {
    createObjectURL: vi.fn(() => 'blob:test'),
    revokeObjectURL: vi.fn(),
  })
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.runOnlyPendingTimers()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('useFileOperations exports', () => {
  it('tracks export progress and ignores a concurrent export', async () => {
    let finish!: (svg: SVGSVGElement) => void
    mocks.createStandalonePublicationSvg.mockReturnValue(
      new Promise(resolve => {
        finish = resolve
      }),
    )
    const { operations } = createOperations()

    const first = operations.downloadSvg()
    await Promise.resolve()
    expect(operations.isExporting.value).toBe(true)

    const second = operations.downloadSvg()
    expect(mocks.createStandalonePublicationSvg).toHaveBeenCalledOnce()

    finish(document.createElementNS('http://www.w3.org/2000/svg', 'svg'))
    await Promise.all([first, second])
    expect(operations.isExporting.value).toBe(false)
  })

  it('aborts JSON import when an embedded avatar fails to upload', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    mocks.uploadPhoto.mockRejectedValueOnce(new Error('上传失败'))
    const statusMessage = ref('')
    const errorMessage = ref('')
    const replaceReactiveObject = vi.fn()
    const operations = useFileOperations({
      pub: {
        publication: { title: '现有族谱', focusFamilyId: 'f1', people: {}, families: {} },
        settings: { paper: 'A4' },
        selectedPersonId: ref(''),
        replaceReactiveObject,
        getDefaultSelectedPersonId: vi.fn(() => ''),
        layout: ref({ cards: [], width: 0, height: 0 }),
      } as never,
      statusMessage,
      errorMessage,
      getErrorMessage: error => (error instanceof Error ? error.message : '失败'),
      initializeHistoryBaseline: vi.fn(),
      markHistory: vi.fn(),
      canvasRef: ref(null),
      layout: ref({ cards: [], width: 0, height: 0 }) as never,
      serverPublicationId: ref(7),
    })

    const draft = {
      version: 1,
      savedAt: '2026-01-01T00:00:00.000Z',
      publication: {
        title: '导入族谱',
        subtitle: '',
        focusFamilyId: 'f1',
        people: { p1: { id: 'p1', name: '甲', gender: 'male', avatarUrl: 'data:image/png;base64,AAA' } },
        families: { f1: { id: 'f1', adults: ['p1'], children: [] } },
      },
      settings: { paper: 'A4' },
    }
    const file = new File([JSON.stringify(draft)], 'draft.json', { type: 'application/json' })
    const event = { target: { files: [file], value: 'x' } } as unknown as Event

    await operations.importDraftFromFileEvent(event)

    expect(replaceReactiveObject).not.toHaveBeenCalled()
    expect(errorMessage.value).toContain('导入已取消')
    expect(statusMessage.value).toBe('')
  })

  it('converts SVG preparation failures into user-visible export errors', async () => {
    mocks.createStandalonePublicationSvg.mockRejectedValue(new Error('图片嵌入失败'))
    const { operations, statusMessage, errorMessage, releaseExportLock } = createOperations()

    await expect(operations.downloadSvg()).resolves.toBeUndefined()

    expect(errorMessage.value).toBe('图片嵌入失败')
    expect(statusMessage.value).toBe('')
    expect(releaseExportLock).toHaveBeenCalledOnce()
    expect(operations.isExporting.value).toBe(false)
  })
})
