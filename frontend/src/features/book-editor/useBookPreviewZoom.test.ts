import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { BOOK_MAX_ZOOM, BOOK_MIN_ZOOM, useBookPreviewZoom, type BookZoomTarget } from './useBookPreviewZoom'
import type { GujiPaperSize } from './bookGujiHtmlExport'
import type { TypstPaperSize } from './bookTypstExport'

function createFakeFrame(width = 900, height = 700) {
  const listeners = new Map<string, EventListener>()
  const setProperty = vi.fn()
  const scrollTo = vi.fn()
  const frame = {
    clientWidth: width,
    clientHeight: height,
    contentDocument: {
      documentElement: { style: { setProperty } },
      querySelector: vi.fn(() => ({ offsetWidth: 794, offsetHeight: 1123 })),
    },
    contentWindow: {
      scrollX: 0,
      scrollY: 0,
      innerWidth: width,
      innerHeight: height,
      scrollTo,
      addEventListener: vi.fn((name: string, fn: EventListener) => listeners.set(name, fn)),
      removeEventListener: vi.fn((name: string) => listeners.delete(name)),
    },
  } as unknown as HTMLIFrameElement
  return { frame, setProperty, scrollTo, listeners }
}

describe('useBookPreviewZoom', () => {
  it('clamps zoom bounds, tracks separate modern/guji targets, and fits to stage', () => {
    const activeTarget = ref<BookZoomTarget | null>('modern')
    const modern = createFakeFrame()
    const guji = createFakeFrame()
    const modernFrame = ref<HTMLIFrameElement | null>(modern.frame)
    const gujiFrame = ref<HTMLIFrameElement | null>(guji.frame)
    const modernPaper = ref<TypstPaperSize>('a4')
    const gujiPaper = ref<GujiPaperSize>('a4')

    const zoom = useBookPreviewZoom({
      activeTarget,
      modernFrame,
      gujiFrame,
      modernPaper,
      gujiPaper,
    })

    expect(zoom.isZoomable.value).toBe(true)
    expect(zoom.activeZoomPercent.value).toBe('100%')

    zoom.zoomIn()
    expect(zoom.activeZoom.value).toBe(1.1)
    expect(modern.setProperty).toHaveBeenCalledWith('--page-zoom', '1.1')

    for (let i = 0; i < 30; i++) zoom.zoomIn()
    expect(zoom.activeZoom.value).toBe(BOOK_MAX_ZOOM)

    for (let i = 0; i < 40; i++) zoom.zoomOut()
    expect(zoom.activeZoom.value).toBe(BOOK_MIN_ZOOM)

    zoom.resetZoom()
    expect(zoom.activeZoom.value).toBe(1)

    zoom.fitToStage()
    expect(zoom.activeZoom.value).toBeGreaterThanOrEqual(BOOK_MIN_ZOOM)
    expect(zoom.activeZoom.value).toBeLessThanOrEqual(1.5)

    activeTarget.value = 'guji'
    expect(zoom.activeZoom.value).toBe(1)
    zoom.onGujiFrameLoad()
    expect(zoom.gujiReady.value).toBe(true)
    expect(guji.setProperty).toHaveBeenCalledWith('--leaf-zoom', '1')

    // Ctrl + keydown inside iframe triggers zoom
    const keydown = guji.listeners.get('keydown')
    expect(keydown).toBeDefined()
    keydown?.({ ctrlKey: true, key: '+', preventDefault: vi.fn() } as unknown as Event)
    expect(zoom.activeZoom.value).toBe(1.1)
    keydown?.({ ctrlKey: true, key: '0', preventDefault: vi.fn() } as unknown as Event)
    expect(zoom.activeZoom.value).toBe(1)
  })
})
