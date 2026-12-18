import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import { defaultSettings } from '../data/sampleFamily'
import type { PublicationData, PublicationLayout, PublicationSettings } from '../types/family'
import PublicationCanvas from './PublicationCanvas.vue'

const publication: PublicationData = {
  title: '测试族谱',
  subtitle: '',
  focusFamilyId: 'f1',
  people: {
    p1: { id: 'p1', name: '始祖', gender: 'male' },
    p2: { id: 'p2', name: '配偶', gender: 'female' },
  },
  families: {
    f1: { id: 'f1', adults: ['p1', 'p2'], children: [] },
  },
}

const layout: PublicationLayout = {
  width: 1000,
  height: 800,
  cards: [
    { personId: 'p2', x: 340, y: 40, width: 100, height: 120 },
    { personId: 'p1', x: 200, y: 40, width: 100, height: 120 },
  ],
  lines: [],
  displayedPeople: 2,
  generationCount: 1,
  pageCount: 1,
  paperPixelWidth: 1000,
  paperPixelHeight: 800,
  titleAreaHeight: 0,
}

function mountCanvas(settings: Partial<PublicationSettings> = {}) {
  return mount(PublicationCanvas, {
    props: {
      publication,
      settings: { ...defaultSettings, zoom: 0.5, ...settings },
      layout,
      selectedPersonId: 'p1',
      hoveredPersonId: null,
      panX: 0,
      panY: 0,
    },
    global: {
      stubs: {
        PersonCardSvg: true,
      },
    },
  })
}

function mountLargeCanvas(cardCount = 2001) {
  const people: PublicationData['people'] = {}
  const cards: PublicationLayout['cards'] = []
  for (let index = 0; index < cardCount; index += 1) {
    const personId = `p${index}`
    people[personId] = { id: personId, name: personId, gender: 'unknown' }
    cards.push({ personId, x: index * 200, y: 40, width: 160, height: 294 })
  }

  return mount(PublicationCanvas, {
    props: {
      publication: {
        title: '大族谱',
        subtitle: '',
        focusFamilyId: 'f1',
        people,
        families: { f1: { id: 'f1', adults: ['p0'], children: [] } },
      },
      settings: { ...defaultSettings, zoom: 1 },
      layout: {
        ...layout,
        width: 400_000,
        height: 20_000,
        cards,
        displayedPeople: cards.length,
      },
      selectedPersonId: 'p0',
      panX: 0,
      panY: 0,
    },
    global: {
      stubs: {
        PersonCardSvg: true,
      },
    },
  })
}

describe('PublicationCanvas', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1280)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(720)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('coalesces rapid wheel input and commits zoom after the gesture settles', async () => {
    const frames = new Map<number, FrameRequestCallback>()
    let nextFrameId = 0
    vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation(callback => {
      nextFrameId += 1
      frames.set(nextFrameId, callback)
      return nextFrameId
    })
    vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(frameId => {
      frames.delete(frameId)
    })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })

    const wrapper = mountCanvas({ zoom: 0.8 })
    const viewport = wrapper.get('.canvas-viewport').element as HTMLElement
    const rectSpy = vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 1280,
      bottom: 720,
      width: 1280,
      height: 720,
      toJSON: () => ({}),
    } as DOMRect)
    const initialTransform = wrapper.get('.canvas-camera').attributes('style')
    const initialPanEmits = wrapper.emitted('update:panX')?.length ?? 0
    const initialPanYEmits = wrapper.emitted('update:panY')?.length ?? 0

    for (let index = 0; index < 4; index += 1) {
      viewport.dispatchEvent(
        new WheelEvent('wheel', {
          deltaY: -80,
          clientX: 400,
          clientY: 300,
          bubbles: true,
          cancelable: true,
        }),
      )
    }

    expect(wrapper.emitted('update-zoom')).toBeUndefined()
    expect(wrapper.emitted('update:panX')?.length ?? 0).toBe(initialPanEmits)
    expect(rectSpy).toHaveBeenCalledTimes(1)

    const frame = [...frames.values()][0]
    frames.clear()
    frame?.(performance.now())

    expect(wrapper.emitted('update-zoom')).toBeUndefined()
    expect(wrapper.get('.canvas-camera').attributes('style')).not.toBe(initialTransform)
    const gridStyle = wrapper.get('.canvas-grid').attributes('style') ?? ''
    expect(gridStyle).toContain('background-position')
    expect(gridStyle).not.toContain('transform')

    vi.advanceTimersByTime(300)
    await nextTick()

    expect(wrapper.emitted('update-zoom')).toHaveLength(1)
    expect(wrapper.emitted('update-zoom')?.[0]?.[0] as number).toBeGreaterThan(0.8)
    expect(wrapper.emitted('update:panX')?.length).toBe(initialPanEmits + 1)
    expect(wrapper.emitted('update:panY')?.length).toBe(initialPanYEmits + 1)
  })

  it('anchors the camera at the center of the canvas viewport', () => {
    const wrapper = mountCanvas()

    expect(wrapper.get('.canvas-camera').attributes('style')).toContain('left: 50%')
    expect(wrapper.get('.canvas-camera').attributes('style')).toContain('top: 50%')
  })

  it('does not promote the camera into a pre-rasterized compositor layer on normal trees', () => {
    const wrapper = mountCanvas({ zoom: 0.8 })
    const cameraStyle = wrapper.get('.canvas-camera').attributes('style') ?? ''

    // A promoted camera layer is rasterized at CSS scale and stretched with zoom/DPR,
    // which blurs card text at many zoom levels.
    expect(cameraStyle).not.toContain('will-change')
  })

  it('centers reset view on the focus family root person across zoom levels', () => {
    const wrapper = mountCanvas({ zoom: 0.5 })

    ;(wrapper.vm as unknown as { resetView: () => void }).resetView()

    expect(wrapper.emitted('update:panX')?.at(-1)).toEqual([125])
    expect(wrapper.emitted('update:panY')?.at(-1)).toEqual([150])
  })

  it('uses lazy texture slots once the tree exceeds the eager threshold', async () => {
    const context = new Proxy(
      {},
      {
        get: () => () => undefined,
        set: () => true,
      },
    )
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(context as unknown as CanvasRenderingContext2D)
    const wrapper = mountLargeCanvas(151)
    await nextTick()

    expect(wrapper.get('.person-cards-source').element.children).toHaveLength(0)
    wrapper.unmount()
  })

  it('mounts all source cards for export when a large tree uses lazy canvas textures', async () => {
    const context = new Proxy(
      {},
      {
        get: () => () => undefined,
        set: () => true,
      },
    )
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(context as unknown as CanvasRenderingContext2D)
    const wrapper = mountLargeCanvas(301)
    await nextTick()

    expect(wrapper.get('.person-cards-source').element.children).toHaveLength(0)

    await (wrapper.vm as unknown as { prepareForExport: () => Promise<void> }).prepareForExport()

    expect(wrapper.get('.person-cards-source').element.children).toHaveLength(301)
    ;(wrapper.vm as unknown as { releaseExportLock: () => void }).releaseExportLock()
    wrapper.unmount()
  })

  it('keeps the live SVG surface viewport-sized for a 2,000-person tree', async () => {
    const wrapper = mountLargeCanvas()
    await nextTick()

    const svg = wrapper.get('.publication-svg')
    expect(Number(svg.attributes('width'))).toBeLessThanOrEqual(3840)
    expect(svg.attributes('viewBox')).not.toBe('0 0 400000 20000')
    expect(svg.attributes('style')).toContain('overflow: hidden')

    const cameraStyle = wrapper.get('.canvas-camera').attributes('style')
    expect(cameraStyle).not.toContain('will-change')
    expect(cameraStyle).not.toContain('translate3d')

    await (wrapper.vm as unknown as { prepareForExport: () => Promise<void> }).prepareForExport()
    expect(wrapper.get('.publication-svg').attributes('viewBox')).toBe('0 0 400000 20000')
    expect(Number(wrapper.get('.publication-svg').attributes('width'))).toBe(400_000)
    // 2000 人渲染在覆盖率插桩下明显变慢，单独放宽超时（其余用例保持默认 5s）。
  }, 20_000)
})
