import { describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { useCanvasNavigation } from './useCanvasNavigation'
import type { PublicationData, PublicationLayout } from '../../types/family'
import type { SpatialIndex } from './canvasSpatialIndex'

function createNavigationHarness() {
  const viewportEl = document.createElement('div')
  viewportEl.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
  Object.defineProperty(viewportEl, 'clientWidth', { value: 800, configurable: true })
  Object.defineProperty(viewportEl, 'clientHeight', { value: 600, configurable: true })

  const viewportRef = ref<HTMLDivElement | null>(viewportEl)
  const onUpdateZoom = vi.fn()
  const onUpdatePanX = vi.fn()
  const onUpdatePanY = vi.fn()

  const layout = {
    width: 1000,
    height: 800,
    cards: [],
    lines: [],
    generationLabels: [],
    junctions: [],
  } as unknown as PublicationLayout

  const publication = {
    focusFamilyId: 'f-1',
    people: {},
    families: {},
  } as unknown as PublicationData

  const spatialIndex = {
    cardBuckets: new Map(),
    lineBuckets: new Map(),
    cellSize: 256,
  } as unknown as SpatialIndex

  const nav = useCanvasNavigation({
    viewportRef,
    canvasActive: computed(() => true),
    layout: () => layout,
    publication: () => publication,
    spatialIndex: () => spatialIndex,
    panX: () => 0,
    panY: () => 0,
    zoom: () => 1,
    applyLocalViewport: vi.fn(),
    refreshRenderWindow: vi.fn(() => false),
    resizeCanvasBacking: vi.fn(),
    scheduleCanvasDraw: vi.fn(),
    scheduleLazyTextureRefresh: vi.fn(),
    onSelectPerson: vi.fn(),
    onHoverPerson: vi.fn(),
    onUpdateZoom,
    onUpdatePanX,
    onUpdatePanY,
    onZoomInteractionStart: vi.fn(),
    settleZoomInteraction: vi.fn(),
  })

  return { nav, onUpdateZoom, onUpdatePanX, onUpdatePanY }
}

describe('useCanvasNavigation', () => {
  it('ignores 2-finger touchmove when pinchStartDist is 0 so zoom/pan never become NaN', () => {
    const { nav, onUpdateZoom } = createNavigationHarness()

    const moveEvent = {
      touches: [
        { clientX: 100, clientY: 100 },
        { clientX: 200, clientY: 100 },
      ],
      preventDefault: vi.fn(),
    } as unknown as TouchEvent

    nav.handleTouchMove(moveEvent)

    expect(onUpdateZoom).not.toHaveBeenCalled()
    expect(Number.isFinite(nav.localViewport.panX)).toBe(true)
    expect(Number.isFinite(nav.localViewport.panY)).toBe(true)
    expect(Number.isFinite(nav.localViewport.zoom)).toBe(true)
  })

  it('zooms cleanly on valid 2-finger pinch gesture', () => {
    const { nav, onUpdateZoom } = createNavigationHarness()

    const startEvent = {
      touches: [
        { clientX: 100, clientY: 100 },
        { clientX: 200, clientY: 100 },
      ],
    } as unknown as TouchEvent
    const moveEvent = {
      touches: [
        { clientX: 100, clientY: 100 },
        { clientX: 220, clientY: 100 },
      ],
      preventDefault: vi.fn(),
    } as unknown as TouchEvent

    nav.handleTouchStart(startEvent)
    nav.handleTouchMove(moveEvent)

    expect(onUpdateZoom).toHaveBeenCalledWith(1.2)
    expect(Number.isFinite(nav.localViewport.panX)).toBe(true)
    expect(Number.isFinite(nav.localViewport.panY)).toBe(true)
  })
})
