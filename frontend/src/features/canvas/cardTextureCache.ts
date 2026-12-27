import { fetchBinaryResource } from '../../api/http'
import type { PositionedCard, PublicationSettings } from '../../types/family'

export interface CardTexture {
  personId: string
  image: HTMLImageElement | ImageBitmap
  /** layout-space bounds of the texture, including shadow padding */
  x: number
  y: number
  width: number
  height: number
}

/** ImageBitmap 必须显式 close 才能归还位图占用的原生内存；HTMLImageElement 无需处理。 */
export function disposeTextureImage(image: HTMLImageElement | ImageBitmap | null | undefined) {
  if (!image) return
  const close = (image as { close?: unknown }).close
  if (typeof close === 'function') {
    close.call(image)
  }
}

/** 释放一个纹理的底层位图；对普通图片纹理是空操作。 */
export function disposeCardTexture(texture: CardTexture | null | undefined) {
  disposeTextureImage(texture?.image)
}

interface CacheEntry {
  signature: string
  texture: CardTexture
}

const SHADOW_PADDING = 40

export const DATA_URL_CACHE_MAX_ENTRIES = 64

function nestedRules(rule: CSSRule): CSSRuleList | null {
  const nested = (rule as CSSRule & { cssRules?: CSSRuleList }).cssRules
  return nested && nested.length > 0 ? nested : null
}

function collectMatchingRules(rules: CSSRuleList, output: string[]) {
  for (const rule of Array.from(rules)) {
    const nested = nestedRules(rule)
    if (nested) {
      collectMatchingRules(nested, output)
      continue
    }
    const cssText = rule.cssText
    if (cssText.includes('person-card') || cssText.includes('card-seal') || cssText.startsWith('@font-face')) {
      output.push(cssText)
    }
  }
}

function collectCssVariables(element: Element): string {
  const computed = getComputedStyle(element)
  const names = new Set<string>()
  const collectDeclarations = (rules: CSSRuleList) => {
    for (const rule of Array.from(rules)) {
      const nested = nestedRules(rule)
      if (nested) {
        collectDeclarations(nested)
        continue
      }
      for (const match of rule.cssText.matchAll(/(--[\w-]+)\s*:/g)) names.add(match[1])
    }
  }
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      collectDeclarations(sheet.cssRules)
    } catch {
      // Cross-origin stylesheets are skipped.
    }
  }
  const vars = [...names]
    .map(name => [name, computed.getPropertyValue(name).trim()] as const)
    .filter(([, value]) => value.length > 0)
    .map(([name, value]) => `${name}:${value}`)
  return `:root{${vars.join(';')}}`
}

function getCurrentTheme(): string {
  return document.documentElement.getAttribute('data-theme') || 'pure'
}

async function toDataUrl(url: string): Promise<string | null> {
  try {
    const blob = await fetchBinaryResource(url)
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(blob)
    })
  } catch {
    return null
  }
}

export async function inlineImages(element: Element, dataUrlCache: Map<string, Promise<string | null>>) {
  const images = Array.from(element.querySelectorAll('image'))
  await Promise.all(
    images.map(async image => {
      // 优先读取原始照片地址（如 /api/photos/:id），避免依赖尚未完成或可能被释放的 blob: 显示租约。
      const originalUrl = image.getAttribute('data-original-photo-url')?.trim()
      const href =
        originalUrl || image.getAttribute('href') || image.getAttributeNS('http://www.w3.org/1999/xlink', 'href')
      if (!href) return
      if (href.startsWith('data:')) {
        image.setAttribute('href', href)
        return
      }
      let pending = dataUrlCache.get(href)
      if (!pending) {
        // 缓存必须有上限：不同人物照片各自占一条，长队列连续栅格化时不能无限增长。
        while (dataUrlCache.size >= DATA_URL_CACHE_MAX_ENTRIES) {
          const oldest = dataUrlCache.keys().next().value
          if (oldest === undefined) break
          dataUrlCache.delete(oldest)
        }
        pending = toDataUrl(href)
        dataUrlCache.set(href, pending)
      }
      const dataUrl = await pending
      if (dataUrl) image.setAttribute('href', dataUrl)
      else image.removeAttribute('href')
    }),
  )
}

export interface CardTextureRasterEnvironment {
  cssText: string
  shadowColor: string
  shadowOpacity: number
  theme: string
  dataUrlCache: Map<string, Promise<string | null>>
  textureScale: number
}

function prepareRasterEnvironment(
  sourceSvg: SVGSVGElement,
  settings: PublicationSettings,
  textureScale: number,
): CardTextureRasterEnvironment {
  const cssRules: string[] = []
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      collectRules(sheet.cssRules, cssRules)
    } catch {
      // Cross-origin stylesheets are skipped.
    }
  }
  const theme = getCurrentTheme()
  const shadowColor = getComputedStyle(sourceSvg).getPropertyValue('--color-neutral-8').trim() || '#6d4f31'
  return {
    cssText: `${collectCssVariables(sourceSvg)}${cssRules.join('\n')}`,
    shadowColor,
    shadowOpacity: settings.cardShadowOpacity / 100,
    theme,
    dataUrlCache: new Map(),
    textureScale,
  }
}

function collectRules(rules: CSSRuleList, output: string[]) {
  collectMatchingRules(rules, output)
}

async function buildStandaloneSvg(
  sourceSvg: SVGSVGElement,
  card: PositionedCard,
  environment: CardTextureRasterEnvironment,
): Promise<{ source: string; pixelWidth: number; pixelHeight: number }> {
  const cardElement = sourceSvg.querySelector<SVGGElement>(
    `.person-card[data-person-id="${CSS.escape(card.personId)}"]`,
  )
  if (!cardElement) throw new Error(`找不到人物卡片：${card.personId}`)

  const clone = cardElement.cloneNode(true) as SVGGElement
  await inlineImages(clone, environment.dataUrlCache)

  const padding = SHADOW_PADDING
  const viewX = card.x - padding
  const viewY = card.y - padding
  const viewWidth = card.width + padding * 2
  const viewHeight = card.height + padding * 2
  const pixelWidth = Math.ceil(viewWidth * environment.textureScale)
  const pixelHeight = Math.ceil(viewHeight * environment.textureScale)
  const safeCssText = environment.cssText.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  const safeTheme = environment.theme.replaceAll('"', '&quot;').replaceAll('&', '&amp;').replaceAll('<', '&lt;')

  const source = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" data-theme="${safeTheme}" width="${pixelWidth}" height="${pixelHeight}" viewBox="${viewX} ${viewY} ${viewWidth} ${viewHeight}"><style>${safeCssText}</style><defs><filter id="cardShadow" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="6" stdDeviation="8" flood-color="${environment.shadowColor}" flood-opacity="${environment.shadowOpacity}"/></filter></defs>${new XMLSerializer().serializeToString(clone)}</svg>`
  return { source, pixelWidth, pixelHeight }
}

// 预栅格化，避免每次缩放都以不同尺寸重绘 SVG 图像；无法创建位图时保留原始图像。
async function loadRasterizedTexture(
  image: HTMLImageElement,
  pixelWidth: number,
  pixelHeight: number,
): Promise<HTMLImageElement | ImageBitmap> {
  try {
    if (typeof OffscreenCanvas !== 'undefined') {
      const bitmapCanvas = new OffscreenCanvas(pixelWidth, pixelHeight)
      const bitmapContext = bitmapCanvas.getContext('2d')
      if (!bitmapContext) return image
      bitmapContext.drawImage(image, 0, 0, pixelWidth, pixelHeight)
      return bitmapCanvas.transferToImageBitmap()
    }
    if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') return image
    const bitmapCanvas = document.createElement('canvas')
    bitmapCanvas.width = pixelWidth
    bitmapCanvas.height = pixelHeight
    const bitmapContext = bitmapCanvas.getContext('2d')
    if (!bitmapContext) return image
    bitmapContext.drawImage(image, 0, 0, pixelWidth, pixelHeight)
    return await createImageBitmap(bitmapCanvas)
  } catch {
    return image
  }
}

async function loadSvgImage(
  source: string,
  pixelWidth: number,
  pixelHeight: number,
): Promise<HTMLImageElement | ImageBitmap> {
  const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const image = new Image()
    image.decoding = 'async'
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('SVG 纹理加载失败'))
      image.src = url
    })
    await image.decode().catch(() => undefined)
    return await loadRasterizedTexture(image, pixelWidth, pixelHeight)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export class CardTextureCache {
  private readonly entries = new Map<string, CacheEntry>()

  constructor(private readonly maxEntries = 320) {}

  get size() {
    return this.entries.size
  }

  get(personId: string, signature: string): CardTexture | undefined {
    const entry = this.entries.get(personId)
    if (!entry || entry.signature !== signature) return undefined
    this.entries.delete(personId)
    this.entries.set(personId, entry)
    return entry.texture
  }

  set(personId: string, signature: string, texture: CardTexture, options: { evict?: boolean } = {}) {
    this.entries.delete(personId)
    this.entries.set(personId, { signature, texture })
    if (options.evict !== false) this.evictTo(this.maxEntries)
  }

  /** 移除指定人物的缓存条目（可限定为特定纹理实例），返回被移除的纹理。 */
  remove(personId: string, texture?: CardTexture): CardTexture | undefined {
    const entry = this.entries.get(personId)
    if (!entry) return undefined
    if (texture && entry.texture !== texture) return undefined
    this.entries.delete(personId)
    return entry.texture
  }

  /**
   * Evicts least-recently-used entries down to the cap.
   * Non-protected entries are evicted first; if the protected set alone still
   * exceeds the cap (very large viewport), the oldest protected entries are
   * evicted as well so the cache stays strictly bounded.
   */
  trim(protectedIds?: ReadonlySet<string>): string[] {
    const evicted: string[] = []
    while (this.entries.size > this.maxEntries) {
      let oldestKey: string | undefined
      for (const key of this.entries.keys()) {
        if (!protectedIds?.has(key)) {
          oldestKey = key
          break
        }
      }
      if (oldestKey === undefined) oldestKey = this.entries.keys().next().value
      if (oldestKey === undefined) break
      this.entries.delete(oldestKey)
      evicted.push(oldestKey)
    }
    return evicted
  }

  private evictTo(limit: number) {
    while (this.entries.size > limit) {
      const oldestKey = this.entries.keys().next().value
      if (oldestKey === undefined) break
      this.entries.delete(oldestKey)
    }
  }

  retain(personIds: ReadonlySet<string>) {
    for (const personId of this.entries.keys()) {
      if (!personIds.has(personId)) this.entries.delete(personId)
    }
  }

  clear() {
    this.entries.clear()
  }
}

export interface RasterizeCardTexturesOptions {
  sourceSvg: SVGSVGElement
  cards: PositionedCard[]
  settings: PublicationSettings
  textureScale: number
  cache: CardTextureCache
  signatureFor: (card: PositionedCard) => string
  isCancelled?: () => boolean
}

export interface RasterizeCardTextureOptions {
  sourceSvg: SVGSVGElement
  card: PositionedCard
  environment: CardTextureRasterEnvironment
  cache: CardTextureCache
  signatureFor: (card: PositionedCard) => string
  isCancelled?: () => boolean
}

export function prepareCardTextureEnvironment(
  sourceSvg: SVGSVGElement,
  settings: PublicationSettings,
  textureScale: number,
): CardTextureRasterEnvironment {
  return prepareRasterEnvironment(sourceSvg, settings, textureScale)
}

export async function rasterizeCardTexture(options: RasterizeCardTextureOptions): Promise<CardTexture | null> {
  const { sourceSvg, card, environment, cache, signatureFor, isCancelled } = options
  if (isCancelled?.()) return null
  const signature = signatureFor(card)
  const cached = cache.get(card.personId, signature)
  if (cached) return cached
  if (isCancelled?.()) return null
  const prepared = await buildStandaloneSvg(sourceSvg, card, environment)
  const image = await loadSvgImage(prepared.source, prepared.pixelWidth, prepared.pixelHeight)
  if (isCancelled?.()) {
    disposeTextureImage(image)
    return null
  }
  const texture: CardTexture = {
    personId: card.personId,
    image,
    x: card.x - SHADOW_PADDING,
    y: card.y - SHADOW_PADDING,
    width: card.width + SHADOW_PADDING * 2,
    height: card.height + SHADOW_PADDING * 2,
  }
  cache.set(card.personId, signature, texture, { evict: false })
  return texture
}

export async function rasterizeCardTextures(
  options: RasterizeCardTexturesOptions,
): Promise<Map<string, CardTexture> | null> {
  const { sourceSvg, cards, settings, textureScale, cache, signatureFor, isCancelled } = options
  const environment = prepareCardTextureEnvironment(sourceSvg, settings, textureScale)
  const textures = new Map<string, CardTexture>()
  let cursor = 0

  async function worker() {
    while (cursor < cards.length) {
      if (isCancelled?.()) return
      const card = cards[cursor++]
      const texture = await rasterizeCardTexture({
        sourceSvg,
        card,
        environment,
        cache,
        signatureFor,
        isCancelled,
      })
      if (!texture) {
        if (isCancelled?.()) return
        continue
      }
      textures.set(card.personId, texture)
    }
  }

  const concurrency = Math.min(4, Math.max(1, cards.length))
  await Promise.all(Array.from({ length: concurrency }, () => worker()))
  if (isCancelled?.()) {
    for (const [personId, texture] of textures) {
      cache.remove(personId, texture)
      disposeCardTexture(texture)
    }
    return null
  }
  cache.retain(new Set(cards.map(card => card.personId)))
  return textures
}
