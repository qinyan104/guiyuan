export interface SavedCanvasViewport {
  zoom: number
  panX: number
  panY: number
}

const STORAGE_PREFIX = 'guiyuan:canvas-viewport:'
const MIN_ZOOM = 0.1
const MAX_ZOOM = 1.35

function getStorageKey(publicationId: number): string {
  return `${STORAGE_PREFIX}${publicationId}`
}

function isValidViewport(value: unknown): value is SavedCanvasViewport {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Partial<SavedCanvasViewport>
  return (
    typeof candidate.zoom === 'number' &&
    Number.isFinite(candidate.zoom) &&
    candidate.zoom >= MIN_ZOOM &&
    candidate.zoom <= MAX_ZOOM &&
    typeof candidate.panX === 'number' &&
    Number.isFinite(candidate.panX) &&
    typeof candidate.panY === 'number' &&
    Number.isFinite(candidate.panY)
  )
}

export function loadCanvasViewport(publicationId: number): SavedCanvasViewport | null {
  if (!Number.isInteger(publicationId) || publicationId <= 0) return null
  try {
    const raw = localStorage.getItem(getStorageKey(publicationId))
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!isValidViewport(parsed)) return null
    return {
      zoom: Number(parsed.zoom.toFixed(4)),
      panX: Math.round(parsed.panX * 100) / 100,
      panY: Math.round(parsed.panY * 100) / 100,
    }
  } catch {
    return null
  }
}

export function saveCanvasViewport(publicationId: number, viewport: SavedCanvasViewport): void {
  if (!Number.isInteger(publicationId) || publicationId <= 0) return
  if (!isValidViewport(viewport)) return
  try {
    localStorage.setItem(
      getStorageKey(publicationId),
      JSON.stringify({
        zoom: Number(viewport.zoom.toFixed(4)),
        panX: Math.round(viewport.panX * 100) / 100,
        panY: Math.round(viewport.panY * 100) / 100,
      }),
    )
  } catch {
    /* ignore storage quota / privacy mode errors */
  }
}
