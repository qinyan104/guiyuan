import { computed, onBeforeUnmount, ref, type Ref } from 'vue'
import type { GujiLayoutMode, GujiPaperSize } from './bookGujiHtmlExport'
import type { TypstPaperSize } from './bookTypstExport'

export const BOOK_MIN_ZOOM = 0.4
export const BOOK_MAX_ZOOM = 2.2
const ZOOM_STEP = 0.1

export type BookZoomTarget = 'modern' | 'guji'

export function useBookPreviewZoom(options: {
  activeTarget: Ref<BookZoomTarget | null>
  modernFrame: Ref<HTMLIFrameElement | null>
  gujiFrame: Ref<HTMLIFrameElement | null>
  modernPaper: Ref<TypstPaperSize>
  gujiPaper: Ref<GujiPaperSize>
  gujiLayoutMode?: Ref<GujiLayoutMode>
}) {
  const modernReady = ref(false)
  const gujiReady = ref(false)
  const modernZoom = ref(1)
  const gujiZoom = ref(1)

  let detachModernListeners: (() => void) | null = null
  let detachGujiListeners: (() => void) | null = null
  const savedScroll: Record<BookZoomTarget, { x: number; y: number }> = {
    modern: { x: 0, y: 0 },
    guji: { x: 0, y: 0 },
  }

  function restoreFrameScroll(frame: HTMLIFrameElement | null, target: BookZoomTarget) {
    const pos = savedScroll[target]
    if (pos.x === 0 && pos.y === 0) return
    const apply = () => {
      try {
        const win = frame?.contentWindow
        const doc = frame?.contentDocument
        if (!win || !doc || typeof win.scrollTo !== 'function') return
        const maxY = Math.max(0, (doc.documentElement?.scrollHeight ?? 0) - win.innerHeight)
        const maxX = Math.max(0, (doc.documentElement?.scrollWidth ?? 0) - win.innerWidth)
        win.scrollTo(Math.min(pos.x, maxX), Math.min(pos.y, maxY))
      } catch {
        // 忽略已卸载的 iframe
      }
    }
    // 同步立刻恢复滚动位置，避免先闪一帧第 1 页再跳回
    apply()
    try {
      const h = frame?.contentDocument?.documentElement?.scrollHeight ?? 0
      if (h === 0 && typeof requestAnimationFrame === 'function') requestAnimationFrame(apply)
    } catch {
      // 忽略不可访问的 iframe
    }
  }

  const isZoomable = computed(() => options.activeTarget.value !== null)
  const activeZoom = computed(() => (options.activeTarget.value === 'guji' ? gujiZoom.value : modernZoom.value))
  const activeZoomPercent = computed(() => `${Math.round(activeZoom.value * 100)}%`)

  function clampZoom(value: number): number {
    return Math.round(Math.min(BOOK_MAX_ZOOM, Math.max(BOOK_MIN_ZOOM, value)) * 100) / 100
  }

  function applyFrameZoom(
    frame: HTMLIFrameElement | null,
    cssVar: '--page-zoom' | '--leaf-zoom',
    nextZoom: number,
    prevZoom?: number,
  ) {
    try {
      const win = frame?.contentWindow
      const doc = frame?.contentDocument
      const root = doc?.documentElement
      if (!root) return
      const ratio = prevZoom && prevZoom > 0 ? nextZoom / prevZoom : 1
      const centerY = win && ratio !== 1 ? (win.scrollY + win.innerHeight / 2) * ratio - win.innerHeight / 2 : null
      const centerX = win && ratio !== 1 ? (win.scrollX + win.innerWidth / 2) * ratio - win.innerWidth / 2 : null
      root.style.setProperty(cssVar, String(nextZoom))
      if (win && centerY !== null && centerX !== null && typeof win.scrollTo === 'function') {
        win.scrollTo(Math.max(0, centerX), Math.max(0, centerY))
      }
    } catch {
      // 忽略不可访问或已卸载的 iframe
    }
  }

  function setZoomForTarget(target: BookZoomTarget, next: number) {
    const clamped = clampZoom(next)
    if (target === 'modern') {
      const prev = modernZoom.value
      modernZoom.value = clamped
      applyFrameZoom(options.modernFrame.value, '--page-zoom', clamped, prev)
    } else {
      const prev = gujiZoom.value
      gujiZoom.value = clamped
      applyFrameZoom(options.gujiFrame.value, '--leaf-zoom', clamped, prev)
    }
  }

  function zoomIn() {
    const target = options.activeTarget.value ?? 'modern'
    setZoomForTarget(target, (target === 'guji' ? gujiZoom.value : modernZoom.value) + ZOOM_STEP)
  }

  function zoomOut() {
    const target = options.activeTarget.value ?? 'modern'
    setZoomForTarget(target, (target === 'guji' ? gujiZoom.value : modernZoom.value) - ZOOM_STEP)
  }

  function resetZoom() {
    const target = options.activeTarget.value ?? 'modern'
    setZoomForTarget(target, 1)
  }

  function fitToStage() {
    const target = options.activeTarget.value ?? 'modern'
    const frame = target === 'guji' ? options.gujiFrame.value : options.modernFrame.value
    if (!frame) return
    const availW = Math.max(200, frame.clientWidth - 48)
    const availH = Math.max(200, frame.clientHeight - 48)
    const mmToPx = 96 / 25.4
    const fallbackSize =
      target === 'guji'
        ? options.gujiLayoutMode?.value === 'single'
          ? options.gujiPaper.value === 'b5'
            ? { w: 154 * mmToPx, h: 224 * mmToPx }
            : { w: 182 * mmToPx, h: 266 * mmToPx }
          : options.gujiPaper.value === 'b5'
            ? { w: 214 * mmToPx, h: 154 * mmToPx }
            : { w: 248 * mmToPx, h: 182 * mmToPx }
        : options.modernPaper.value === 'b5'
          ? { w: 182 * mmToPx, h: 257 * mmToPx }
          : { w: 210 * mmToPx, h: 297 * mmToPx }

    let pageW = fallbackSize.w
    let pageH = fallbackSize.h
    try {
      const selector = target === 'guji' ? '.book-leaf' : '.book-page'
      const el = frame.contentDocument?.querySelector<HTMLElement>(selector)
      if (el && el.offsetWidth > 0 && el.offsetHeight > 0) {
        pageW = el.offsetWidth
        pageH = el.offsetHeight
      }
    } catch {
      // 兜底使用物理开本换算尺寸
    }
    const fitted = Math.min(availW / pageW, availH / pageH, 1.5)
    setZoomForTarget(target, fitted)
  }

  function attachFrameListeners(frame: HTMLIFrameElement | null, target: BookZoomTarget): (() => void) | null {
    try {
      const win = frame?.contentWindow
      if (!win || typeof win.addEventListener !== 'function') return null

      const onWheel = (event: WheelEvent) => {
        if (!event.ctrlKey && !event.metaKey) return
        event.preventDefault()
        const current = target === 'guji' ? gujiZoom.value : modernZoom.value
        const delta = Math.abs(event.deltaY) >= 40 ? (event.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP) : -event.deltaY * 0.008
        setZoomForTarget(target, current + delta)
      }

      const onKeydown = (event: KeyboardEvent) => {
        if (!event.ctrlKey && !event.metaKey) return
        if (event.key === '=' || event.key === '+') {
          event.preventDefault()
          setZoomForTarget(target, (target === 'guji' ? gujiZoom.value : modernZoom.value) + ZOOM_STEP)
        } else if (event.key === '-') {
          event.preventDefault()
          setZoomForTarget(target, (target === 'guji' ? gujiZoom.value : modernZoom.value) - ZOOM_STEP)
        } else if (event.key === '0') {
          event.preventDefault()
          setZoomForTarget(target, 1)
        }
      }

      const onScroll = () => {
        savedScroll[target] = {
          x: Math.max(0, win.scrollX || 0),
          y: Math.max(0, win.scrollY || 0),
        }
      }

      win.addEventListener('wheel', onWheel, { passive: false })
      win.addEventListener('keydown', onKeydown)
      win.addEventListener('scroll', onScroll, { passive: true })
      return () => {
        try {
          win.removeEventListener('wheel', onWheel)
          win.removeEventListener('keydown', onKeydown)
          win.removeEventListener('scroll', onScroll)
        } catch {
          // iframe 已销毁
        }
      }
    } catch {
      return null
    }
  }

  function onModernFrameLoad() {
    modernReady.value = true
    detachModernListeners?.()
    applyFrameZoom(options.modernFrame.value, '--page-zoom', modernZoom.value)
    restoreFrameScroll(options.modernFrame.value, 'modern')
    detachModernListeners = attachFrameListeners(options.modernFrame.value, 'modern')
  }

  function onGujiFrameLoad() {
    gujiReady.value = true
    detachGujiListeners?.()
    applyFrameZoom(options.gujiFrame.value, '--leaf-zoom', gujiZoom.value)
    restoreFrameScroll(options.gujiFrame.value, 'guji')
    detachGujiListeners = attachFrameListeners(options.gujiFrame.value, 'guji')
  }

  onBeforeUnmount(() => {
    detachModernListeners?.()
    detachGujiListeners?.()
  })

  return {
    modernReady,
    gujiReady,
    isZoomable,
    activeZoom,
    activeZoomPercent,
    zoomIn,
    zoomOut,
    resetZoom,
    fitToStage,
    onModernFrameLoad,
    onGujiFrameLoad,
  }
}
