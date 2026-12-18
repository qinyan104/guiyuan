<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { drawCardCanvasPlaceholders } from '../features/canvas/cardCanvasPlaceholder'
import {
  type CardTexture,
  CardTextureCache,
  type CardTextureRasterEnvironment,
  disposeCardTexture,
  prepareCardTextureEnvironment,
  rasterizeCardTexture,
  rasterizeCardTextures,
} from '../features/canvas/cardTextureCache'
import { calculateRevealPan, type RevealPersonOptions } from '../lib/canvasViewport'
import type { KinshipTerm } from '../lib/kinship'
import type { Person, PositionedCard, PublicationData, PublicationLayout, PublicationSettings } from '../types/family'
import PersonCardSvg from './PersonCardSvg.vue'

const props = defineProps<{
  publication: PublicationData
  settings: PublicationSettings
  layout: PublicationLayout
  selectedPersonId: string
  hoveredPersonId?: string | null
  relationshipToSelected?: KinshipTerm | null
  kinshipNotes?: Record<string, string> | null
  panX: number
  panY: number
}>()

const emit = defineEmits<{
  (event: 'select-person', personId: string): void
  (event: 'hover-person', personId: string | null): void
  (event: 'update-zoom', zoom: number): void
  (event: 'update:panX', x: number): void
  (event: 'update:panY', y: number): void
}>()

const svgRef = ref<SVGSVGElement | null>(null)
const viewportRef = ref<HTMLDivElement | null>(null)
const cameraRef = ref<HTMLDivElement | null>(null)
const stageRef = ref<HTMLDivElement | null>(null)
const gridRef = ref<HTMLDivElement | null>(null)
const canvasRef = ref<HTMLCanvasElement | null>(null)
const canvasOverlayRef = ref<HTMLDivElement | null>(null)
const sourceSvgRef = ref<SVGSVGElement | null>(null)
const isDragging = ref(false)
const isInertiaActive = ref(false)
const isZooming = ref(false)
const renderedZoom = ref(props.settings.zoom)
const viewportWidth = ref(typeof window === 'undefined' ? 1280 : window.innerWidth)
const viewportHeight = ref(typeof window === 'undefined' ? 720 : window.innerHeight)
const LARGE_TREE_THRESHOLD = 40
const CARD_CANVAS_EAGER_MAX_CARDS = 150
const CARD_CANVAS_MAX_CARDS = 50000
const TEXTURE_CACHE_MAX_ENTRIES = 1024
const LAZY_TEXTURE_REQUEST_BATCH = 24
const LAZY_TEXTURE_WORKER_BATCH = 1
const LAZY_PHOTO_WAIT_MS = 900
const LAZY_TEXTURE_QUEUE_LIMIT = 32
const LAZY_TEXTURE_RESUME_DELAY = 180

function detectCanvas2dSupport(): boolean {
  if (typeof document === 'undefined') return false
  try {
    return Boolean(document.createElement('canvas').getContext('2d'))
  } catch {
    return false
  }
}

const canvasSupported = ref(detectCanvas2dSupport())
const canvasReady = ref(false)
const renderAllForExport = ref(false)
const shouldUseCanvas = computed(
  () => canvasSupported.value && props.layout.cards.length > 0 && props.layout.cards.length <= CARD_CANVAS_MAX_CARDS,
)
const isLazyCanvas = computed(() => shouldUseCanvas.value && props.layout.cards.length > CARD_CANVAS_EAGER_MAX_CARDS)
const rasterSourceSlots = ref<Array<PositionedCard | null>>(
  Array.from({ length: LAZY_TEXTURE_QUEUE_LIMIT }, () => null),
)
const canvasActive = computed(() => shouldUseCanvas.value && canvasReady.value && !renderAllForExport.value)
const textureCache = new CardTextureCache(TEXTURE_CACHE_MAX_ENTRIES)
const textureSettingsKey = computed(() => {
  const settings: Record<string, unknown> = { ...props.settings }
  delete settings.zoom
  return JSON.stringify(settings)
})
const textureSettings = shallowRef(props.settings)
watch(
  textureSettingsKey,
  () => {
    textureSettings.value = props.settings
  },
  { immediate: true },
)
let textures = new Map<string, CardTexture>()
let textureGeneration = 0
let textureEpoch = 0
let textureRebuildTimer: ReturnType<typeof setTimeout> | null = null
let textureQueue: PositionedCard[] = []
let textureProcessingGeneration: number | null = null
let lazyTextureRefreshTimer: ReturnType<typeof setTimeout> | null = null
const pendingTextureIds = new Set<string>()
const staleTextureIds = new Set<string>()
const inFlightTextureGeneration = new Map<string, number>()
let lazyTextureEnvironment: CardTextureRasterEnvironment | null = null
let canvasRafId: number | null = null
let canvasLineColor = '#000000'
let canvasCardPanelFill = '#FFFFFF'
let canvasCardPanelStroke = 'rgba(0, 0, 0, 0.08)'
let canvasBackgroundFill = '#FFFFFF'
let canvasCardNameColor = '#1D1D1F'
let canvasCompactNameColor = '#1D1D1F'
let canvasCompactLineColor = '#9CA3AF'
let canvasFontFamily = '"Noto Serif SC", "Songti SC", serif'
const CARD_RENDER_BATCH_SIZE = 160
const CARD_SETTLE_BATCH_SIZE = 8
const SHADOW_RESTORE_BATCH_SIZE = 8
const SHADOW_MIN_ZOOM = 0.5
const textureShadowByZoom = computed(() => renderedZoom.value >= SHADOW_MIN_ZOOM)
const textureHasShadow = computed(() => textureShadowByZoom.value && props.settings.cardShadowOpacity > 0)
const renderedCardLimit = ref(Number.POSITIVE_INFINITY)
const shadowCardLimit = ref(Number.POSITIVE_INFINITY)
const renderPanX = ref(props.panX)
const renderPanY = ref(props.panY)
const renderZoom = ref(props.settings.zoom)
const isLargeTree = computed(() => props.layout.cards.length >= LARGE_TREE_THRESHOLD)
const shouldCull = computed(() => isLargeTree.value && !canvasActive.value && !renderAllForExport.value)
const SPATIAL_CELL_SIZE = 512

type SpatialBuckets = Map<string, number[]>

interface SpatialIndex {
  cards: SpatialBuckets
  lines: SpatialBuckets
}

function spatialCellKey(x: number, y: number): string {
  return `${x}:${y}`
}

function addSpatialItem(
  buckets: SpatialBuckets,
  index: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
) {
  const startX = Math.floor(minX / SPATIAL_CELL_SIZE)
  const endX = Math.floor(maxX / SPATIAL_CELL_SIZE)
  const startY = Math.floor(minY / SPATIAL_CELL_SIZE)
  const endY = Math.floor(maxY / SPATIAL_CELL_SIZE)

  for (let cellX = startX; cellX <= endX; cellX += 1) {
    for (let cellY = startY; cellY <= endY; cellY += 1) {
      const key = spatialCellKey(cellX, cellY)
      const bucket = buckets.get(key)
      if (bucket) bucket.push(index)
      else buckets.set(key, [index])
    }
  }
}

function collectSpatialIndexes(
  buckets: SpatialBuckets,
  left: number,
  right: number,
  top: number,
  bottom: number,
): number[] {
  const indexes = new Set<number>()
  const startX = Math.floor(left / SPATIAL_CELL_SIZE)
  const endX = Math.floor(right / SPATIAL_CELL_SIZE)
  const startY = Math.floor(top / SPATIAL_CELL_SIZE)
  const endY = Math.floor(bottom / SPATIAL_CELL_SIZE)

  for (let cellX = startX; cellX <= endX; cellX += 1) {
    for (let cellY = startY; cellY <= endY; cellY += 1) {
      for (const index of buckets.get(spatialCellKey(cellX, cellY)) ?? []) {
        indexes.add(index)
      }
    }
  }

  return [...indexes].sort((leftIndex, rightIndex) => leftIndex - rightIndex)
}

const spatialIndex = computed<SpatialIndex>(() => {
  const cards: SpatialBuckets = new Map()
  const lines: SpatialBuckets = new Map()

  props.layout.cards.forEach((card, index) => {
    addSpatialItem(cards, index, card.x, card.x + card.width, card.y, card.y + card.height)
  })
  props.layout.lines.forEach((line, index) => {
    addSpatialItem(
      lines,
      index,
      Math.min(line.x1, line.x2),
      Math.max(line.x1, line.x2),
      Math.min(line.y1, line.y2),
      Math.max(line.y1, line.y2),
    )
  })

  return { cards, lines }
})

function viewportOverscanX() {
  return Math.min(viewportWidth.value * 0.5, 640)
}

function viewportOverscanY() {
  return Math.min(viewportHeight.value * 0.5, 360)
}

const renderBounds = computed(() => {
  const zoom = Math.max(0.1, renderZoom.value)
  // Keep the initial SVG mount bounded for very large trees. A full viewport
  // of overscan on both sides can otherwise materialize thousands of cards at once.
  const overscanX = viewportOverscanX()
  const overscanY = viewportOverscanY()
  return {
    left: props.layout.width / 2 + (-viewportWidth.value / 2 - renderPanX.value - overscanX) / zoom,
    right: props.layout.width / 2 + (viewportWidth.value / 2 - renderPanX.value + overscanX) / zoom,
    top: props.layout.height / 2 + (-viewportHeight.value / 2 - renderPanY.value - overscanY) / zoom,
    bottom: props.layout.height / 2 + (viewportHeight.value / 2 - renderPanY.value + overscanY) / zoom,
  }
})
const svgViewport = computed(() => {
  if (!shouldCull.value) {
    return { left: 0, top: 0, width: props.layout.width, height: props.layout.height }
  }

  const bounds = renderBounds.value
  const left = Math.min(props.layout.width, Math.max(0, bounds.left))
  const top = Math.min(props.layout.height, Math.max(0, bounds.top))
  const right = Math.min(props.layout.width, Math.max(left, bounds.right))
  const bottom = Math.min(props.layout.height, Math.max(top, bounds.bottom))
  return { left, top, width: Math.max(1, right - left), height: Math.max(1, bottom - top) }
})
const svgStyle = computed(() => ({
  left: `${svgViewport.value.left * renderedZoom.value}px`,
  top: `${svgViewport.value.top * renderedZoom.value}px`,
  overflow: shouldCull.value ? 'hidden' : 'visible',
}))
const renderedCards = computed(() => {
  if (!shouldCull.value) return props.layout.cards
  return visibleCardsForCurrentWindow().slice(0, renderedCardLimit.value)
})

function visibleCardsForCurrentWindow() {
  const bounds = renderBounds.value
  return collectSpatialIndexes(spatialIndex.value.cards, bounds.left, bounds.right, bounds.top, bounds.bottom)
    .map(index => props.layout.cards[index])
    .filter(
      card =>
        card.x + card.width >= bounds.left &&
        card.x <= bounds.right &&
        card.y + card.height >= bounds.top &&
        card.y <= bounds.bottom,
    )
}
const renderedLines = computed(() => {
  if (!shouldCull.value) return props.layout.lines
  const bounds = renderBounds.value
  return collectSpatialIndexes(spatialIndex.value.lines, bounds.left, bounds.right, bounds.top, bounds.bottom)
    .map(index => props.layout.lines[index])
    .filter(
      line =>
        Math.max(line.x1, line.x2) >= bounds.left &&
        Math.min(line.x1, line.x2) <= bounds.right &&
        Math.max(line.y1, line.y2) >= bounds.top &&
        Math.min(line.y1, line.y2) <= bounds.bottom,
    )
})
const renderedLinePaths = computed(() => {
  const regular: string[] = []
  const spousal: string[] = []
  for (const line of renderedLines.value) {
    const segment = `M${line.x1} ${line.y1}L${line.x2} ${line.y2}`
    if (line.type === 'spousal') spousal.push(segment)
    else regular.push(segment)
  }
  return { regular: regular.join(''), spousal: spousal.join('') }
})
const isCanvasMoving = computed(() => isDragging.value || isInertiaActive.value || isZooming.value)

// Theme adaptation
const isSu = computed(() => false)
const isOu = computed(() => false)

const junctions = computed(() => {
  if (!isSu.value) return []
  const junctionPoints = new Set<string>()
  const endpoints = new Set<string>()

  const lines = props.layout.lines

  // Pass 1: collect shared endpoints
  for (const line of lines) {
    const p1 = `${line.x1},${line.y1}`
    const p2 = `${line.x2},${line.y2}`
    if (endpoints.has(p1)) junctionPoints.add(p1)
    if (endpoints.has(p2)) junctionPoints.add(p2)
    endpoints.add(p1)
    endpoints.add(p2)
  }

  // Pass 2: T-junction detection using spatial index (O(L) instead of O(L²))
  // Group axis-aligned lines by their fixed coordinate
  const verticalByX = new Map<number, { y1: number; y2: number }[]>()
  const horizontalByY = new Map<number, { x1: number; x2: number }[]>()

  for (const line of lines) {
    if (line.x1 === line.x2) {
      const yMin = Math.min(line.y1, line.y2)
      const yMax = Math.max(line.y1, line.y2)
      const arr = verticalByX.get(line.x1)
      if (arr) arr.push({ y1: yMin, y2: yMax })
      else verticalByX.set(line.x1, [{ y1: yMin, y2: yMax }])
    } else if (line.y1 === line.y2) {
      const xMin = Math.min(line.x1, line.x2)
      const xMax = Math.max(line.x1, line.x2)
      const arr = horizontalByY.get(line.y1)
      if (arr) arr.push({ x1: xMin, x2: xMax })
      else horizontalByY.set(line.y1, [{ x1: xMin, x2: xMax }])
    }
  }

  // Check each endpoint against perpendicular lines at that coordinate
  for (const line of lines) {
    const points = [
      { x: line.x1, y: line.y1 },
      { x: line.x2, y: line.y2 },
    ]
    for (const p of points) {
      const key = `${p.x},${p.y}`
      if (junctionPoints.has(key)) continue

      if (line.x1 === line.x2) {
        // Current line is vertical — check if point lies on any horizontal line at this y
        const horizontals = horizontalByY.get(p.y)
        if (horizontals) {
          for (const h of horizontals) {
            if (p.x > h.x1 && p.x < h.x2) {
              junctionPoints.add(key)
              break
            }
          }
        }
      } else if (line.y1 === line.y2) {
        // Current line is horizontal — check if point lies on any vertical line at this x
        const verticals = verticalByX.get(p.x)
        if (verticals) {
          for (const v of verticals) {
            if (p.y > v.y1 && p.y < v.y2) {
              junctionPoints.add(key)
              break
            }
          }
        }
      }
    }
  }

  return Array.from(junctionPoints).map(s => {
    const [x, y] = s.split(',').map(Number)
    return { x, y }
  })
})

function cameraTransform(x: number, y: number) {
  const translate = `calc(-50% + ${x}px), calc(-50% + ${y}px)`
  return isLargeTree.value ? `translate(${translate})` : `translate3d(${translate}, 0)`
}

let localPanX = props.panX
let localPanY = props.panY
let localZoom = props.settings.zoom

function refreshRenderWindow(force = false) {
  if (canvasActive.value) return false
  const overscanX = viewportOverscanX()
  const overscanY = viewportOverscanY()
  // 平移/缩放的延迟刷新阈值必须由同一份 overscan 推导，保证在已渲染窗口
  // 完全离开视口之前触发刷新（此前固定阈值在小视口或缩小到 0.67 以下时会露出空白）。
  const panThresholdX = Math.max(120, overscanX * 0.5)
  const panThresholdY = Math.max(90, overscanY * 0.5)
  const vw = Math.max(1, viewportWidth.value)
  const vh = Math.max(1, viewportHeight.value)
  const minZoomRatio = Math.max(vw / (vw + overscanX * 2), vh / (vh + overscanY * 2))
  const zoomRatio = localZoom / renderZoom.value
  if (
    !force &&
    Math.abs(localPanX - renderPanX.value) < panThresholdX &&
    Math.abs(localPanY - renderPanY.value) < panThresholdY &&
    zoomRatio > minZoomRatio &&
    zoomRatio < 1.5
  )
    return false

  renderPanX.value = localPanX
  renderPanY.value = localPanY
  renderZoom.value = localZoom
  return true
}

function applyLocalViewport() {
  if (canvasActive.value) {
    updateCanvasOverlayViewBox()
    if (gridRef.value) {
      gridRef.value.style.backgroundPosition = `calc(50% + ${localPanX}px) calc(50% + ${localPanY}px)`
    }
    scheduleLazyTextureRefresh()
    scheduleCanvasDraw()
    return
  }
  cameraRef.value?.style.setProperty('transform', cameraTransform(localPanX, localPanY))
  stageRef.value?.style.setProperty('transform', `scale(${localZoom / renderedZoom.value})`)
  if (gridRef.value) {
    gridRef.value.style.backgroundPosition = `calc(50% + ${localPanX}px) calc(50% + ${localPanY}px)`
  }
}

function commitViewport() {
  if (localPanX !== props.panX) emit('update:panX', localPanX)
  if (localPanY !== props.panY) emit('update:panY', localPanY)
}

function setPan(x: number, y: number, commit = false) {
  localPanX = x
  localPanY = y
  applyLocalViewport()
  refreshRenderWindow()
  if (commit) commitViewport()
}

let pendingSelectPersonId = ''
let dragStartX = 0
let dragStartY = 0
let panStartX = 0
let panStartY = 0
let resizeObserver: ResizeObserver | null = null
let renderBatchRafId: number | null = null
let shadowRafId: number | null = null
let zoomSettleToken = 0
let pinchStartDist = 0
let pinchStartZoom = 0
let lastMoveTime = 0
let lastMoveX = 0
let lastMoveY = 0
let velocityX = 0
let velocityY = 0
let inertiaRafId: number | null = null
let panRafId: number | null = null
let wheelRafId: number | null = null
let pendingWheelDeltaY = 0
let pendingWheelClientX = 0
let pendingWheelClientY = 0
let pendingMoveX = 0
let pendingMoveY = 0
let pendingMoveTime = 0
let viewportLeft = 0
let viewportTop = 0
let zoomIdleTimer: ReturnType<typeof setTimeout> | null = null
let pinchMidX = 0
let pinchMidY = 0
let hoveredCanvasPersonId: string | null = null
let themeObserver: MutationObserver | null = null
let sourceObserver: MutationObserver | null = null

function getTextureScale(): number {
  return Math.min(3, Math.max(2, (window.devicePixelRatio || 1) * 1.75))
}

function updateCanvasOverlayViewBox() {
  const container = canvasOverlayRef.value
  if (!container) return
  const width = Math.max(1, viewportWidth.value)
  const height = Math.max(1, viewportHeight.value)
  const offsetX = width / 2 + localPanX - (props.layout.width / 2) * localZoom
  const offsetY = height / 2 + localPanY - (props.layout.height / 2) * localZoom
  for (const child of Array.from(container.children)) {
    if (!(child instanceof HTMLElement)) continue
    const personId = child.dataset.overlayPersonId
    const card = personId ? cardByPersonId.value.get(personId) : undefined
    if (!card) continue
    const x = offsetX + card.x * localZoom
    const y = offsetY + card.y * localZoom
    child.style.transform = `translate(${x}px, ${y}px) scale(${localZoom})`
  }
}

function scheduleCanvasDraw() {
  if (!canvasActive.value || canvasRafId !== null) return
  canvasRafId = requestAnimationFrame(drawCanvas)
}

function readCanvasCssValue(styles: CSSStyleDeclaration, names: string[], fallback: string): string {
  for (const name of names) {
    const value = styles.getPropertyValue(name).trim()
    if (value) return value
  }
  return fallback
}

function updateCanvasColors(styles: CSSStyleDeclaration) {
  canvasLineColor = readCanvasCssValue(styles, ['--tree-line-color', '--color-tree-line'], '#000000')
  const themeDefaultFills = new Set(['#f3f1eb', '#ffffff'])
  const configuredPanelFill = props.settings.cardBackgroundColor?.trim()
  canvasCardPanelFill =
    configuredPanelFill && !themeDefaultFills.has(configuredPanelFill.toLowerCase())
      ? configuredPanelFill
      : readCanvasCssValue(styles, ['--card-panel-fill', '--color-card-fill'], '#FFFFFF')
  canvasCardPanelStroke = readCanvasCssValue(
    styles,
    ['--card-panel-stroke', '--color-card-stroke'],
    'rgba(0, 0, 0, 0.08)',
  )
  canvasBackgroundFill = readCanvasCssValue(styles, ['--bg-panel', '--color-card-fill'], '#FFFFFF')
  canvasCardNameColor = readCanvasCssValue(
    styles,
    ['--card-name-fill', '--color-neutral-10', '--color-foreground'],
    '#1D1D1F',
  )
  const configuredCompactName = props.settings.compactNameColor?.trim()
  canvasCompactNameColor =
    configuredCompactName && configuredCompactName.toLowerCase() !== '#1d1d1f'
      ? configuredCompactName
      : readCanvasCssValue(styles, ['--card-compact-name-fill', '--card-name-fill', '--color-neutral-10'], '#1D1D1F')
  const configuredCompactLine = props.settings.compactLineColor?.trim()
  canvasCompactLineColor =
    configuredCompactLine && configuredCompactLine.toLowerCase() !== '#c43a31' ? configuredCompactLine : '#B5A99A'
  canvasFontFamily = readCanvasCssValue(styles, ['--font-serif'], '"Noto Serif SC", "Songti SC", serif')
}

function resizeCanvasBacking() {
  const canvas = canvasRef.value
  if (!canvas) return
  const width = Math.max(1, viewportWidth.value)
  const height = Math.max(1, viewportHeight.value)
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
  let lines = props.layout.lines
  if (lines.length > 400) {
    const view = getCanvasViewBounds()
    // Lines are indexed by bounding box, so culling keeps per-frame work proportional to
    // what is on screen instead of the whole tree.
    lines = collectSpatialIndexes(
      spatialIndex.value.lines,
      view.viewLeft,
      view.viewRight,
      view.viewTop,
      view.viewBottom,
    )
      .map(index => props.layout.lines[index])
      .filter(
        line =>
          Math.max(line.x1, line.x2) >= view.viewLeft &&
          Math.min(line.x1, line.x2) <= view.viewRight &&
          Math.max(line.y1, line.y2) >= view.viewTop &&
          Math.min(line.y1, line.y2) <= view.viewBottom,
      )
  }
  const regular: Array<(typeof props.layout.lines)[number]> = []
  const spousal: Array<(typeof props.layout.lines)[number]> = []
  for (const line of lines) {
    if (line.type === 'spousal') spousal.push(line)
    else regular.push(line)
  }
  ctx.strokeStyle = canvasLineColor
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

function getCanvasViewBounds() {
  const width = Math.max(1, viewportWidth.value)
  const height = Math.max(1, viewportHeight.value)
  const viewLeft = props.layout.width / 2 - (width / 2 + localPanX) / localZoom
  const viewTop = props.layout.height / 2 - (height / 2 + localPanY) / localZoom
  return {
    viewLeft,
    viewRight: viewLeft + width / localZoom,
    viewTop,
    viewBottom: viewTop + height / localZoom,
  }
}

function isCardInCanvasView(card: PositionedCard, bounds: ReturnType<typeof getCanvasViewBounds>): boolean {
  return !(
    card.x + card.width < bounds.viewLeft ||
    card.x > bounds.viewRight ||
    card.y + card.height < bounds.viewTop ||
    card.y > bounds.viewBottom
  )
}

function pruneLazyTextures() {
  if (!isLazyCanvas.value) return
  if (textures.size <= TEXTURE_CACHE_MAX_ENTRIES && textureCache.size <= TEXTURE_CACHE_MAX_ENTRIES) return
  const bounds = getCanvasViewBounds()
  const protectedIds = new Set<string>()
  const visibleIndexes = collectSpatialIndexes(
    spatialIndex.value.cards,
    bounds.viewLeft,
    bounds.viewRight,
    bounds.viewTop,
    bounds.viewBottom,
  )
  for (const index of visibleIndexes) {
    const card = props.layout.cards[index]
    if (isCardInCanvasView(card, bounds)) protectedIds.add(card.personId)
  }
  // trim 现在严格保证不超过上限，即使可见卡片本身超过上限也会淘汰最旧纹理，缓存不再无界增长。
  for (const key of textureCache.trim(protectedIds)) {
    staleTextureIds.delete(key)
    const evicted = textures.get(key)
    if (!evicted) continue
    textures.delete(key)
    disposeCardTexture(evicted)
  }
}

function disposeStaleTextures(previous: Map<string, CardTexture>, current: Map<string, CardTexture>) {
  const liveImages = new Set<CardTexture['image']>()
  for (const texture of current.values()) liveImages.add(texture.image)
  for (const texture of previous.values()) {
    if (!liveImages.has(texture.image)) disposeCardTexture(texture)
  }
}

function rememberTexture(texture: CardTexture) {
  const previous = textures.get(texture.personId)
  textures.delete(texture.personId)
  textures.set(texture.personId, texture)
  staleTextureIds.delete(texture.personId)
  if (previous && previous !== texture) disposeCardTexture(previous)
  pruneLazyTextures()
}

function syncRasterSourceCards() {
  if (!isLazyCanvas.value) return
  const slots = rasterSourceSlots.value
  const next = slots.map(card => (card && pendingTextureIds.has(card.personId) ? card : null))
  if (next.some((card, index) => card !== slots[index])) rasterSourceSlots.value = next
}

function requestCardTexture(card: PositionedCard, generation: number): boolean {
  const personId = card.personId
  if ((textures.has(personId) && !staleTextureIds.has(personId)) || pendingTextureIds.has(personId)) return false
  const slots = rasterSourceSlots.value
  const slotIndex = slots.findIndex(item => item === null)
  if (slotIndex < 0) return false
  pendingTextureIds.add(personId)
  const nextSlots = slots.slice()
  nextSlots[slotIndex] = card
  rasterSourceSlots.value = nextSlots
  textureQueue.push(card)
  void processTextureQueue(generation)
  return true
}

function dropQueuedTexturesOutside(visibleIds: ReadonlySet<string>) {
  let dropped = false
  for (const personId of [...pendingTextureIds]) {
    if (visibleIds.has(personId)) continue
    if (inFlightTextureGeneration.get(personId) === textureGeneration) continue
    pendingTextureIds.delete(personId)
    dropped = true
  }
  if (!dropped) return false
  textureQueue = textureQueue.filter(card => pendingTextureIds.has(card.personId))
  syncRasterSourceCards()
  return true
}

function requestVisibleCanvasTextures(viewLeft: number, viewRight: number, viewTop: number, viewBottom: number) {
  if (!isLazyCanvas.value || !lazyTextureEnvironment || canvasActive.value !== true) return
  if (isDragging.value || isInertiaActive.value || isZooming.value) return
  pruneLazyTextures()
  const generation = textureGeneration
  const visibleIndexes = collectSpatialIndexes(spatialIndex.value.cards, viewLeft, viewRight, viewTop, viewBottom)
  const visibleIds = new Set<string>()
  const candidates: PositionedCard[] = []
  for (const index of visibleIndexes) {
    const card = props.layout.cards[index]
    if (card.x + card.width < viewLeft || card.x > viewRight) continue
    if (card.y + card.height < viewTop || card.y > viewBottom) continue
    visibleIds.add(card.personId)
    if (textures.has(card.personId) && !staleTextureIds.has(card.personId)) continue
    if (pendingTextureIds.has(card.personId)) continue
    candidates.push(card)
  }
  if (candidates.length === 0) return
  const centerX = (viewLeft + viewRight) / 2
  const centerY = (viewTop + viewBottom) / 2
  const distanceToCenter = (card: PositionedCard) => {
    const dx = card.x + card.width / 2 - centerX
    const dy = card.y + card.height / 2 - centerY
    return dx * dx + dy * dy
  }
  candidates.sort((a, b) => distanceToCenter(a) - distanceToCenter(b))
  if (pendingTextureIds.size >= LAZY_TEXTURE_QUEUE_LIMIT && !dropQueuedTexturesOutside(visibleIds)) return
  // 视口内卡片按离中心由近到远请求；队列满时淘汰已滑出视口的排队项，
  // 避免旧请求（例如拖拽前位于边缘的卡片）占满 32 个槽位导致新进入视口的卡片长期占位。
  const limit = Math.min(LAZY_TEXTURE_REQUEST_BATCH, LAZY_TEXTURE_QUEUE_LIMIT - pendingTextureIds.size)
  let requested = 0
  for (const card of candidates) {
    if (requested >= limit) break
    if (pendingTextureIds.size >= LAZY_TEXTURE_QUEUE_LIMIT && !dropQueuedTexturesOutside(visibleIds)) break
    if (requestCardTexture(card, generation)) requested += 1
  }
  if (requested > 0) {
    textureQueue.sort((a, b) => distanceToCenter(a) - distanceToCenter(b))
  }
}

function requestVisibleTexturesForCurrentView() {
  const width = Math.max(1, viewportWidth.value)
  const height = Math.max(1, viewportHeight.value)
  const viewLeft = props.layout.width / 2 - (width / 2 + localPanX) / localZoom
  const viewTop = props.layout.height / 2 - (height / 2 + localPanY) / localZoom
  requestVisibleCanvasTextures(viewLeft, viewLeft + width / localZoom, viewTop, viewTop + height / localZoom)
}

function scheduleLazyTextureRefresh() {
  if (!isLazyCanvas.value) return
  if (lazyTextureRefreshTimer !== null) clearTimeout(lazyTextureRefreshTimer)
  lazyTextureRefreshTimer = setTimeout(() => {
    lazyTextureRefreshTimer = null
    if (!canvasActive.value) return
    if (isDragging.value || isInertiaActive.value || isZooming.value) {
      scheduleLazyTextureRefresh()
      return
    }
    syncRasterSourceCards()
    pruneLazyTextures()
    requestVisibleTexturesForCurrentView()
    if (isLazyCanvas.value && textureQueue.length > 0) void processTextureQueue(textureGeneration)
  }, LAZY_TEXTURE_RESUME_DELAY)
}

async function waitForLazyCardAssets(sourceSvg: SVGSVGElement, card: PositionedCard, generation: number) {
  const person = props.publication.people[card.personId]
  if (!props.settings.showPhoto || !person?.avatarUrl) return
  const selector = `.person-card[data-person-id="${CSS.escape(card.personId)}"] image[data-original-photo-url]`
  const deadline = performance.now() + LAZY_PHOTO_WAIT_MS
  while (performance.now() < deadline && generation === textureGeneration) {
    const image = sourceSvg.querySelector(selector)
    if (!image || image.getAttribute('href') || image.getAttributeNS('http://www.w3.org/1999/xlink', 'href')) return
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
  }
}

async function processTextureQueue(generation: number) {
  if (textureProcessingGeneration === generation) return
  if (isDragging.value || isInertiaActive.value || isZooming.value) {
    scheduleLazyTextureRefresh()
    return
  }
  textureProcessingGeneration = generation
  try {
    while (generation === textureGeneration && shouldUseCanvas.value && isLazyCanvas.value) {
      if (textureQueue.length === 0) break
      if (isDragging.value || isInertiaActive.value || isZooming.value) {
        scheduleLazyTextureRefresh()
        break
      }
      await nextTick()
      if (generation !== textureGeneration || !lazyTextureEnvironment) break
      const sourceSvg = sourceSvgRef.value
      if (!sourceSvg) break
      const batch = textureQueue.splice(0, LAZY_TEXTURE_WORKER_BATCH)
      for (const card of batch) inFlightTextureGeneration.set(card.personId, generation)
      await Promise.all(
        batch.map(async card => {
          if (generation !== textureGeneration) return
          try {
            await waitForLazyCardAssets(sourceSvg, card, generation)
            if (generation !== textureGeneration) return
            const texture = await rasterizeCardTexture({
              sourceSvg,
              card,
              environment: lazyTextureEnvironment as CardTextureRasterEnvironment,
              cache: textureCache,
              signatureFor: cardTextureSignature,
              isCancelled: () => generation !== textureGeneration || !shouldUseCanvas.value || !isLazyCanvas.value,
            })
            if (texture && generation === textureGeneration) {
              rememberTexture(texture)
            } else if (texture) {
              // 生成期间纹理代际已过期：从缓存撤回并释放位图，避免成为无人引用的孤儿。
              textureCache.remove(card.personId, texture)
              disposeCardTexture(texture)
            }
          } catch (error) {
            if (generation === textureGeneration) {
              // 生成失败时放弃过期标记，保留旧纹理，避免同一可见卡片无限重试。
              staleTextureIds.delete(card.personId)
              console.warn('Canvas 大谱人物纹理生成失败，继续显示占位卡片。', error)
            }
          } finally {
            if (inFlightTextureGeneration.get(card.personId) === generation) {
              inFlightTextureGeneration.delete(card.personId)
            }
            if (generation === textureGeneration) pendingTextureIds.delete(card.personId)
          }
        }),
      )
      if (generation === textureGeneration) {
        if (isDragging.value || isInertiaActive.value || isZooming.value) {
          scheduleLazyTextureRefresh()
        } else {
          syncRasterSourceCards()
          requestVisibleTexturesForCurrentView()
          lazyTextureEnvironment?.dataUrlCache.clear()
        }
      }
    }
  } finally {
    if (textureProcessingGeneration === generation) textureProcessingGeneration = null
    if (generation === textureGeneration && isLazyCanvas.value && textureQueue.length > 0) {
      if (isDragging.value || isInertiaActive.value || isZooming.value) {
        scheduleLazyTextureRefresh()
      } else {
        void processTextureQueue(generation)
      }
    } else if (generation === textureGeneration && canvasActive.value) {
      if (isDragging.value || isInertiaActive.value || isZooming.value) {
        scheduleLazyTextureRefresh()
      } else {
        scheduleCanvasDraw()
      }
    }
  }
}

function drawCanvas() {
  canvasRafId = null
  if (!canvasActive.value || !canvasRef.value) return
  const ctx = canvasRef.value.getContext('2d')
  if (!ctx) return
  const width = Math.max(1, viewportWidth.value)
  const height = Math.max(1, viewportHeight.value)
  const dpr = canvasRef.value.width / width
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.save()
  ctx.translate(width / 2 + localPanX, height / 2 + localPanY)
  ctx.scale(localZoom, localZoom)
  ctx.translate(-props.layout.width / 2, -props.layout.height / 2)
  drawCanvasLines(ctx)
  const overlayIds = activeOverlayPersonIds.value
  const dimOthers = Boolean(props.hoveredPersonId)
  const viewLeft = props.layout.width / 2 - (width / 2 + localPanX) / localZoom
  const viewTop = props.layout.height / 2 - (height / 2 + localPanY) / localZoom
  const viewRight = viewLeft + width / localZoom
  const viewBottom = viewTop + height / localZoom
  requestVisibleCanvasTextures(viewLeft, viewRight, viewTop, viewBottom)
  const placeholderItems: Parameters<typeof drawCardCanvasPlaceholders>[1] = []
  const visibleIndexes = collectSpatialIndexes(spatialIndex.value.cards, viewLeft, viewRight, viewTop, viewBottom)
  for (const index of visibleIndexes) {
    const card = props.layout.cards[index]
    if (overlayIds.has(card.personId)) continue
    const texture = textures.get(card.personId)
    if (!texture) {
      if (isLazyCanvas.value) {
        if (
          card.x + card.width >= viewLeft &&
          card.x <= viewRight &&
          card.y + card.height >= viewTop &&
          card.y <= viewBottom
        ) {
          placeholderItems.push({ card, name: props.publication.people[card.personId]?.name })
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
    ctx.translate(width / 2 + localPanX, height / 2 + localPanY)
    ctx.scale(localZoom, localZoom)
    ctx.translate(-props.layout.width / 2, -props.layout.height / 2)
    drawCardCanvasPlaceholders(ctx, placeholderItems, props.settings, {
      panelFill: canvasCardPanelFill,
      panelStroke: canvasCardPanelStroke,
      backgroundFill: canvasBackgroundFill,
      cardNameColor: canvasCardNameColor,
      compactNameColor: canvasCompactNameColor,
      compactLineColor: canvasCompactLineColor,
      fontFamily: canvasFontFamily,
    })
    ctx.restore()
  }
}

function findCardAtClientPoint(clientX: number, clientY: number): string | null {
  if (!props.layout.cards.length) return null
  const x = clientX - viewportLeft
  const y = clientY - viewportTop
  const worldX = props.layout.width / 2 + (x - viewportWidth.value / 2 - localPanX) / localZoom
  const worldY = props.layout.height / 2 + (y - viewportHeight.value / 2 - localPanY) / localZoom
  const candidates = collectSpatialIndexes(spatialIndex.value.cards, worldX, worldX, worldY, worldY)
  for (let index = candidates.length - 1; index >= 0; index -= 1) {
    const card = props.layout.cards[candidates[index]]
    if (worldX >= card.x && worldX <= card.x + card.width && worldY >= card.y && worldY <= card.y + card.height) {
      return card.personId
    }
  }
  return null
}

function updateCanvasHover(event: PointerEvent) {
  if (!canvasActive.value) return
  const personId = findCardAtClientPoint(event.clientX, event.clientY)
  if (personId === hoveredCanvasPersonId) return
  hoveredCanvasPersonId = personId
  emit('hover-person', personId)
}

function handlePointerLeave() {
  if (!canvasActive.value) return
  hoveredCanvasPersonId = null
  emit('hover-person', null)
}

function cardTextureSignature(card: PositionedCard): string {
  return JSON.stringify({
    card,
    person: props.publication.people[card.personId] ?? null,
    settingsKey: textureSettingsKey.value,
    note: props.kinshipNotes?.[card.personId] ?? null,
    theme: document.documentElement.getAttribute('data-theme') || 'pure',
    scale: getTextureScale(),
    hasShadow: textureHasShadow.value,
    epoch: textureEpoch,
  })
}

interface TextureRebuildOptions {
  preserveCanvas?: boolean
}

function bumpTextureEpochAndSchedule(options: TextureRebuildOptions = {}) {
  textureEpoch += 1
  scheduleTextureRebuild(options)
}

function scheduleTextureRebuild(options: TextureRebuildOptions = {}) {
  if (!shouldUseCanvas.value) {
    textureGeneration += 1
    canvasReady.value = false
    return
  }
  // Lazy canvases (and theme switches) keep the canvas layer mounted while textures rebuild.
  // Falling back to the full SVG tree here causes a large main-thread stall on big trees.
  const keepCanvasActive =
    canvasReady.value && shouldUseCanvas.value && (options.preserveCanvas === true || isLazyCanvas.value)
  textureGeneration += 1
  if (!keepCanvasActive) canvasReady.value = false
  if (isLazyCanvas.value) {
    // 保留现有纹理继续绘制，只标记为过期并按可见优先级逐个替换，
    // 避免重建期间整屏退回占位卡片（此前会清空全部纹理）。
    for (const personId of textures.keys()) staleTextureIds.add(personId)
    textureQueue = []
    pendingTextureIds.clear()
    inFlightTextureGeneration.clear()
    lazyTextureEnvironment = null
    textureProcessingGeneration = null
    rasterSourceSlots.value = rasterSourceSlots.value.map(() => null)
  } else {
    staleTextureIds.clear()
    inFlightTextureGeneration.clear()
  }
  if (lazyTextureRefreshTimer !== null) {
    clearTimeout(lazyTextureRefreshTimer)
    lazyTextureRefreshTimer = null
  }
  if (textureRebuildTimer !== null) clearTimeout(textureRebuildTimer)
  textureRebuildTimer = setTimeout(() => {
    textureRebuildTimer = null
    void rebuildCanvasTextures()
  }, 0)
}

async function rebuildLazyCanvasTextures(generation: number) {
  await nextTick()
  if (generation !== textureGeneration || !isLazyCanvas.value) return
  const source = sourceSvgRef.value
  if (!source || !source.isConnected) {
    scheduleTextureRebuild()
    return
  }
  if (document.fonts?.ready) {
    await Promise.race([document.fonts.ready, new Promise<void>(resolve => setTimeout(resolve, 250))])
  }
  if (generation !== textureGeneration || !isLazyCanvas.value) return
  try {
    lazyTextureEnvironment = prepareCardTextureEnvironment(source, props.settings, getTextureScale())
    canvasReady.value = true
    resizeCanvasBacking()
    await nextTick()
    updateCanvasOverlayViewBox()
    scheduleCanvasDraw()
  } catch (error) {
    if (generation === textureGeneration) {
      console.error('Canvas 大谱纹理环境初始化失败，继续使用 SVG 渲染。', error)
      canvasReady.value = false
    }
  }
}

async function rebuildCanvasTextures() {
  const generation = textureGeneration
  if (!shouldUseCanvas.value) return
  if (isLazyCanvas.value) {
    await rebuildLazyCanvasTextures(generation)
    return
  }
  await nextTick()
  if (generation !== textureGeneration) return
  const source = sourceSvgRef.value
  if (!source || !source.isConnected) {
    scheduleTextureRebuild()
    return
  }
  if (document.fonts?.ready) {
    await Promise.race([document.fonts.ready, new Promise<void>(resolve => setTimeout(resolve, 250))])
  }
  if (generation !== textureGeneration || !source.isConnected) return
  try {
    const next = await rasterizeCardTextures({
      sourceSvg: source,
      cards: props.layout.cards,
      settings: props.settings,
      textureScale: getTextureScale(),
      cache: textureCache,
      signatureFor: cardTextureSignature,
      isCancelled: () => generation !== textureGeneration || !shouldUseCanvas.value,
    })
    if (!next || generation !== textureGeneration) {
      if (next) {
        for (const [personId, texture] of next) {
          textureCache.remove(personId, texture)
          disposeCardTexture(texture)
        }
      }
      return
    }
    const previousTextures = textures
    textures = next
    disposeStaleTextures(previousTextures, next)
    resizeCanvasBacking()
    canvasReady.value = true
    await nextTick()
    updateCanvasOverlayViewBox()
    scheduleCanvasDraw()
  } catch (error) {
    if (generation === textureGeneration) {
      console.error('Canvas 纹理生成失败，继续使用 SVG 渲染。', error)
      canvasReady.value = false
    }
  }
}

function setupSourceObserver() {
  sourceObserver?.disconnect()
  sourceObserver = null
  if (isLazyCanvas.value) return
  const source = sourceSvgRef.value
  if (!source) return
  sourceObserver = new MutationObserver(() => {
    bumpTextureEpochAndSchedule()
  })
  sourceObserver.observe(source, {
    subtree: true,
    attributes: true,
    attributeFilter: ['href', 'src'],
  })
}

function setupThemeObserver() {
  themeObserver?.disconnect()
  themeObserver = new MutationObserver(() => {
    bumpTextureEpochAndSchedule({ preserveCanvas: true })
  })
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme', 'class'],
  })
}

onBeforeUnmount(() => {
  if (inertiaRafId !== null) {
    cancelAnimationFrame(inertiaRafId)
    inertiaRafId = null
  }
  if (panRafId !== null) cancelAnimationFrame(panRafId)
  if (wheelRafId !== null) {
    cancelAnimationFrame(wheelRafId)
    wheelRafId = null
  }
  if (canvasRafId !== null) {
    cancelAnimationFrame(canvasRafId)
    canvasRafId = null
  }
  if (lazyTextureRefreshTimer !== null) {
    clearTimeout(lazyTextureRefreshTimer)
    lazyTextureRefreshTimer = null
  }
  textureQueue = []
  pendingTextureIds.clear()
  staleTextureIds.clear()
  inFlightTextureGeneration.clear()
  lazyTextureEnvironment = null
  if (textureRebuildTimer !== null) {
    clearTimeout(textureRebuildTimer)
    textureRebuildTimer = null
  }
  pendingWheelDeltaY = 0
  if (zoomIdleTimer !== null) clearTimeout(zoomIdleTimer)
  if (renderBatchRafId !== null) cancelAnimationFrame(renderBatchRafId)
  if (shadowRafId !== null) cancelAnimationFrame(shadowRafId)
  resizeObserver?.disconnect()
  sourceObserver?.disconnect()
  sourceObserver = null
  themeObserver?.disconnect()
  themeObserver = null
  textureCache.clear()
  textures.forEach(texture => disposeCardTexture(texture))
  textures.clear()
  textureGeneration += 1
})

function startProgressiveCardMount(
  total: number,
  batchSize = CARD_RENDER_BATCH_SIZE,
  initialLimit = Math.min(total, batchSize),
) {
  if (renderBatchRafId !== null) {
    cancelAnimationFrame(renderBatchRafId)
    renderBatchRafId = null
  }
  if (total <= initialLimit || total <= batchSize) {
    renderedCardLimit.value = Number.POSITIVE_INFINITY
    return
  }

  renderedCardLimit.value = initialLimit
  const appendBatch = () => {
    renderedCardLimit.value = Math.min(total, renderedCardLimit.value + batchSize)
    if (renderedCardLimit.value < total) {
      renderBatchRafId = requestAnimationFrame(appendBatch)
    } else {
      renderBatchRafId = null
    }
  }
  renderBatchRafId = requestAnimationFrame(appendBatch)
}

onMounted(() => {
  updateViewportSize()
  applyLocalViewport()
  refreshRenderWindow(true)
  if (viewportRef.value && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(updateViewportSize)
    resizeObserver.observe(viewportRef.value)
  }
  if (props.panX === 0 && props.panY === 0 && props.layout.cards.length > 0) {
    resetView()
  }
  setupThemeObserver()
  setupSourceObserver()
  if (shouldUseCanvas.value) scheduleTextureRebuild()
})

const DRAG_SELECT_THRESHOLD = 5

const stageStyle = computed(() => ({
  width: `${props.layout.width * renderedZoom.value}px`,
  height: `${props.layout.height * renderedZoom.value}px`,
  '--paper-width': `${props.layout.paperPixelWidth * renderedZoom.value}px`,
  '--paper-height': `${props.layout.paperPixelHeight * renderedZoom.value}px`,
}))

// 网格放在独立层，直接更新 background-position 使其在任意平移距离下仍可无缝重复；
// 不再修改画布根节点上的继承 CSS 变量，避免整棵人物卡片子树参与样式重算。

// 不能在这里设置 will-change: transform。画布相机层尺寸很大，提前提升为合成层后
// 浏览器会按 1x 预栅格化，再随缩放/DPR 由合成器拉伸，文字在不同缩放比例下发虚。
// 保持普通绘制（大族谱仍走 2D translate）才能让 SVG 文字始终按当前缩放比矢量栅格化。
const cameraStyle = computed(() => ({
  left: '50%',
  top: '50%',
  transform: cameraTransform(props.panX, props.panY),
}))

watch(
  () => [props.panX, props.panY],
  () => {
    if (localPanX === props.panX && localPanY === props.panY) return
    localPanX = props.panX
    localPanY = props.panY
    applyLocalViewport()
    refreshRenderWindow()
  },
)

watch(
  () => props.settings.zoom,
  zoom => {
    if (zoom === localZoom) return
    localZoom = zoom
    beginZoomInteraction()
    applyLocalViewport()
    refreshRenderWindow()
  },
)

watch(
  () => props.layout,
  (newLayout, oldLayout) => {
    const isInitialLayout = !oldLayout || oldLayout.cards.length === 0
    const visibleCardsBefore = renderedCards.value.length
    refreshRenderWindow(true)
    const visibleTotal = shouldCull.value ? visibleCardsForCurrentWindow().length : newLayout.cards.length
    if (isInitialLayout) {
      startProgressiveCardMount(visibleTotal)
    } else {
      startProgressiveCardMount(
        visibleTotal,
        CARD_SETTLE_BATCH_SIZE,
        Math.min(visibleTotal, Math.max(visibleCardsBefore, CARD_SETTLE_BATCH_SIZE)),
      )
    }
    if (
      props.panX === 0 &&
      props.panY === 0 &&
      (!oldLayout || oldLayout.cards.length === 0) &&
      newLayout.cards.length > 0
    ) {
      resetView()
    }
  },
)

watch(
  () => [props.layout, props.publication, textureSettingsKey.value, props.kinshipNotes],
  () => {
    if (shouldUseCanvas.value) bumpTextureEpochAndSchedule()
  },
)

watch(textureShadowByZoom, () => {
  if (shouldUseCanvas.value) bumpTextureEpochAndSchedule({ preserveCanvas: true })
})

watch(
  sourceSvgRef,
  () => {
    setupSourceObserver()
  },
  { flush: 'post' },
)

watch(canvasActive, async active => {
  if (!active) {
    sourceObserver?.disconnect()
    sourceObserver = null
    return
  }
  await nextTick()
  setupSourceObserver()
  resizeCanvasBacking()
  scheduleCanvasDraw()
})

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function handleSelect(personId: string) {
  emit('select-person', personId)
}

function handleHoverPerson(personId: string | null) {
  emit('hover-person', personId)
}

function resolvePerson(personId: string): Person {
  return props.publication.people[personId]
}

const CARD_TO_SCREEN_RATIO = 1

const cardByPersonId = computed(() => {
  const map = new Map<string, (typeof props.layout.cards)[number]>()
  for (const card of props.layout.cards) {
    if (!map.has(card.personId)) {
      map.set(card.personId, card)
    }
  }
  return map
})

const activeOverlayPersonIds = computed(() => {
  const ids = new Set<string>()
  if (props.selectedPersonId) ids.add(props.selectedPersonId)
  if (props.hoveredPersonId) ids.add(props.hoveredPersonId)
  return ids
})

const overlayCards = computed(() => {
  const ids = activeOverlayPersonIds.value
  if (ids.size === 0) return []
  return props.layout.cards.filter(card => ids.has(card.personId))
})

watch(activeOverlayPersonIds, () => {
  if (canvasActive.value) scheduleCanvasDraw()
})

watch(
  overlayCards,
  async () => {
    if (!canvasActive.value) return
    await nextTick()
    updateCanvasOverlayViewBox()
    scheduleCanvasDraw()
  },
  { flush: 'post' },
)

function getCardScreenPosition(personId: string) {
  const card = cardByPersonId.value.get(personId)
  if (!card) return null
  return {
    x: (card.x + card.width / 2) * localZoom * CARD_TO_SCREEN_RATIO + localPanX,
    y: (card.y + card.height / 2) * localZoom * CARD_TO_SCREEN_RATIO + localPanY,
  }
}

function revealPerson(personId: string, options: RevealPersonOptions = {}) {
  const card = cardByPersonId.value.get(personId)
  if (!card || !viewportRef.value) return false

  const result = calculateRevealPan({
    viewportWidth: viewportRef.value.clientWidth,
    viewportHeight: viewportRef.value.clientHeight,
    layoutWidth: props.layout.width,
    layoutHeight: props.layout.height,
    zoom: localZoom,
    panX: localPanX,
    panY: localPanY,
    card,
    ...options,
  })
  if (!result.changed) return false
  setPan(result.panX, result.panY, true)
  return true
}

async function prepareForExport() {
  renderAllForExport.value = true
  await nextTick()
}

function releaseExportLock() {
  renderAllForExport.value = false
  refreshRenderWindow(true)
  void nextTick(() => {
    if (!canvasActive.value) return
    resizeCanvasBacking()
    setupSourceObserver()
    scheduleCanvasDraw()
  })
}

defineExpose({
  getSvgElement: () => svgRef.value,
  resetView,
  revealPerson,
  getCardScreenPosition,
  prepareForExport,
  releaseExportLock,
})

function updateViewportSize() {
  if (!viewportRef.value) {
    return
  }

  const rect = viewportRef.value.getBoundingClientRect()
  viewportLeft = rect.left
  viewportTop = rect.top
  const nextWidth = viewportRef.value.clientWidth
  const nextHeight = viewportRef.value.clientHeight
  if (nextWidth === viewportWidth.value && nextHeight === viewportHeight.value) return

  viewportWidth.value = nextWidth
  viewportHeight.value = nextHeight
  if (canvasActive.value) resizeCanvasBacking()
  else refreshRenderWindow(true)
}

function handlePointerDown(event: PointerEvent) {
  cancelInertia()
  if (panRafId !== null) {
    cancelAnimationFrame(panRafId)
    panRafId = null
  }
  const target = event.target as Element | null
  pendingSelectPersonId = canvasActive.value
    ? (findCardAtClientPoint(event.clientX, event.clientY) ?? '')
    : (target?.closest<SVGGElement>('.person-card')?.dataset.personId ?? '')
  isDragging.value = true
  dragStartX = event.clientX
  dragStartY = event.clientY
  panStartX = localPanX
  panStartY = localPanY
  lastMoveTime = 0
  velocityX = 0
  velocityY = 0
  viewportRef.value?.setPointerCapture(event.pointerId)
}

function applyPendingPointerMove() {
  panRafId = null
  if (!isDragging.value) return

  const deltaX = pendingMoveX - dragStartX
  const deltaY = pendingMoveY - dragStartY
  if (lastMoveTime > 0) {
    const dt = pendingMoveTime - lastMoveTime
    if (dt > 5) {
      velocityX = ((pendingMoveX - lastMoveX) / dt) * 16
      velocityY = ((pendingMoveY - lastMoveY) / dt) * 16
    }
  }
  lastMoveTime = pendingMoveTime
  lastMoveX = pendingMoveX
  lastMoveY = pendingMoveY

  setPan(panStartX + deltaX, panStartY + deltaY)
}

function queuePointerMove(clientX: number, clientY: number) {
  pendingMoveX = clientX
  pendingMoveY = clientY
  pendingMoveTime = performance.now()
  if (panRafId === null) panRafId = requestAnimationFrame(applyPendingPointerMove)
}

function flushPointerMove(clientX: number, clientY: number) {
  pendingMoveX = clientX
  pendingMoveY = clientY
  pendingMoveTime = performance.now()
  if (panRafId !== null) cancelAnimationFrame(panRafId)
  applyPendingPointerMove()
}

function handlePointerMove(event: PointerEvent) {
  if (!isDragging.value) {
    if (canvasActive.value) updateCanvasHover(event)
    return
  }

  if (Math.hypot(event.clientX - dragStartX, event.clientY - dragStartY) > DRAG_SELECT_THRESHOLD) {
    pendingSelectPersonId = ''
  }
  queuePointerMove(event.clientX, event.clientY)
}

function cancelInertia() {
  if (inertiaRafId !== null) {
    cancelAnimationFrame(inertiaRafId)
    inertiaRafId = null
  }
  isInertiaActive.value = false
}

const INERTIA_FRICTION = 0.94
const INERTIA_STOP_THRESHOLD = 0.5

function startInertia() {
  cancelInertia()
  const vx = velocityX
  const vy = velocityY
  if (Math.abs(vx) < INERTIA_STOP_THRESHOLD && Math.abs(vy) < INERTIA_STOP_THRESHOLD) {
    commitViewport()
    return
  }
  isInertiaActive.value = true
  let cvx = vx
  let cvy = vy
  function step() {
    cvx *= INERTIA_FRICTION
    cvy *= INERTIA_FRICTION
    if (Math.abs(cvx) < INERTIA_STOP_THRESHOLD && Math.abs(cvy) < INERTIA_STOP_THRESHOLD) {
      inertiaRafId = null
      isInertiaActive.value = false
      commitViewport()
      if (canvasActive.value) scheduleCanvasDraw()
      return
    }
    setPan(localPanX + cvx, localPanY + cvy)
    inertiaRafId = requestAnimationFrame(step)
  }
  inertiaRafId = requestAnimationFrame(step)
}

function finishDrag(event: PointerEvent) {
  if (!isDragging.value) {
    return
  }

  flushPointerMove(event.clientX, event.clientY)
  const selectPersonId = pendingSelectPersonId
  pendingSelectPersonId = ''
  isDragging.value = false

  if (viewportRef.value?.hasPointerCapture(event.pointerId)) {
    viewportRef.value.releasePointerCapture(event.pointerId)
  }

  const totalDrag = Math.hypot(event.clientX - dragStartX, event.clientY - dragStartY)
  if (selectPersonId && totalDrag <= DRAG_SELECT_THRESHOLD) {
    handleSelect(selectPersonId)
  } else if (totalDrag > DRAG_SELECT_THRESHOLD) {
    startInertia()
  } else {
    commitViewport()
    if (canvasActive.value) scheduleCanvasDraw()
  }
  if (canvasActive.value) updateCanvasHover(event)
}

function finishZoomInteraction() {
  zoomIdleTimer = null
  if (wheelRafId !== null) {
    cancelAnimationFrame(wheelRafId)
    wheelRafId = null
  }
  const remainingDeltaY = pendingWheelDeltaY
  const remainingClientX = pendingWheelClientX
  const remainingClientY = pendingWheelClientY
  pendingWheelDeltaY = 0
  if (remainingDeltaY !== 0) {
    applyWheelDelta(remainingDeltaY, remainingClientX, remainingClientY)
  }

  if (canvasActive.value) {
    renderedZoom.value = localZoom
    shadowCardLimit.value = Number.POSITIVE_INFINITY
    isZooming.value = false
    emit('update-zoom', localZoom)
    commitViewport()
    scheduleCanvasDraw()
    if (isLazyCanvas.value) scheduleLazyTextureRefresh()
    return
  }

  renderedZoom.value = localZoom
  applyLocalViewport()
  const visibleCardsBefore = renderedCards.value.length
  const windowChanged = refreshRenderWindow()
  if (windowChanged) {
    const visibleTotal = shouldCull.value ? visibleCardsForCurrentWindow().length : props.layout.cards.length
    startProgressiveCardMount(
      visibleTotal,
      CARD_SETTLE_BATCH_SIZE,
      Math.min(visibleTotal, Math.max(visibleCardsBefore, CARD_SETTLE_BATCH_SIZE)),
    )
  }
  emit('update-zoom', localZoom)
  commitViewport()
  const settleToken = ++zoomSettleToken
  const restoreShadowLayer = () => {
    if (settleToken !== zoomSettleToken) return
    if (renderBatchRafId !== null) {
      requestAnimationFrame(restoreShadowLayer)
      return
    }
    isZooming.value = false
    const total = renderedCards.value.length
    if (
      total <= SHADOW_RESTORE_BATCH_SIZE ||
      props.settings.cardShadowOpacity <= 0 ||
      renderedZoom.value < SHADOW_MIN_ZOOM
    ) {
      shadowCardLimit.value = Number.POSITIVE_INFINITY
      return
    }
    shadowCardLimit.value = 0
    const revealShadow = () => {
      if (settleToken !== zoomSettleToken) return
      shadowCardLimit.value = Math.min(total, shadowCardLimit.value + SHADOW_RESTORE_BATCH_SIZE)
      if (shadowCardLimit.value < total) {
        shadowRafId = requestAnimationFrame(revealShadow)
      } else {
        shadowCardLimit.value = Number.POSITIVE_INFINITY
        shadowRafId = null
      }
    }
    shadowRafId = requestAnimationFrame(revealShadow)
  }
  nextTick(() => {
    applyLocalViewport()
    restoreShadowLayer()
  })
}

function beginZoomInteraction() {
  zoomSettleToken += 1
  if (shadowRafId !== null) {
    cancelAnimationFrame(shadowRafId)
    shadowRafId = null
  }
  shadowCardLimit.value = 0
  isZooming.value = true
  if (zoomIdleTimer !== null) clearTimeout(zoomIdleTimer)
  zoomIdleTimer = setTimeout(finishZoomInteraction, 280)
}

function applyWheelDelta(deltaY: number, clientX: number, clientY: number) {
  if (!viewportRef.value) return
  const currentZoom = localZoom
  const nextZoom = clamp(Number((currentZoom * Math.exp(-deltaY * 0.0016)).toFixed(2)), 0.1, 1.35)
  if (nextZoom === currentZoom) return

  const width = viewportWidth.value
  const height = viewportHeight.value
  const pointerX = clientX - viewportLeft
  const pointerY = clientY - viewportTop
  const worldX = props.layout.width / 2 + (pointerX - width / 2 - localPanX) / currentZoom
  const worldY = props.layout.height / 2 + (pointerY - height / 2 - localPanY) / currentZoom
  const nextPanX = pointerX - width / 2 - (worldX - props.layout.width / 2) * nextZoom
  const nextPanY = pointerY - height / 2 - (worldY - props.layout.height / 2) * nextZoom

  localZoom = nextZoom
  localPanX = nextPanX
  localPanY = nextPanY
  applyLocalViewport()
}

function flushWheel() {
  wheelRafId = null
  const deltaY = pendingWheelDeltaY
  const clientX = pendingWheelClientX
  const clientY = pendingWheelClientY
  pendingWheelDeltaY = 0
  applyWheelDelta(deltaY, clientX, clientY)
}

function handleWheel(event: WheelEvent) {
  event.preventDefault()
  cancelInertia()

  if (!viewportRef.value) {
    return
  }

  if (!isZooming.value) {
    updateViewportSize()
  }
  pendingWheelDeltaY += event.deltaY
  pendingWheelClientX = event.clientX
  pendingWheelClientY = event.clientY
  beginZoomInteraction()
  if (wheelRafId === null) {
    wheelRafId = requestAnimationFrame(flushWheel)
  }
}

function handleTouchStart(event: TouchEvent) {
  if (event.touches.length === 2) {
    updateViewportSize()
    const dx = event.touches[0].clientX - event.touches[1].clientX
    const dy = event.touches[0].clientY - event.touches[1].clientY
    pinchStartDist = Math.hypot(dx, dy)
    pinchStartZoom = localZoom
    pinchMidX = (event.touches[0].clientX + event.touches[1].clientX) / 2
    pinchMidY = (event.touches[0].clientY + event.touches[1].clientY) / 2
  }
}

function handleTouchMove(event: TouchEvent) {
  if (event.touches.length === 2) {
    event.preventDefault()
    const dx = event.touches[0].clientX - event.touches[1].clientX
    const dy = event.touches[0].clientY - event.touches[1].clientY
    const dist = Math.hypot(dx, dy)
    const scale = dist / pinchStartDist
    const nextZoom = clamp(Number((pinchStartZoom * scale).toFixed(2)), 0.1, 1.35)

    if (nextZoom === localZoom || !viewportRef.value) return

    const rect = viewportRef.value.getBoundingClientRect()
    const midX = pinchMidX - rect.left
    const midY = pinchMidY - rect.top
    const worldX = props.layout.width / 2 + (midX - rect.width / 2 - localPanX) / localZoom
    const worldY = props.layout.height / 2 + (midY - rect.height / 2 - localPanY) / localZoom

    const nextPanX = midX - rect.width / 2 - (worldX - props.layout.width / 2) * nextZoom
    const nextPanY = midY - rect.height / 2 - (worldY - props.layout.height / 2) * nextZoom

    localZoom = nextZoom
    beginZoomInteraction()
    setPan(nextPanX, nextPanY, true)
    emit('update-zoom', nextZoom)
  }
}

function resetView() {
  if (!props.layout.cards.length) {
    setPan(0, 0, true)
    return
  }
  const focusFamily = props.publication.families[props.publication.focusFamilyId]
  const rootPersonId = focusFamily?.adults.find(adultId => Boolean(adultId))
  const rootCard =
    (rootPersonId ? props.layout.cards.find(card => card.personId === rootPersonId) : undefined) ??
    props.layout.cards.reduce((min, card) => {
      if (card.y !== min.y) return card.y < min.y ? card : min
      return card.x < min.x ? card : min
    })
  const cx = rootCard.x + rootCard.width / 2
  const cy = rootCard.y + rootCard.height / 2
  setPan((props.layout.width / 2 - cx) * localZoom, (props.layout.height / 2 - cy) * localZoom, true)
}
</script>

<template>
  <div
    ref="viewportRef"
    class="canvas-viewport"
    :class="{
      'canvas-viewport--dragging': isDragging,
    }"
    @pointerdown="handlePointerDown"
    @pointermove="handlePointerMove"
    @pointerleave="handlePointerLeave"
    @pointerup="finishDrag"
    @pointercancel="finishDrag"
    @wheel="handleWheel"
    @touchstart.passive="handleTouchStart"
    @touchmove.prevent="handleTouchMove"
  >
    <div ref="gridRef" class="canvas-grid" aria-hidden="true" />
    <svg
      v-if="shouldUseCanvas"
      ref="sourceSvgRef"
      class="publication-source-svg"
      xmlns="http://www.w3.org/2000/svg"
      :viewBox="`0 0 ${layout.width} ${layout.height}`"
      :width="layout.width"
      :height="layout.height"
      aria-hidden="true"
    >
      <g class="person-cards-source">
        <template v-if="isLazyCanvas && !renderAllForExport">
          <template v-for="(card, slotIndex) in rasterSourceSlots" :key="`source-slot-${slotIndex}`">
            <g v-if="card">
              <PersonCardSvg
                :data-person-id="card.personId"
                :person="resolvePerson(card.personId)"
                :card="card"
                :settings="textureSettings"
                :selected="false"
                :hovered="false"
                :subdued="false"
                :kinshipNote="kinshipNotes?.[card.personId] ?? null"
                :hasShadow="textureHasShadow"
              />
            </g>
          </template>
        </template>
        <template v-else>
          <PersonCardSvg
            v-for="card in props.layout.cards"
            :key="`source-${card.personId}`"
            :data-person-id="card.personId"
            :person="resolvePerson(card.personId)"
            :card="card"
            :settings="textureSettings"
            :selected="false"
            :hovered="false"
            :subdued="false"
            :kinshipNote="kinshipNotes?.[card.personId] ?? null"
            :hasShadow="textureHasShadow"
          />
        </template>
      </g>
    </svg>
    <template v-if="canvasActive">
      <canvas ref="canvasRef" class="publication-canvas" aria-hidden="true" />
      <div ref="canvasOverlayRef" class="publication-canvas-overlay" aria-hidden="true">
        <div
          v-for="card in overlayCards"
          :key="`overlay-${card.personId}`"
          class="publication-canvas-overlay-card"
          :data-overlay-person-id="card.personId"
          :data-person-id="card.personId"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            :viewBox="`${card.x} ${card.y} ${card.width} ${card.height}`"
            :width="card.width"
            :height="card.height"
          >
            <defs>
              <filter id="cardShadow" x="-30%" y="-30%" width="160%" height="160%">
                <feDropShadow dx="0" dy="4" stdDeviation="7" flood-color="var(--color-neutral-9)" :flood-opacity="settings.cardShadowOpacity / 120" />
              </filter>
            </defs>
            <PersonCardSvg
              :person="resolvePerson(card.personId)"
              :card="card"
              :settings="settings"
              :selected="card.personId === selectedPersonId"
              :hovered="card.personId === hoveredPersonId"
              :subdued="false"
              :kinshipNote="card.personId === hoveredPersonId && relationshipToSelected ? relationshipToSelected.term + (relationshipToSelected.description ? ' · ' + relationshipToSelected.description : '') : kinshipNotes?.[card.personId] ?? null"
              :hasShadow="renderedZoom >= SHADOW_MIN_ZOOM && settings.cardShadowOpacity > 0"
            />
          </svg>
        </div>
      </div>
    </template>
    <div v-if="!canvasActive" ref="cameraRef" class="canvas-camera" :style="cameraStyle">
      <div id="publication-canvas-root" ref="stageRef" class="publication-stage" :style="stageStyle">
        <svg
          ref="svgRef"
          class="publication-svg"
          xmlns="http://www.w3.org/2000/svg"
          :viewBox="`${svgViewport.left} ${svgViewport.top} ${svgViewport.width} ${svgViewport.height}`"
          :width="svgViewport.width * renderedZoom"
          :height="svgViewport.height * renderedZoom"
          :style="svgStyle"
        >
          <defs>
            <filter id="cardShadow" x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="6" stdDeviation="8" flood-color="var(--color-neutral-8, #6d4f31)" :flood-opacity="settings.cardShadowOpacity / 100" />
            </filter>
            <!-- Ou Grid Pattern -->
            <pattern v-if="isOu" id="ou-grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="var(--color-neutral-4)" stroke-width="0.5" />
            </pattern>
          </defs>

          <!-- Ou Grid Background -->
          <rect v-if="isOu" width="100%" height="100%" fill="url(#ou-grid)" />

          <g class="tree-lines" :style="isSu ? { filter: 'blur(0.3px)' } : {}">
            <path
              v-if="renderedLinePaths.regular"
              :d="renderedLinePaths.regular"
              :stroke-linejoin="isSu ? 'round' : 'miter'"
            />
            <path
              v-if="renderedLinePaths.spousal"
              class="tree-lines__line--spousal"
              :d="renderedLinePaths.spousal"
              :stroke-linejoin="isSu ? 'round' : 'miter'"
            />
            <!-- Su-style Pearl Connectors -->
            <circle
              v-for="(pt, idx) in junctions"
              :key="`junction-${idx}`"
              :cx="pt.x"
              :cy="pt.y"
              r="2.5"
              class="su-pearl"
            />
          </g>

          <g class="person-cards">
            <PersonCardSvg
              v-for="(card, index) in renderedCards"
              :key="card.personId"
              :data-person-id="card.personId"
              :person="resolvePerson(card.personId)"
              :card="card"
              :settings="settings"
              :selected="card.personId === selectedPersonId"
              :hovered="card.personId === hoveredPersonId"
              :subdued="Boolean(hoveredPersonId && card.personId !== selectedPersonId && card.personId !== hoveredPersonId)"
              :kinshipNote="card.personId === hoveredPersonId && relationshipToSelected ? relationshipToSelected.term + (relationshipToSelected.description ? ' · ' + relationshipToSelected.description : '') : kinshipNotes?.[card.personId] ?? null"
              :hasShadow="!isCanvasMoving && renderedZoom >= SHADOW_MIN_ZOOM && index < shadowCardLimit && settings.cardShadowOpacity > 0"
              @select="handleSelect"
              @hover="handleHoverPerson"
            />
          </g>
        </svg>
      </div>
    </div>
  </div>
</template>

<style scoped>
.canvas-viewport {
  position: relative;
  min-height: calc(100vh - 164px);
  overflow: hidden;
  isolation: isolate;
  touch-action: none;
  cursor: default;
  overscroll-behavior: contain;
  background: var(--canvas-bg);
}

.canvas-grid {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background:
    linear-gradient(var(--canvas-grid-color) 1px, transparent 1px),
    linear-gradient(90deg, var(--canvas-grid-color) 1px, transparent 1px);
  background-size: 44px 44px, 44px 44px;
  background-position: 50% 50%;
}

.canvas-viewport::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 1;
  background: var(--workspace-glow, transparent);
  pointer-events: none;
}

.canvas-viewport--dragging {
  cursor: grabbing;
  user-select: none;
}

.canvas-camera {
  position: absolute;
  z-index: 2;
  transform: translate(-50%, -50%);
}

.publication-stage {
  position: relative;
  background: transparent;
  border-radius: var(--radius-md);
  filter: var(--filter-paper);
  transform-origin: center;
}

.publication-svg {
  position: absolute;
  display: block;
  user-select: none;
  -webkit-user-select: none;
}

.publication-canvas {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: block;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.publication-canvas-overlay {
  position: absolute;
  inset: 0;
  z-index: 3;
  overflow: hidden;
  pointer-events: none;
}

.publication-canvas-overlay-card {
  position: absolute;
  top: 0;
  left: 0;
  transform-origin: 0 0;
  pointer-events: none;
}

.publication-canvas-overlay-card > svg {
  display: block;
  overflow: visible;
}

.publication-source-svg {
  display: none;
  pointer-events: none;
}

.tree-lines path {
  fill: none;
  stroke: var(--tree-line-color, var(--color-tree-line));
  stroke-width: 2.6;
  stroke-linecap: round;
}

.su-pearl {
  fill: var(--tree-line-color, var(--color-tree-line));
}

.tree-lines path.tree-lines__line--spousal {
  stroke-width: 2.2;
  stroke-linecap: butt;
}

@media (max-width: 960px) {
  .canvas-viewport {
    min-height: calc(100vh - 152px);
  }

}
</style>
