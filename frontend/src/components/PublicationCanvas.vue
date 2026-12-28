<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { computeLineJunctions } from '../features/canvas/canvasJunctions'
import { buildSpatialIndex, queryCardsInBounds, queryLinesInBounds } from '../features/canvas/canvasSpatialIndex'
import { useCanvasNavigation } from '../features/canvas/useCanvasNavigation'
import { useCanvasRenderer } from '../features/canvas/useCanvasRenderer'
import { SHADOW_MIN_ZOOM, useCanvasTextures } from '../features/canvas/useCanvasTextures'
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
const canvasRef = ref<HTMLCanvasElement | null>(null)
const canvasOverlayRef = ref<HTMLDivElement | null>(null)
const sourceSvgRef = ref<SVGSVGElement | null>(null)
const renderedZoom = ref(props.settings.zoom)
const LARGE_TREE_THRESHOLD = 40
const CARD_CANVAS_EAGER_MAX_CARDS = 150
const CARD_CANVAS_MAX_CARDS = 50000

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
const canvasActive = computed(() => shouldUseCanvas.value && canvasReady.value && !renderAllForExport.value)
const CARD_RENDER_BATCH_SIZE = 160
const CARD_SETTLE_BATCH_SIZE = 8
const SHADOW_RESTORE_BATCH_SIZE = 8
const renderedCardLimit = ref(Number.POSITIVE_INFINITY)
const shadowCardLimit = ref(Number.POSITIVE_INFINITY)
const renderPanX = ref(props.panX)
const renderPanY = ref(props.panY)
const renderZoom = ref(props.settings.zoom)
const isLargeTree = computed(() => props.layout.cards.length >= LARGE_TREE_THRESHOLD)
const shouldCull = computed(() => isLargeTree.value && !canvasActive.value && !renderAllForExport.value)
const spatialIndex = computed(() => buildSpatialIndex(props.layout))

const {
  isDragging,
  isInertiaActive,
  isZooming,
  viewportWidth,
  viewportHeight,
  localViewport,
  commitViewport,
  setPan,
  updateViewportSize,
  handlePointerDown,
  handlePointerMove,
  handlePointerLeave,
  finishDrag,
  handleWheel,
  handleTouchStart,
  handleTouchMove,
  resetView,
  dispose: disposeNavigation,
} = useCanvasNavigation({
  viewportRef,
  canvasActive,
  layout: () => props.layout,
  publication: () => props.publication,
  spatialIndex: () => spatialIndex.value,
  panX: () => props.panX,
  panY: () => props.panY,
  zoom: () => props.settings.zoom,
  applyLocalViewport: () => applyLocalViewport(),
  refreshRenderWindow: force => refreshRenderWindow(force),
  resizeCanvasBacking: () => resizeCanvasBacking(),
  scheduleCanvasDraw: () => scheduleCanvasDraw(),
  scheduleLazyTextureRefresh: () => scheduleLazyTextureRefresh(),
  onSelectPerson: handleSelect,
  onHoverPerson: handleHoverPerson,
  onUpdateZoom: zoom => emit('update-zoom', zoom),
  onUpdatePanX: panX => emit('update:panX', panX),
  onUpdatePanY: panY => emit('update:panY', panY),
  onZoomInteractionStart: prepareZoomSettle,
  settleZoomInteraction: () => settleZoomInteraction(),
})

const {
  getCanvasViewBounds,
  updateCanvasOverlayViewBox,
  scheduleCanvasDraw,
  resizeCanvasBacking,
  dispose: disposeRenderer,
} = useCanvasRenderer({
  canvasRef,
  canvasOverlayRef,
  viewportRef,
  canvasActive,
  isLazyCanvas,
  viewportWidth,
  viewportHeight,
  localViewport,
  spatialIndex: () => spatialIndex.value,
  layout: () => props.layout,
  publication: () => props.publication,
  settings: () => props.settings,
  hoveredPersonId: () => props.hoveredPersonId,
  activeOverlayPersonIds: () => activeOverlayPersonIds.value,
  cardByPersonId: () => cardByPersonId.value,
  getTexture: personId => getTexture(personId),
  requestVisibleCanvasTextures: (viewLeft, viewRight, viewTop, viewBottom) =>
    requestVisibleCanvasTextures(viewLeft, viewRight, viewTop, viewBottom),
})

const {
  rasterSourceSlots,
  textureSettings,
  textureSettingsKey,
  textureShadowByZoom,
  textureHasShadow,
  getTexture,
  requestVisibleCanvasTextures,
  scheduleLazyTextureRefresh,
  bumpTextureEpochAndSchedule,
  scheduleTextureRebuild,
  setupSourceObserver,
  setupThemeObserver,
  disconnectSourceObserver,
} = useCanvasTextures({
  canvasReady,
  canvasActive,
  shouldUseCanvas,
  isLazyCanvas,
  renderedZoom,
  sourceSvgRef,
  isDragging,
  isInertiaActive,
  isZooming,
  viewportWidth,
  viewportHeight,
  localViewport,
  spatialIndex: () => spatialIndex.value,
  publication: () => props.publication,
  settings: () => props.settings,
  layout: () => props.layout,
  kinshipNotes: () => props.kinshipNotes,
  getCanvasViewBounds: () => getCanvasViewBounds(),
  resizeCanvasBacking: () => resizeCanvasBacking(),
  updateCanvasOverlayViewBox: () => updateCanvasOverlayViewBox(),
  scheduleCanvasDraw: () => scheduleCanvasDraw(),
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
  return queryCardsInBounds(spatialIndex.value, props.layout.cards, renderBounds.value)
}
const renderedLines = computed(() => {
  if (!shouldCull.value) return props.layout.lines
  return queryLinesInBounds(spatialIndex.value, props.layout.lines, renderBounds.value)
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

const junctions = computed(() => (isSu.value ? computeLineJunctions(props.layout.lines) : []))

function cameraTransform(x: number, y: number) {
  const translate = `calc(-50% + ${x}px), calc(-50% + ${y}px)`
  return isLargeTree.value ? `translate(${translate})` : `translate3d(${translate}, 0)`
}

function refreshRenderWindow(force = false) {
  if (canvasActive.value) return false
  const overscanX = viewportOverscanX()
  const overscanY = viewportOverscanY()
  // 平移/缩放的延迟刷新阈值必须由同一份 overscan 推导，保证在已渲染窗口
  // 完全离开视口之前触发刷新（此前固定阈值在小视口或缩小到 0.67 以下时会露出空白）。
  const panThresholdX = Math.min(overscanX, overscanX * 0.5)
  const panThresholdY = Math.min(overscanY, overscanY * 0.5)
  const vw = Math.max(1, viewportWidth.value)
  const vh = Math.max(1, viewportHeight.value)
  const minZoomRatio = Math.max(vw / (vw + overscanX * 2), vh / (vh + overscanY * 2))
  const zoomRatio = localViewport.zoom / renderZoom.value
  const localZoom = Math.max(0.1, localViewport.zoom)
  const localLeft = props.layout.width / 2 + (-vw / 2 - localViewport.panX) / localZoom
  const localRight = props.layout.width / 2 + (vw / 2 - localViewport.panX) / localZoom
  const localTop = props.layout.height / 2 + (-vh / 2 - localViewport.panY) / localZoom
  const localBottom = props.layout.height / 2 + (vh / 2 - localViewport.panY) / localZoom
  const renderedWindowCoversViewport =
    renderBounds.value.left <= localLeft &&
    renderBounds.value.right >= localRight &&
    renderBounds.value.top <= localTop &&
    renderBounds.value.bottom >= localBottom
  if (
    !force &&
    renderedWindowCoversViewport &&
    Math.abs(localViewport.panX - renderPanX.value) < panThresholdX &&
    Math.abs(localViewport.panY - renderPanY.value) < panThresholdY &&
    zoomRatio > minZoomRatio &&
    zoomRatio < 1.5
  )
    return false

  renderPanX.value = localViewport.panX
  renderPanY.value = localViewport.panY
  renderZoom.value = localViewport.zoom
  return true
}

function applyLocalViewport() {
  if (canvasActive.value) {
    updateCanvasOverlayViewBox()
    if (gridRef.value) {
      gridRef.value.style.backgroundPosition = `calc(50% + ${localViewport.panX}px) calc(50% + ${localViewport.panY}px)`
    }
    scheduleLazyTextureRefresh()
    scheduleCanvasDraw()
    return
  }
  cameraRef.value?.style.setProperty('transform', cameraTransform(localViewport.panX, localViewport.panY))
  stageRef.value?.style.setProperty('transform', `scale(${localViewport.zoom / renderedZoom.value})`)
  if (gridRef.value) {
    gridRef.value.style.backgroundPosition = `calc(50% + ${localViewport.panX}px) calc(50% + ${localViewport.panY}px)`
  }
}

let resizeObserver: ResizeObserver | null = null
let renderBatchRafId: number | null = null
let shadowRafId: number | null = null
let zoomSettleToken = 0

onBeforeUnmount(() => {
  disposeNavigation()
  disposeRenderer()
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
  setupThemeObserver()
  setupSourceObserver()
  if (shouldUseCanvas.value) scheduleTextureRebuild()
})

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
    disconnectSourceObserver()
    return
  }
  await nextTick()
  setupSourceObserver()
  resizeCanvasBacking()
  scheduleCanvasDraw()
})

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
  const { panX, panY, zoom } = localViewport
  return {
    x: (card.x + card.width / 2) * zoom * CARD_TO_SCREEN_RATIO + panX,
    y: (card.y + card.height / 2) * zoom * CARD_TO_SCREEN_RATIO + panY,
  }
}

function revealPerson(personId: string, options: RevealPersonOptions = {}) {
  const card = cardByPersonId.value.get(personId)
  if (!card || !viewportRef.value) return false

  const { panX, panY, zoom } = localViewport
  const result = calculateRevealPan({
    viewportWidth: viewportRef.value.clientWidth,
    viewportHeight: viewportRef.value.clientHeight,
    layoutWidth: props.layout.width,
    layoutHeight: props.layout.height,
    zoom,
    panX,
    panY,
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

function prepareZoomSettle() {
  zoomSettleToken += 1
  if (shadowRafId !== null) {
    cancelAnimationFrame(shadowRafId)
    shadowRafId = null
  }
  shadowCardLimit.value = 0
}

function settleZoomInteraction() {
  if (canvasActive.value) {
    renderedZoom.value = localViewport.zoom
    shadowCardLimit.value = Number.POSITIVE_INFINITY
    isZooming.value = false
    emit('update-zoom', localViewport.zoom)
    commitViewport()
    scheduleCanvasDraw()
    if (isLazyCanvas.value) scheduleLazyTextureRefresh()
    return
  }

  renderedZoom.value = localViewport.zoom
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
  emit('update-zoom', localViewport.zoom)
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
