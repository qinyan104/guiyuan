import type { ComputedRef, Ref } from 'vue'
import type { PositionedCard, PublicationData, PublicationLayout, PublicationSettings } from '../../types/family'
import { drawCardCanvasPlaceholders } from './cardCanvasPlaceholder'
import { type CanvasColors, DEFAULT_CANVAS_COLORS, readCanvasColors } from './canvas2dColors'
import { collectSpatialIndexes, queryLinesInBounds, type SpatialIndex } from './canvasSpatialIndex'
import type { CardTexture } from './cardTextureCache'
import type { LocalViewport } from './useCanvasNavigation'

export interface CanvasViewBounds {
  viewLeft: number
  viewRight: number
  viewTop: number
  viewBottom: number
}

export interface CanvasRendererOptions {
  canvasRef: Ref<HTMLCanvasElement | null>
  canvasOverlayRef: Ref<HTMLDivElement | null>
  viewportRef: Ref<HTMLDivElement | null>
  canvasActive: ComputedRef<boolean>
  isLazyCanvas: ComputedRef<boolean>
  viewportWidth: Ref<number>
  viewportHeight: Ref<number>
  localViewport: LocalViewport
  spatialIndex: () => SpatialIndex
  layout: () => PublicationLayout
  publication: () => PublicationData
  settings: () => PublicationSettings
  hoveredPersonId: () => string | null | undefined
  activeOverlayPersonIds: () => Set<string>
  cardByPersonId: () => Map<string, PositionedCard>
  getTexture: (personId: string) => CardTexture | undefined
  requestVisibleCanvasTextures: (viewLeft: number, viewRight: number, viewTop: number, viewBottom: number) => void
}

export function useCanvasRenderer(options: CanvasRendererOptions) {
  const { canvasRef, canvasOverlayRef, viewportRef, canvasActive, isLazyCanvas } = options

  let canvasRafId: number | null = null
  let canvasColors: CanvasColors = DEFAULT_CANVAS_COLORS

  function getCanvasViewBounds(): CanvasViewBounds {
    const { panX, panY, zoom } = options.localViewport
    const width = Math.max(1, options.viewportWidth.value)
    const height = Math.max(1, options.viewportHeight.value)
    const layout = options.layout()
    const viewLeft = layout.width / 2 - (width / 2 + panX) / zoom
    const viewTop = layout.height / 2 - (height / 2 + panY) / zoom
    return {
      viewLeft,
      viewRight: viewLeft + width / zoom,
      viewTop,
      viewBottom: viewTop + height / zoom,
    }
  }

  function updateCanvasOverlayViewBox() {
    const container = canvasOverlayRef.value
    if (!container) return
    const { panX, panY, zoom } = options.localViewport
    const width = Math.max(1, options.viewportWidth.value)
    const height = Math.max(1, options.viewportHeight.value)
    const layout = options.layout()
    const offsetX = width / 2 + panX - (layout.width / 2) * zoom
    const offsetY = height / 2 + panY - (layout.height / 2) * zoom
    const cards = options.cardByPersonId()
    for (const child of Array.from(container.children)) {
      if (!(child instanceof HTMLElement)) continue
      const personId = child.dataset.overlayPersonId
      const card = personId ? cards.get(personId) : undefined
      if (!card) continue
      const x = offsetX + card.x * zoom
      const y = offsetY + card.y * zoom
      child.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`
    }
  }

  function scheduleCanvasDraw() {
    if (!canvasActive.value || canvasRafId !== null) return
    canvasRafId = requestAnimationFrame(drawCanvas)
  }

  function updateCanvasColors(styles: CSSStyleDeclaration) {
    canvasColors = readCanvasColors(styles, options.settings())
  }

  function resizeCanvasBacking() {
    const canvas = canvasRef.value
    if (!canvas) return
    const width = Math.max(1, options.viewportWidth.value)
    const height = Math.max(1, options.viewportHeight.value)
    const dpr = Math.min(window.devicePixelRatio || 1, 3)
    const pixelWidth = Math.max(1, Math.round(width * dpr))
    const pixelHeight = Math.max(1, Math.round(height * dpr))
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth
      canvas.height = pixelHeight
    }
    canvas.style.width = `${width}px`
    canvas.style.height = `${height}px`
    const viewport = viewportRef.value
    if (viewport) updateCanvasColors(getComputedStyle(viewport))
    updateCanvasOverlayViewBox()
    scheduleCanvasDraw()
  }

  function drawCanvasLines(ctx: CanvasRenderingContext2D) {
    const layout = options.layout()
    let lines = layout.lines
    if (lines.length > 400) {
      const view = getCanvasViewBounds()
      // Lines are indexed by bounding box, so culling keeps per-frame work proportional to
      // what is on screen instead of the whole tree.
      lines = queryLinesInBounds(options.spatialIndex(), layout.lines, {
        left: view.viewLeft,
        right: view.viewRight,
        top: view.viewTop,
        bottom: view.viewBottom,
      })
    }
    const regular: Array<(typeof layout.lines)[number]> = []
    const spousal: Array<(typeof layout.lines)[number]> = []
    for (const line of lines) {
      if (line.type === 'spousal') spousal.push(line)
      else regular.push(line)
    }
    ctx.strokeStyle = canvasColors.lineColor
    ctx.lineJoin = 'miter'
    if (regular.length > 0) {
      ctx.beginPath()
      ctx.lineWidth = 2.6
      ctx.lineCap = 'round'
      for (const line of regular) {
        ctx.moveTo(line.x1, line.y1)
        ctx.lineTo(line.x2, line.y2)
      }
      ctx.stroke()
    }
    if (spousal.length > 0) {
      ctx.beginPath()
      ctx.lineWidth = 2.2
      ctx.lineCap = 'butt'
      for (const line of spousal) {
        ctx.moveTo(line.x1, line.y1)
        ctx.lineTo(line.x2, line.y2)
      }
      ctx.stroke()
    }
  }

  function drawCanvas() {
    canvasRafId = null
    if (!canvasActive.value || !canvasRef.value) return
    const ctx = canvasRef.value.getContext('2d')
    if (!ctx) return
    const layout = options.layout()
    const width = Math.max(1, options.viewportWidth.value)
    const height = Math.max(1, options.viewportHeight.value)
    const { panX, panY, zoom } = options.localViewport
    const dpr = canvasRef.value.width / width
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.save()
    ctx.translate(width / 2 + panX, height / 2 + panY)
    ctx.scale(zoom, zoom)
    ctx.translate(-layout.width / 2, -layout.height / 2)
    drawCanvasLines(ctx)
    const overlayIds = options.activeOverlayPersonIds()
    const dimOthers = Boolean(options.hoveredPersonId())
    const viewLeft = layout.width / 2 - (width / 2 + panX) / zoom
    const viewTop = layout.height / 2 - (height / 2 + panY) / zoom
    const viewRight = viewLeft + width / zoom
    const viewBottom = viewTop + height / zoom
    options.requestVisibleCanvasTextures(viewLeft, viewRight, viewTop, viewBottom)
    const placeholderItems: Parameters<typeof drawCardCanvasPlaceholders>[1] = []
    const visibleIndexes = collectSpatialIndexes(options.spatialIndex().cards, viewLeft, viewRight, viewTop, viewBottom)
    for (const index of visibleIndexes) {
      const card = layout.cards[index]
      if (overlayIds.has(card.personId)) continue
      const texture = options.getTexture(card.personId)
      if (!texture) {
        if (isLazyCanvas.value) {
          if (
            card.x + card.width >= viewLeft &&
            card.x <= viewRight &&
            card.y + card.height >= viewTop &&
            card.y <= viewBottom
          ) {
            placeholderItems.push({ card, name: options.publication().people[card.personId]?.name })
          }
        }
        continue
      }
      if (
        texture.x + texture.width < viewLeft ||
        texture.x > viewRight ||
        texture.y + texture.height < viewTop ||
        texture.y > viewBottom
      ) {
        continue
      }
      ctx.globalAlpha = dimOthers ? 0.7 : 1
      ctx.drawImage(texture.image, texture.x, texture.y, texture.width, texture.height)
    }
    ctx.globalAlpha = 1
    ctx.restore()
    if (placeholderItems.length > 0) {
      ctx.save()
      ctx.translate(width / 2 + panX, height / 2 + panY)
      ctx.scale(zoom, zoom)
      ctx.translate(-layout.width / 2, -layout.height / 2)
      drawCardCanvasPlaceholders(ctx, placeholderItems, options.settings(), {
        panelFill: canvasColors.cardPanelFill,
        panelStroke: canvasColors.cardPanelStroke,
        backgroundFill: canvasColors.backgroundFill,
        cardNameColor: canvasColors.cardNameColor,
        compactNameColor: canvasColors.compactNameColor,
        compactLineColor: canvasColors.compactLineColor,
        fontFamily: canvasColors.fontFamily,
      })
      ctx.restore()
    }
  }

  function dispose() {
    if (canvasRafId !== null) {
      cancelAnimationFrame(canvasRafId)
      canvasRafId = null
    }
  }

  return {
    getCanvasViewBounds,
    updateCanvasOverlayViewBox,
    scheduleCanvasDraw,
    updateCanvasColors,
    resizeCanvasBacking,
    drawCanvas,
    dispose,
  }
}
