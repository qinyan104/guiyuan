import { type ComputedRef, type Ref, ref, watch } from 'vue'
import type { PublicationData, PublicationLayout } from '../../types/family'
import { collectSpatialIndexes, type SpatialIndex } from './canvasSpatialIndex'

const DRAG_SELECT_THRESHOLD = 5
const INERTIA_FRICTION = 0.94
const INERTIA_STOP_THRESHOLD = 0.5
const ZOOM_IDLE_DELAY = 280

/** 画布局部视口：平移/缩放先写入局部状态，手势结束后再回传给父组件。 */
export interface LocalViewport {
  readonly panX: number
  readonly panY: number
  readonly zoom: number
}

export interface CanvasNavigationOptions {
  viewportRef: Ref<HTMLDivElement | null>
  canvasActive: ComputedRef<boolean>
  layout: () => PublicationLayout
  publication: () => PublicationData
  spatialIndex: () => SpatialIndex
  panX: () => number
  panY: () => number
  zoom: () => number
  applyLocalViewport: () => void
  refreshRenderWindow: (force?: boolean) => boolean
  resizeCanvasBacking: () => void
  scheduleCanvasDraw: () => void
  scheduleLazyTextureRefresh: () => void
  onSelectPerson: (personId: string) => void
  onHoverPerson: (personId: string | null) => void
  onUpdateZoom: (zoom: number) => void
  onUpdatePanX: (panX: number) => void
  onUpdatePanY: (panY: number) => void
  onZoomInteractionStart: () => void
  settleZoomInteraction: () => void
}

export function useCanvasNavigation(options: CanvasNavigationOptions) {
  const { viewportRef, canvasActive } = options

  const isDragging = ref(false)
  const isInertiaActive = ref(false)
  const isZooming = ref(false)
  const viewportWidth = ref(typeof window === 'undefined' ? 1280 : window.innerWidth)
  const viewportHeight = ref(typeof window === 'undefined' ? 720 : window.innerHeight)

  let localPanX = options.panX()
  let localPanY = options.panY()
  let localZoom = options.zoom()

  const localViewport: LocalViewport = {
    get panX() {
      return localPanX
    },
    get panY() {
      return localPanY
    },
    get zoom() {
      return localZoom
    },
  }

  let pendingSelectPersonId = ''
  let dragStartX = 0
  let dragStartY = 0
  let panStartX = 0
  let panStartY = 0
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

  function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value))
  }

  function commitViewport() {
    if (localPanX !== options.panX()) options.onUpdatePanX(localPanX)
    if (localPanY !== options.panY()) options.onUpdatePanY(localPanY)
  }

  function setPan(x: number, y: number, commit = false) {
    localPanX = x
    localPanY = y
    options.applyLocalViewport()
    options.refreshRenderWindow()
    if (commit) commitViewport()
  }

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
    if (canvasActive.value) options.resizeCanvasBacking()
    else options.refreshRenderWindow(true)
  }

  function findCardAtClientPoint(clientX: number, clientY: number): string | null {
    const layout = options.layout()
    if (!layout.cards.length) return null
    const x = clientX - viewportLeft
    const y = clientY - viewportTop
    const worldX = layout.width / 2 + (x - viewportWidth.value / 2 - localPanX) / localZoom
    const worldY = layout.height / 2 + (y - viewportHeight.value / 2 - localPanY) / localZoom
    const candidates = collectSpatialIndexes(options.spatialIndex().cards, worldX, worldX, worldY, worldY)
    for (let index = candidates.length - 1; index >= 0; index -= 1) {
      const card = layout.cards[candidates[index]]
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
    options.onHoverPerson(personId)
  }

  function handlePointerLeave() {
    if (!canvasActive.value) return
    hoveredCanvasPersonId = null
    options.onHoverPerson(null)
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
        if (canvasActive.value) options.scheduleCanvasDraw()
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
      options.onSelectPerson(selectPersonId)
    } else if (totalDrag > DRAG_SELECT_THRESHOLD) {
      startInertia()
    } else {
      commitViewport()
      if (canvasActive.value) options.scheduleCanvasDraw()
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

    options.settleZoomInteraction()
  }

  function beginZoomInteraction() {
    options.onZoomInteractionStart()
    isZooming.value = true
    if (zoomIdleTimer !== null) clearTimeout(zoomIdleTimer)
    zoomIdleTimer = setTimeout(finishZoomInteraction, ZOOM_IDLE_DELAY)
  }

  function applyWheelDelta(deltaY: number, clientX: number, clientY: number) {
    if (!viewportRef.value) return
    const layout = options.layout()
    const currentZoom = localZoom
    const nextZoom = clamp(Number((currentZoom * Math.exp(-deltaY * 0.0016)).toFixed(2)), 0.1, 1.35)
    if (nextZoom === currentZoom) return

    const width = viewportWidth.value
    const height = viewportHeight.value
    const pointerX = clientX - viewportLeft
    const pointerY = clientY - viewportTop
    const worldX = layout.width / 2 + (pointerX - width / 2 - localPanX) / currentZoom
    const worldY = layout.height / 2 + (pointerY - height / 2 - localPanY) / currentZoom
    const nextPanX = pointerX - width / 2 - (worldX - layout.width / 2) * nextZoom
    const nextPanY = pointerY - height / 2 - (worldY - layout.height / 2) * nextZoom

    localZoom = nextZoom
    localPanX = nextPanX
    localPanY = nextPanY
    options.applyLocalViewport()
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
      if (pinchStartDist <= 0 || localZoom <= 0) return
      const layout = options.layout()
      const dx = event.touches[0].clientX - event.touches[1].clientX
      const dy = event.touches[0].clientY - event.touches[1].clientY
      const dist = Math.hypot(dx, dy)
      if (!Number.isFinite(dist) || dist <= 0) return
      const scale = dist / pinchStartDist
      const nextZoom = clamp(Number((pinchStartZoom * scale).toFixed(2)), 0.1, 1.35)

      if (!Number.isFinite(nextZoom) || nextZoom === localZoom || !viewportRef.value) return

      const rect = viewportRef.value.getBoundingClientRect()
      const midX = pinchMidX - rect.left
      const midY = pinchMidY - rect.top
      const worldX = layout.width / 2 + (midX - rect.width / 2 - localPanX) / localZoom
      const worldY = layout.height / 2 + (midY - rect.height / 2 - localPanY) / localZoom

      const nextPanX = midX - rect.width / 2 - (worldX - layout.width / 2) * nextZoom
      const nextPanY = midY - rect.height / 2 - (worldY - layout.height / 2) * nextZoom

      localZoom = nextZoom
      beginZoomInteraction()
      setPan(nextPanX, nextPanY, true)
      options.onUpdateZoom(nextZoom)
    }
  }

  function resetView() {
    const layout = options.layout()
    if (!layout.cards.length) {
      setPan(0, 0, true)
      return
    }
    const publication = options.publication()
    const focusFamily = publication.families[publication.focusFamilyId]
    const rootPersonId = focusFamily?.adults.find(adultId => Boolean(adultId))
    const rootCard =
      (rootPersonId ? layout.cards.find(card => card.personId === rootPersonId) : undefined) ??
      layout.cards.reduce((min, card) => {
        if (card.y !== min.y) return card.y < min.y ? card : min
        return card.x < min.x ? card : min
      })
    const cx = rootCard.x + rootCard.width / 2
    const cy = rootCard.y + rootCard.height / 2
    setPan((layout.width / 2 - cx) * localZoom, (layout.height / 2 - cy) * localZoom, true)
  }

  watch(
    () => [options.panX(), options.panY()],
    () => {
      if (localPanX === options.panX() && localPanY === options.panY()) return
      localPanX = options.panX()
      localPanY = options.panY()
      options.applyLocalViewport()
      options.refreshRenderWindow()
    },
  )

  watch(options.zoom, zoom => {
    if (zoom === localZoom) return
    localZoom = zoom
    beginZoomInteraction()
    options.applyLocalViewport()
    options.refreshRenderWindow()
  })

  function dispose() {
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
  }

  return {
    isDragging,
    isInertiaActive,
    isZooming,
    viewportWidth,
    viewportHeight,
    localViewport,
    commitViewport,
    setPan,
    updateViewportSize,
    findCardAtClientPoint,
    beginZoomInteraction,
    handlePointerDown,
    handlePointerMove,
    handlePointerLeave,
    finishDrag,
    handleWheel,
    handleTouchStart,
    handleTouchMove,
    resetView,
    dispose,
  }
}
