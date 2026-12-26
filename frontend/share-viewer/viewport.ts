import type { ViewportInteraction } from './types'
import { closestTarget } from './dom'

export function setupInteraction(viewport: HTMLElement, camera: HTMLElement): ViewportInteraction {
  let zoom = 1
  let panX = 0
  let panY = 0
  const svg = camera.querySelector('svg')
  const parts = svg?.getAttribute('viewBox')?.split(/[\s,]+/) || []
  const width = Number.parseFloat(parts[2]) || 0
  const height = Number.parseFloat(parts[3]) || 0

  function updateTransform(): void {
    camera.style.transform = `translate(${panX}px,${panY}px)`
    if (svg && width > 0 && height > 0) {
      svg.setAttribute('width', (width * zoom).toFixed(2))
      svg.setAttribute('height', (height * zoom).toFixed(2))
    }
  }

  function fitToView(): void {
    if (width > 0 && height > 0 && viewport.clientWidth > 0 && viewport.clientHeight > 0) {
      const fitted = Math.min(viewport.clientWidth / width, viewport.clientHeight / height) * 0.92
      zoom = Number.isFinite(fitted) && fitted > 0 ? fitted : 1
      panX = (viewport.clientWidth - width * zoom) / 2
      panY = (viewport.clientHeight - height * zoom) / 2
    } else if (!Number.isFinite(zoom) || zoom <= 0) {
      zoom = 1
    }
    updateTransform()
  }

  function zoomAt(targetZoom: number, x: number, y: number): void {
    const safeZoom = Number.isFinite(zoom) && zoom > 0 ? zoom : 1
    const safeTarget = Number.isFinite(targetZoom) && targetZoom > 0 ? targetZoom : safeZoom
    const nextZoom = Math.min(5, Math.max(0.1, safeTarget))
    panX = x - (x - panX) * (nextZoom / safeZoom)
    panY = y - (y - panY) * (nextZoom / safeZoom)
    zoom = nextZoom
    updateTransform()
  }

  function focusPersonCard(personId: string): void {
    try {
      const safeId = personId.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
      const card = camera.querySelector<SVGGraphicsElement>(`[data-person-id="${safeId}"]`)
      if (!card) return
      const bounds = card.getBBox()
      zoom = Math.min(5, Math.max(zoom, 1.15))
      panX = viewport.clientWidth / 2 - (bounds.x + bounds.width / 2) * zoom
      panY = viewport.clientHeight / 2 - (bounds.y + bounds.height / 2) * zoom
      updateTransform()
    } catch {
      // A card may be absent or have no measurable SVG geometry.
    }
  }

  fitToView()
  document.getElementById('zoom-in-btn')?.addEventListener('click', () => {
    zoomAt(zoom * 1.25, viewport.clientWidth / 2, viewport.clientHeight / 2)
  })
  document.getElementById('zoom-out-btn')?.addEventListener('click', () => {
    zoomAt(zoom * 0.8, viewport.clientWidth / 2, viewport.clientHeight / 2)
  })
  document.getElementById('zoom-reset-btn')?.addEventListener('click', fitToView)
  viewport.addEventListener(
    'wheel',
    event => {
      event.preventDefault()
      const rect = viewport.getBoundingClientRect()
      zoomAt(zoom * (event.deltaY > 0 ? 0.9 : 1.1), event.clientX - rect.left, event.clientY - rect.top)
    },
    { passive: false },
  )

  let dragging = false
  let pinching = false
  let startX = 0
  let startY = 0
  let startPanX = 0
  let startPanY = 0
  viewport.addEventListener('pointerdown', event => {
    if (pinching || closestTarget(event, '.person-card, #zoom-controls')) return
    dragging = true
    startX = event.clientX
    startY = event.clientY
    startPanX = panX
    startPanY = panY
    viewport.setPointerCapture(event.pointerId)
  })
  viewport.addEventListener('pointermove', event => {
    if (!dragging || pinching) return
    panX = startPanX + event.clientX - startX
    panY = startPanY + event.clientY - startY
    updateTransform()
  })
  viewport.addEventListener('pointerup', () => {
    dragging = false
  })
  viewport.addEventListener('pointercancel', () => {
    dragging = false
  })

  let lastTouchDistance = 0
  const touchDistance = (touches: TouchList): number =>
    Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY)
  viewport.addEventListener('touchstart', event => {
    if (event.touches.length === 2) {
      pinching = true
      dragging = false
      lastTouchDistance = touchDistance(event.touches)
    }
  })
  viewport.addEventListener(
    'touchmove',
    event => {
      if (event.touches.length !== 2 || lastTouchDistance <= 0) return
      event.preventDefault()
      const distance = touchDistance(event.touches)
      const rect = viewport.getBoundingClientRect()
      const midX = (event.touches[0].clientX + event.touches[1].clientX) / 2 - rect.left
      const midY = (event.touches[0].clientY + event.touches[1].clientY) / 2 - rect.top
      zoomAt(zoom * (distance / lastTouchDistance), midX, midY)
      lastTouchDistance = distance
    },
    { passive: false },
  )
  viewport.addEventListener('touchend', event => {
    if (event.touches.length < 2) {
      pinching = false
      lastTouchDistance = 0
    }
  })

  let lastTapTime = 0
  camera.addEventListener('click', event => {
    const personId = closestTarget(event, '[data-person-id]')?.getAttribute('data-person-id')
    if (!personId) return
    const now = Date.now()
    if (now - lastTapTime < 350) {
      event.preventDefault()
      event.stopPropagation()
      focusPersonCard(personId)
    }
    lastTapTime = now
  })
  return { focusPersonCard, fitToView }
}
