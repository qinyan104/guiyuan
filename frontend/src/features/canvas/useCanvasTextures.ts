import { type ComputedRef, type Ref, computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import type { PositionedCard, PublicationData, PublicationLayout, PublicationSettings } from '../../types/family'
import {
  type CardTexture,
  CardTextureCache,
  type CardTextureRasterEnvironment,
  disposeCardTexture,
  prepareCardTextureEnvironment,
  rasterizeCardTexture,
  rasterizeCardTextures,
} from './cardTextureCache'
import { collectSpatialIndexes, type SpatialIndex } from './canvasSpatialIndex'
import type { LocalViewport } from './useCanvasNavigation'

const TEXTURE_CACHE_MAX_ENTRIES = 1024
const LAZY_TEXTURE_REQUEST_BATCH = 24
const LAZY_TEXTURE_WORKER_BATCH = 1
const LAZY_PHOTO_WAIT_MS = 900
const LAZY_TEXTURE_QUEUE_LIMIT = 32
const LAZY_TEXTURE_RESUME_DELAY = 180

/** 低于该缩放比例时人物卡片纹理不再带阴影。 */
export const SHADOW_MIN_ZOOM = 0.5

export interface TextureRebuildOptions {
  preserveCanvas?: boolean
}

export interface CanvasViewBounds {
  viewLeft: number
  viewRight: number
  viewTop: number
  viewBottom: number
}

export interface CanvasTextureOptions {
  canvasReady: Ref<boolean>
  canvasActive: ComputedRef<boolean>
  shouldUseCanvas: ComputedRef<boolean>
  isLazyCanvas: ComputedRef<boolean>
  renderedZoom: Ref<number>
  sourceSvgRef: Ref<SVGSVGElement | null>
  isDragging: Ref<boolean>
  isInertiaActive: Ref<boolean>
  isZooming: Ref<boolean>
  viewportWidth: Ref<number>
  viewportHeight: Ref<number>
  localViewport: LocalViewport
  spatialIndex: () => SpatialIndex
  publication: () => PublicationData
  settings: () => PublicationSettings
  layout: () => PublicationLayout
  kinshipNotes: () => Record<string, string> | null | undefined
  getCanvasViewBounds: () => CanvasViewBounds
  resizeCanvasBacking: () => void
  updateCanvasOverlayViewBox: () => void
  scheduleCanvasDraw: () => void
}

export function useCanvasTextures(options: CanvasTextureOptions) {
  const { canvasActive, shouldUseCanvas, isLazyCanvas, renderedZoom, sourceSvgRef } = options

  const rasterSourceSlots = ref<Array<PositionedCard | null>>(
    Array.from({ length: LAZY_TEXTURE_QUEUE_LIMIT }, () => null),
  )
  const textureCache = new CardTextureCache(TEXTURE_CACHE_MAX_ENTRIES)
  const textureSettingsKey = computed(() => {
    const settings: Record<string, unknown> = { ...options.settings() }
    delete settings.zoom
    return JSON.stringify(settings)
  })
  const textureSettings = shallowRef(options.settings())
  watch(
    textureSettingsKey,
    () => {
      textureSettings.value = options.settings()
    },
    { immediate: true },
  )

  const textureShadowByZoom = computed(() => renderedZoom.value >= SHADOW_MIN_ZOOM)
  const textureHasShadow = computed(() => textureShadowByZoom.value && options.settings().cardShadowOpacity > 0)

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
  let sourceObserver: MutationObserver | null = null
  let themeObserver: MutationObserver | null = null

  function getTextureScale(): number {
    return Math.min(3, Math.max(2, (window.devicePixelRatio || 1) * 1.75))
  }

  function isCardInCanvasView(card: PositionedCard, bounds: CanvasViewBounds): boolean {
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
    const bounds = options.getCanvasViewBounds()
    const protectedIds = new Set<string>()
    const visibleIndexes = collectSpatialIndexes(
      options.spatialIndex().cards,
      bounds.viewLeft,
      bounds.viewRight,
      bounds.viewTop,
      bounds.viewBottom,
    )
    for (const index of visibleIndexes) {
      const card = options.layout().cards[index]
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
    if (options.isDragging.value || options.isInertiaActive.value || options.isZooming.value) return
    pruneLazyTextures()
    const generation = textureGeneration
    const cards = options.layout().cards
    const visibleIndexes = collectSpatialIndexes(options.spatialIndex().cards, viewLeft, viewRight, viewTop, viewBottom)
    const visibleIds = new Set<string>()
    const candidates: PositionedCard[] = []
    for (const index of visibleIndexes) {
      const card = cards[index]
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
    const { panX, panY, zoom } = options.localViewport
    const layout = options.layout()
    const width = Math.max(1, options.viewportWidth.value)
    const height = Math.max(1, options.viewportHeight.value)
    const viewLeft = layout.width / 2 - (width / 2 + panX) / zoom
    const viewTop = layout.height / 2 - (height / 2 + panY) / zoom
    requestVisibleCanvasTextures(viewLeft, viewLeft + width / zoom, viewTop, viewTop + height / zoom)
  }

  function scheduleLazyTextureRefresh() {
    if (!isLazyCanvas.value) return
    if (lazyTextureRefreshTimer !== null) clearTimeout(lazyTextureRefreshTimer)
    lazyTextureRefreshTimer = setTimeout(() => {
      lazyTextureRefreshTimer = null
      if (!canvasActive.value) return
      if (options.isDragging.value || options.isInertiaActive.value || options.isZooming.value) {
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
    const person = options.publication().people[card.personId]
    if (!options.settings().showPhoto || !person?.avatarUrl) return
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
    if (options.isDragging.value || options.isInertiaActive.value || options.isZooming.value) {
      scheduleLazyTextureRefresh()
      return
    }
    textureProcessingGeneration = generation
    try {
      while (generation === textureGeneration && shouldUseCanvas.value && isLazyCanvas.value) {
        if (textureQueue.length === 0) break
        if (options.isDragging.value || options.isInertiaActive.value || options.isZooming.value) {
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
          if (options.isDragging.value || options.isInertiaActive.value || options.isZooming.value) {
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
        if (options.isDragging.value || options.isInertiaActive.value || options.isZooming.value) {
          scheduleLazyTextureRefresh()
        } else {
          void processTextureQueue(generation)
        }
      } else if (generation === textureGeneration && canvasActive.value) {
        if (options.isDragging.value || options.isInertiaActive.value || options.isZooming.value) {
          scheduleLazyTextureRefresh()
        } else {
          options.scheduleCanvasDraw()
        }
      }
    }
  }

  function cardTextureSignature(card: PositionedCard): string {
    return JSON.stringify({
      card,
      person: options.publication().people[card.personId] ?? null,
      settingsKey: textureSettingsKey.value,
      note: options.kinshipNotes()?.[card.personId] ?? null,
      theme: document.documentElement.getAttribute('data-theme') || 'pure',
      scale: getTextureScale(),
      hasShadow: textureHasShadow.value,
      epoch: textureEpoch,
    })
  }

  function bumpTextureEpochAndSchedule(rebuildOptions: TextureRebuildOptions = {}) {
    textureEpoch += 1
    scheduleTextureRebuild(rebuildOptions)
  }

  function scheduleTextureRebuild(rebuildOptions: TextureRebuildOptions = {}) {
    if (!shouldUseCanvas.value) {
      textureGeneration += 1
      options.canvasReady.value = false
      return
    }
    // Lazy canvases (and theme switches) keep the canvas layer mounted while textures rebuild.
    // Falling back to the full SVG tree here causes a large main-thread stall on big trees.
    const keepCanvasActive =
      options.canvasReady.value &&
      shouldUseCanvas.value &&
      (rebuildOptions.preserveCanvas === true || isLazyCanvas.value)
    textureGeneration += 1
    if (!keepCanvasActive) options.canvasReady.value = false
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
      lazyTextureEnvironment = prepareCardTextureEnvironment(source, options.settings(), getTextureScale())
      options.canvasReady.value = true
      options.resizeCanvasBacking()
      await nextTick()
      options.updateCanvasOverlayViewBox()
      options.scheduleCanvasDraw()
    } catch (error) {
      if (generation === textureGeneration) {
        console.error('Canvas 大谱纹理环境初始化失败，继续使用 SVG 渲染。', error)
        options.canvasReady.value = false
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
        cards: options.layout().cards,
        settings: options.settings(),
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
      options.resizeCanvasBacking()
      options.canvasReady.value = true
      await nextTick()
      options.updateCanvasOverlayViewBox()
      options.scheduleCanvasDraw()
    } catch (error) {
      if (generation === textureGeneration) {
        console.error('Canvas 纹理生成失败，继续使用 SVG 渲染。', error)
        options.canvasReady.value = false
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

  function disconnectSourceObserver() {
    sourceObserver?.disconnect()
    sourceObserver = null
  }

  function getTexture(personId: string): CardTexture | undefined {
    return textures.get(personId)
  }

  onBeforeUnmount(() => {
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
    sourceObserver?.disconnect()
    sourceObserver = null
    themeObserver?.disconnect()
    themeObserver = null
    textureCache.clear()
    textures.forEach(texture => {
      disposeCardTexture(texture)
    })
    textures.clear()
    textureGeneration += 1
  })

  return {
    rasterSourceSlots,
    textureCache,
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
  }
}
