<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { calculateRevealPan, type RevealPersonOptions } from '../lib/canvasViewport'
import type { KinshipTerm } from '../lib/kinship'
import type { Person, PublicationData, PublicationLayout, PublicationSettings } from '../types/family'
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
const isDragging = ref(false)
const isInertiaActive = ref(false)
const isZooming = ref(false)
const renderedZoom = ref(props.settings.zoom)
const viewportWidth = ref(typeof window === 'undefined' ? 1280 : window.innerWidth)
const viewportHeight = ref(typeof window === 'undefined' ? 720 : window.innerHeight)

const LARGE_TREE_THRESHOLD = 40
const CARD_RENDER_BATCH_SIZE = 160
const CARD_SETTLE_BATCH_SIZE = 8
const SHADOW_RESTORE_BATCH_SIZE = 8
const SHADOW_MIN_ZOOM = 0.5
const renderAllForExport = ref(false)
const renderedCardLimit = ref(Number.POSITIVE_INFINITY)
const shadowCardLimit = ref(Number.POSITIVE_INFINITY)
const renderPanX = ref(props.panX)
const renderPanY = ref(props.panY)
const renderZoom = ref(props.settings.zoom)
const isLargeTree = computed(() => props.layout.cards.length >= LARGE_TREE_THRESHOLD)
const shouldCull = computed(() => isLargeTree.value && !renderAllForExport.value)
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

const renderBounds = computed(() => {
  const zoom = Math.max(0.1, renderZoom.value)
  // Keep the initial SVG mount bounded for very large trees. A full viewport
  // of overscan on both sides can otherwise materialize thousands of cards at once.
  const overscanX = Math.min(viewportWidth.value * 0.5, 640)
  const overscanY = Math.min(viewportHeight.value * 0.5, 360)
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
  const panThresholdX = Math.max(240, viewportWidth.value * 0.5)
  const panThresholdY = Math.max(180, viewportHeight.value * 0.5)
  const zoomRatio = localZoom / renderZoom.value
  if (
    !force &&
    Math.abs(localPanX - renderPanX.value) < panThresholdX &&
    Math.abs(localPanY - renderPanY.value) < panThresholdY &&
    zoomRatio > 0.67 &&
    zoomRatio < 1.5
  )
    return false

  renderPanX.value = localPanX
  renderPanY.value = localPanY
  renderZoom.value = localZoom
  return true
}

function applyLocalViewport() {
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
  pendingWheelDeltaY = 0
  if (zoomIdleTimer !== null) clearTimeout(zoomIdleTimer)
  if (renderBatchRafId !== null) cancelAnimationFrame(renderBatchRafId)
  if (shadowRafId !== null) cancelAnimationFrame(shadowRafId)
  resizeObserver?.disconnect()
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
  refreshRenderWindow(true)
}

function handlePointerDown(event: PointerEvent) {
  cancelInertia()
  if (panRafId !== null) {
    cancelAnimationFrame(panRafId)
    panRafId = null
  }
  const target = event.target as Element | null
  pendingSelectPersonId = target?.closest<SVGGElement>('.person-card')?.dataset.personId ?? ''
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
  if (!isDragging.value) return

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
  }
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
  zoomIdleTimer = setTimeout(finishZoomInteraction, 140)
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
    @pointerup="finishDrag"
    @pointercancel="finishDrag"
    @wheel="handleWheel"
    @touchstart.passive="handleTouchStart"
    @touchmove.prevent="handleTouchMove"
  >
    <div ref="gridRef" class="canvas-grid" aria-hidden="true" />
    <div ref="cameraRef" class="canvas-camera" :style="cameraStyle">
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
