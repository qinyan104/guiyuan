import type { PublicationLayout, PublicationPaper } from '../../types/family'
import PERSON_CARD_STYLE from '../../components/PersonCardSvg.style?raw'
import { fetchBinaryResource } from '../../api/http'
import {
  DEFAULT_DROP_LINE_PRINT_PROFILE,
  isPrintedNameTooSmall,
  normalizeDropLinePrintProfile,
  type DropLinePrintOrientation,
  type DropLinePrintProfile,
} from './dropLinePrint'
import { EXPORT_THEME_VARIABLES, buildExportThemeCss, getThemeCssVariables, type ThemeMode } from './exportTheme'

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg'
const XLINK_NAMESPACE = 'http://www.w3.org/1999/xlink'
const XML_HEADER = '<?xml version="1.0" encoding="UTF-8"?>'
const PDF_SERIF_FONT_STACK = "'SimSun', 'Songti SC', 'STSong', serif"
const PDF_SANS_FONT_STACK = "'Microsoft YaHei', 'PingFang SC', 'Noto Sans CJK SC', sans-serif"
const SVG_THEME_VARIABLES = [
  '--canvas-bg',
  '--bg-paper',
  '--bg-shell',
  '--text-main',
  '--text-soft',
  '--tree-line-color',
  '--card-panel-fill',
  '--card-panel-stroke',
  '--card-hover-fill',
  '--card-hover-stroke',
  '--card-inner-stroke',
  '--card-header-fill',
  '--card-selected-stroke',
  '--card-status-fill',
  '--card-name-fill',
  '--card-detail-fill',
  '--card-male-header',
  '--card-female-header',
  '--accent-signal',
  '--border-color',
  '--line-soft',
  '--shell-bg-image',
  '--bg-panel',
  '--text-sub',
] as const

const PAPER_MM: Record<PublicationPaper, { width: number; height: number }> = {
  A4: { width: 210, height: 297 },
  A3: { width: 297, height: 420 },
}
const PX_PER_MM = 96 / 25.4

const EXPORT_SVG_STYLE = `
  .publication-svg {
    background: var(--canvas-bg, var(--bg-paper, #FAFAFA));
    color: var(--text-main, #09090B);
    font-family: 'Noto Serif SC', 'Songti SC', 'STSong', 'SimSun', serif;
    overflow: visible;
    text-rendering: geometricPrecision;
    shape-rendering: geometricPrecision;
  }

  .tree-lines path {
    fill: none;
    stroke: var(--tree-line-color, #000);
    stroke-width: 2.2;
    stroke-linecap: round;
  }

  ${PERSON_CARD_STYLE.replace(/:global\(([^)]+)\)/g, '$1')}

  .person-card {
    cursor: help;
  }
`

export interface PdfExportHeader {
  title: string
  subtitle?: string
  lines?: string[]
}

export interface CreateStandaloneSvgOptions {
  svgElement: SVGSVGElement
  layout: PublicationLayout
  title: string
  includeSelection?: boolean
  pdfFriendly?: boolean
  embedImages?: boolean
  resourceBaseUrl?: string
  exportHeader?: PdfExportHeader
  theme?: ThemeMode
}

export interface PrintLayoutPage {
  index: number
  total: number
  row: number
  column: number
  x: number
  y: number
  width: number
  height: number
  widthMm: number
  heightMm: number
  scale?: number
  warning?: 'name-cut' | 'name-too-small'
}

export type PrintLayoutOptions = Pick<
  DropLinePrintProfile,
  'paper' | 'orientation' | 'nameSize' | 'lineWidth' | 'marginMm' | 'scale' | 'overlapMm'
>

export interface RasterExportSize {
  width: number
  height: number
  pixelRatio: number
}

export interface CreatePrintDocumentOptions {
  title: string
  paper: PublicationPaper
  orientation?: DropLinePrintOrientation
  pages: PrintLayoutPage[]
  pageSvgMarkups: string[]
}

export type PngExportQuality = 'standard' | 'hd'

export interface RasterizePngOptions {
  quality?: PngExportQuality
  pixelRatio?: number
  maxSide?: number
  maxPixels?: number
}

export const DEFAULT_RASTER_PIXEL_RATIO = 2
export const MAX_RASTER_SIDE = 8192
export const MAX_RASTER_PIXELS = 32 * 1024 * 1024

export const MAX_RASTER_SIDE_HD = 16384
export const MAX_RASTER_PIXELS_HD = 128 * 1024 * 1024

function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, '')
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function getOrCreateDefs(svg: SVGSVGElement): SVGDefsElement {
  const existingDefs = svg.querySelector('defs')
  if (existingDefs) {
    return existingDefs
  }

  const defs = document.createElementNS(SVG_NAMESPACE, 'defs')
  svg.insertBefore(defs, svg.firstChild)
  return defs
}

function insertExportTitle(svg: SVGSVGElement, title: string) {
  svg.querySelector(':scope > title')?.remove()

  const titleElement = document.createElementNS(SVG_NAMESPACE, 'title')
  titleElement.textContent = title
  svg.insertBefore(titleElement, svg.firstChild)
}

function getSvgThemeMap(): Record<string, string> {
  if (typeof window === 'undefined') return {}
  const root = document.documentElement
  const computed = getComputedStyle(root)
  const themeValues: Record<string, string> = {}
  for (const v of SVG_THEME_VARIABLES) {
    const val = computed.getPropertyValue(v).trim()
    if (val) {
      themeValues[v] = val
    }
  }
  return themeValues
}

function getSvgThemeVariables(): string {
  const themeValues = getSvgThemeMap()
  let css = ':root {\n'
  for (const v of SVG_THEME_VARIABLES) {
    const val = themeValues[v]
    if (val) css += `  ${v}: ${val};\n`
  }
  css += '}\n'
  return css
}

function resolveCssValue(value: string, themeValues: Record<string, string>): string {
  let resolved = value

  for (let depth = 0; depth < 8 && resolved.includes('var('); depth += 1) {
    let out = ''
    let index = 0
    let changed = false

    while (index < resolved.length) {
      const start = resolved.indexOf('var(', index)
      if (start === -1) {
        out += resolved.slice(index)
        break
      }
      out += resolved.slice(index, start)

      let cursor = start + 4
      let parenDepth = 1
      let firstComma = -1
      while (cursor < resolved.length && parenDepth > 0) {
        const ch = resolved[cursor]
        if (ch === '(') parenDepth += 1
        else if (ch === ')') parenDepth -= 1
        else if (ch === ',' && parenDepth === 1 && firstComma === -1) firstComma = cursor
        cursor += 1
      }

      if (parenDepth !== 0) {
        out += resolved.slice(start)
        break
      }

      const end = cursor - 1
      const varName = (
        firstComma === -1 ? resolved.slice(start + 4, end) : resolved.slice(start + 4, firstComma)
      ).trim()
      const fallback = firstComma === -1 ? '' : resolved.slice(firstComma + 1, end).trim()
      const themeValue = themeValues[varName]

      if (themeValue) {
        out += themeValue
      } else if (fallback) {
        out += resolveCssValue(fallback, themeValues)
      }

      changed = true
      index = cursor
    }

    if (!changed || out === resolved) {
      break
    }
    resolved = out
  }

  return resolved
}

function buildExportStyle(pdfFriendly = false, theme: ThemeMode = 'pure'): string {
  const themeCss = buildExportThemeCss(theme)
  if (!pdfFriendly) {
    return `${themeCss}\n${EXPORT_SVG_STYLE}`
  }

  const themeValues = getThemeCssVariables(theme)
  return resolveCssValue(
    `${themeCss}\n${EXPORT_SVG_STYLE}`
      .replace(/^\s*@import\s+url\([^)]*\)\s*;\s*/m, '\n')
      .replaceAll("'Noto Serif SC', 'Songti SC', serif", PDF_SERIF_FONT_STACK)
      .replaceAll("'Manrope', sans-serif", PDF_SANS_FONT_STACK),
    themeValues,
  )
}

function insertExportStyles(svg: SVGSVGElement, pdfFriendly = false, theme: ThemeMode = 'pure') {
  const defs = getOrCreateDefs(svg)
  defs.querySelector('[data-export-style="publication"]')?.remove()

  const style = document.createElementNS(SVG_NAMESPACE, 'style')
  style.setAttribute('data-export-style', 'publication')
  style.textContent = buildExportStyle(pdfFriendly, theme)
  defs.insertBefore(style, defs.firstChild)
}

function insertExportHeader(svg: SVGSVGElement, header?: PdfExportHeader, theme: ThemeMode = 'pure') {
  svg.querySelector('[data-export-header="publication"]')?.remove()

  if (!header) {
    return
  }

  const existingTitle = svg.querySelector(':scope > title')
  if (existingTitle) {
    existingTitle.remove()
  }

  const themeVars = getThemeCssVariables(theme)
  const headerGroup = document.createElementNS(SVG_NAMESPACE, 'g')
  headerGroup.setAttribute('data-export-header', 'publication')
  headerGroup.setAttribute('transform', 'translate(72 56)')

  const title = document.createElementNS(SVG_NAMESPACE, 'text')
  title.setAttribute('x', '0')
  title.setAttribute('y', '0')
  title.setAttribute('fill', themeVars['--text-main'] || 'var(--text-main, #241a10)')
  title.setAttribute('font-size', '28')
  title.setAttribute('font-weight', '700')
  title.setAttribute('font-family', "'Noto Serif SC', 'Songti SC', serif")
  title.textContent = header.title
  headerGroup.appendChild(title)

  let currentY = 34
  if (header.subtitle) {
    const subtitle = document.createElementNS(SVG_NAMESPACE, 'text')
    subtitle.setAttribute('x', '0')
    subtitle.setAttribute('y', String(currentY))
    subtitle.setAttribute('fill', themeVars['--text-soft'] || 'var(--text-soft, #8a6845)')
    subtitle.setAttribute('font-size', '15')
    subtitle.setAttribute('font-family', "'Noto Serif SC', 'Songti SC', serif")
    subtitle.textContent = header.subtitle
    headerGroup.appendChild(subtitle)
    currentY += 24
  }

  header.lines?.forEach(line => {
    const text = document.createElementNS(SVG_NAMESPACE, 'text')
    text.setAttribute('x', '0')
    text.setAttribute('y', String(currentY))
    text.setAttribute('fill', themeVars['--text-soft'] || 'var(--text-soft, #8a6845)')
    text.setAttribute('font-size', '12')
    text.setAttribute('font-family', "'Noto Serif SC', 'Songti SC', serif")
    text.textContent = line
    headerGroup.appendChild(text)
    currentY += 20
  })

  svg.insertBefore(headerGroup, svg.firstChild)
}

function insertBackground(svg: SVGSVGElement, layout: PublicationLayout, theme: ThemeMode = 'pure') {
  svg.querySelector('[data-export-background="publication"]')?.remove()
  svg.querySelector('#canvas-bg-gradient')?.remove()

  const themeVars = getThemeCssVariables(theme)
  const canvasBg = themeVars['--canvas-bg'] || themeVars['--bg-paper'] || '#FAFAFA'

  let fillValue = canvasBg
  if (canvasBg.includes('linear-gradient') || canvasBg.includes('radial-gradient')) {
    const colorRegex = /(rgba?\([^)]+\)|hsla?\([^)]+\)|#[0-9a-fA-F]{3,8})/g
    const colors = canvasBg.match(colorRegex)

    if (colors && colors.length >= 2) {
      const defs = getOrCreateDefs(svg)
      const gradient = document.createElementNS(SVG_NAMESPACE, 'linearGradient')
      gradient.id = 'canvas-bg-gradient'
      gradient.setAttribute('x1', '0%')
      gradient.setAttribute('y1', '0%')
      gradient.setAttribute('x2', '0%')
      gradient.setAttribute('y2', '100%')

      const stop1 = document.createElementNS(SVG_NAMESPACE, 'stop')
      stop1.setAttribute('offset', '0%')
      stop1.setAttribute('stop-color', colors[0])

      const stop2 = document.createElementNS(SVG_NAMESPACE, 'stop')
      stop2.setAttribute('offset', '100%')
      stop2.setAttribute('stop-color', colors[colors.length - 1])

      gradient.appendChild(stop1)
      gradient.appendChild(stop2)
      defs.appendChild(gradient)

      fillValue = 'url(#canvas-bg-gradient)'
    } else {
      fillValue = themeVars['--bg-shell'] || '#FAF9F6'
    }
  }

  const background = document.createElementNS(SVG_NAMESPACE, 'rect')
  background.setAttribute('data-export-background', 'publication')
  background.setAttribute('class', 'publication-svg__background')
  background.setAttribute('x', '0')
  background.setAttribute('y', '0')
  background.setAttribute('width', formatNumber(layout.width))
  background.setAttribute('height', formatNumber(layout.height))

  background.setAttribute('fill', fillValue)
  background.style.fill = fillValue

  const defs = svg.querySelector(':scope > defs')
  svg.insertBefore(background, defs?.nextSibling ?? svg.firstChild)
}

function removeTransientState(svg: SVGSVGElement, includeSelection = false) {
  svg.querySelectorAll('.person-card').forEach(element => {
    if (!includeSelection) element.classList.remove('person-card--selected')
    element.classList.remove('person-card--hovered', 'person-card--subdued')
  })
}

function insertCardTitles(svg: SVGSVGElement) {
  svg.querySelectorAll<SVGGElement>('.person-card').forEach(card => {
    const labels = Array.from(card.querySelectorAll<SVGTextElement>('text'))
      .map(text => text.textContent?.replace(/\s+/g, ' ').trim())
      .filter((text): text is string => Boolean(text))
    const label = [...new Set(labels)].join(' · ')
    if (!label) return

    const title = document.createElementNS(SVG_NAMESPACE, 'title')
    title.textContent = label
    card.prepend(title)
    card.setAttribute('role', 'img')
    card.setAttribute('aria-label', label)
  })
}

function isLightCssColor(color: string): boolean {
  const trimmed = color.trim().toLowerCase()
  if (!trimmed) return false
  if (trimmed === 'white') return true

  const hexMatch = trimmed.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (hexMatch) {
    const hex = hexMatch[1]
    const r = hex.length === 3 ? Number.parseInt(hex[0] + hex[0], 16) : Number.parseInt(hex.slice(0, 2), 16)
    const g = hex.length === 3 ? Number.parseInt(hex[1] + hex[1], 16) : Number.parseInt(hex.slice(2, 4), 16)
    const b = hex.length === 3 ? Number.parseInt(hex[2] + hex[2], 16) : Number.parseInt(hex.slice(4, 6), 16)
    return 0.299 * r + 0.587 * g + 0.114 * b > 140
  }

  const rgbMatch = trimmed.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/)
  if (rgbMatch) {
    const r = Number(rgbMatch[1])
    const g = Number(rgbMatch[2])
    const b = Number(rgbMatch[3])
    return 0.299 * r + 0.587 * g + 0.114 * b > 140
  }

  return false
}

function normalizeDarkThemeCustomStyles(svg: SVGSVGElement, pdfFriendly = false) {
  svg.querySelectorAll<SVGGElement>('.person-card').forEach(card => {
    const customPanelFill = card.style.getPropertyValue('--card-panel-fill').trim()
    if (customPanelFill && isLightCssColor(customPanelFill)) {
      card.style.removeProperty('--card-panel-fill')
      card.style.removeProperty('--card-hover-fill')
      if (!card.getAttribute('style')?.trim()) {
        card.removeAttribute('style')
      }
    }
  })

  if (pdfFriendly) {
    svg.querySelectorAll<SVGTextElement>('.person-card__name--compact').forEach(text => {
      text.style.fill = EXPORT_THEME_VARIABLES.dark['--card-name-fill']
    })
  }
}

function resolveCssVariablesInAttributes(svg: SVGSVGElement, theme: ThemeMode = 'pure') {
  const themeValues = getThemeCssVariables(theme)
  const elements = [svg, ...Array.from(svg.querySelectorAll<SVGElement>('*'))]

  elements.forEach(element => {
    Array.from(element.attributes).forEach(attribute => {
      if (!attribute.value.includes('var(')) {
        return
      }

      element.setAttribute(attribute.name, resolveCssValue(attribute.value, themeValues))
    })
  })
}

function stripPdfUnsupportedFilters(svg: SVGSVGElement) {
  svg.querySelectorAll('filter').forEach(element => {
    element.remove()
  })
  svg.querySelectorAll<SVGElement>('[filter]').forEach(element => {
    element.removeAttribute('filter')
  })
}

function scopeInternalIds(svg: SVGSVGElement, suffix: string) {
  const idMap = new Map<string, string>()
  const elementsWithIds = Array.from(svg.querySelectorAll<SVGElement>('[id]'))

  elementsWithIds.forEach(element => {
    const nextId = `${element.id}-${suffix}`
    idMap.set(element.id, nextId)
    element.id = nextId
  })

  if (idMap.size === 0) {
    return
  }

  const scopedElements = [svg, ...Array.from(svg.querySelectorAll<SVGElement>('*'))]
  const referenceAttributes = ['filter', 'clip-path', 'mask', 'fill', 'stroke', 'href', 'xlink:href']

  scopedElements.forEach(element => {
    referenceAttributes.forEach(attribute => {
      const value = element.getAttribute(attribute)
      if (!value) {
        return
      }

      let nextValue = value
      if (value.startsWith('#')) {
        const nextId = idMap.get(value.slice(1))
        if (nextId) nextValue = `#${nextId}`
      } else {
        nextValue = value.replace(/url\(#([^)]+)\)/g, (reference, id: string) => {
          const nextId = idMap.get(id)
          return nextId ? `url(#${nextId})` : reference
        })
      }

      if (nextValue !== value) {
        element.setAttribute(attribute, nextValue)
      }
    })
  })
}

export function isSafeExportImageUrl(href: string): boolean {
  if (!href) return false
  if (/^data:image\/(?:png|jpe?g|gif|webp|bmp);base64,/i.test(href)) return true
  if (/^blob:/i.test(href)) return true
  if (/^https?:\/\//i.test(href)) return true
  return !/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(href)
}

export function absolutizeExportResourceUrl(href: string, baseUrl?: string): string {
  if (!href || href.startsWith('data:') || href.startsWith('blob:')) {
    return href
  }

  if (/^https?:\/\//i.test(href)) {
    return href
  }

  if (/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(href)) {
    return href
  }

  if (!baseUrl) {
    return href
  }

  try {
    return new URL(href, baseUrl).toString()
  } catch {
    return href
  }
}

function setImageHref(image: SVGImageElement, value: string) {
  image.setAttribute('href', value)
  image.setAttributeNS(XLINK_NAMESPACE, 'xlink:href', value)
}

export async function createStandalonePublicationSvg(options: CreateStandaloneSvgOptions): Promise<SVGSVGElement> {
  const targetTheme: ThemeMode =
    options.theme ||
    (typeof document !== 'undefined'
      ? (document.documentElement.getAttribute('data-theme') as ThemeMode)
      : undefined) ||
    'pure'
  const svg = options.svgElement.cloneNode(true) as SVGSVGElement
  const headerHeight = options.exportHeader ? 120 : 0
  const totalHeight = options.layout.height + headerHeight

  svg.setAttribute('xmlns', SVG_NAMESPACE)
  svg.setAttribute('xmlns:xlink', XLINK_NAMESPACE)
  svg.setAttribute('version', '1.1')
  svg.setAttribute('role', 'img')
  svg.setAttribute('data-theme', targetTheme)
  svg.setAttribute('class', `publication-svg theme-${targetTheme}`)
  svg.setAttribute('aria-label', options.title)
  svg.setAttribute('viewBox', `0 0 ${formatNumber(options.layout.width)} ${formatNumber(totalHeight)}`)
  svg.setAttribute('width', formatNumber(options.layout.width))
  svg.setAttribute('height', formatNumber(totalHeight))
  svg.removeAttribute('style')

  removeTransientState(svg, options.includeSelection)
  if (targetTheme === 'dark') {
    normalizeDarkThemeCustomStyles(svg, options.pdfFriendly)
  }
  insertCardTitles(svg)

  if (headerHeight > 0) {
    const contentGroup = document.createElementNS(SVG_NAMESPACE, 'g')
    contentGroup.setAttribute('data-export-content', 'publication')
    contentGroup.setAttribute('transform', `translate(0, ${headerHeight})`)

    while (svg.firstChild) {
      contentGroup.appendChild(svg.firstChild)
    }

    svg.appendChild(contentGroup)
    insertExportHeader(svg, options.exportHeader, targetTheme)
  }

  insertExportTitle(svg, options.title)
  insertExportStyles(svg, options.pdfFriendly, targetTheme)
  insertBackground(svg, { ...options.layout, height: totalHeight }, targetTheme)

  // Embed images as base64 to ensure they are visible in standalone files
  const images = Array.from(svg.querySelectorAll('image'))
  const shouldEmbedImages = options.embedImages ?? true
  // 卡片把显示用的租用地址（blob:）写在 href 上，同时用 data-original-photo-url 保留
  // 原始资源地址；导出必须以原始地址为准，否则会内嵌一个已失效的 blob。
  // 该属性由 PersonCardSvg.vue 写入，缺失时回退到 href/xlink:href。
  const EXPORT_IMAGE_CONCURRENCY = 6
  const embeddedCache = new Map<string, Promise<string>>()
  const embedTasks: Array<() => Promise<void>> = []

  const loadBase64 = (href: string): Promise<string> => {
    const cached = embeddedCache.get(href)
    if (cached) return cached
    const promise = (async () => {
      try {
        const blob = await fetchBinaryResource(href)
        const reader = new FileReader()
        return await new Promise<string>((resolve, reject) => {
          reader.onerror = () => reject(reader.error ?? new Error('读取图片数据失败'))
          reader.onloadend = () => {
            if (typeof reader.result === 'string' && reader.result.length > 0) {
              resolve(reader.result)
            } else {
              reject(reader.error ?? new Error('读取图片数据失败'))
            }
          }
          reader.readAsDataURL(blob)
        })
      } catch (err) {
        throw new Error(`导出图片嵌入失败：${href}`, { cause: err })
      }
    })()
    embeddedCache.set(href, promise)
    return promise
  }

  for (const img of images) {
    const href =
      img.getAttribute('data-original-photo-url') || img.getAttribute('href') || img.getAttribute('xlink:href')
    img.removeAttribute('data-original-photo-url')
    if (!href || !isSafeExportImageUrl(href)) {
      throw new Error(`导出图片地址不安全：${href || '空地址'}`)
    }

    if (href.startsWith('data:')) {
      setImageHref(img, href)
      continue
    }

    if (!shouldEmbedImages) {
      setImageHref(img, absolutizeExportResourceUrl(href, options.resourceBaseUrl))
      continue
    }

    embedTasks.push(async () => {
      const base64 = await loadBase64(href)
      setImageHref(img, base64)
    })
  }

  if (embedTasks.length > 0) {
    let cursor = 0
    const workerCount = Math.min(EXPORT_IMAGE_CONCURRENCY, embedTasks.length)
    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (cursor < embedTasks.length) {
          const task = embedTasks[cursor++]
          await task()
        }
      }),
    )
  }

  if (options.pdfFriendly) {
    stripPdfUnsupportedFilters(svg)
    resolveCssVariablesInAttributes(svg, targetTheme)
  }

  return svg
}

export function createPrintPageSvg(sourceSvg: SVGSVGElement, page: PrintLayoutPage, title: string): SVGSVGElement {
  const svg = sourceSvg.cloneNode(true) as SVGSVGElement

  svg.setAttribute('aria-label', `${title} ${page.index}/${page.total}`)
  svg.setAttribute(
    'viewBox',
    `${formatNumber(page.x)} ${formatNumber(page.y)} ${formatNumber(page.width)} ${formatNumber(page.height)}`,
  )
  svg.setAttribute('width', formatNumber(page.width))
  svg.setAttribute('height', formatNumber(page.height))
  svg.querySelector(':scope > title')?.replaceChildren(`${title} ${page.index}/${page.total}`)
  scopeInternalIds(svg, `print-${page.index}`)

  return svg
}

export function sanitizeStandaloneSvg(svg: SVGSVGElement): SVGSVGElement {
  const safe = svg.cloneNode(true) as SVGSVGElement
  const forbiddenElements = new Set(['script', 'foreignobject', 'iframe', 'object', 'embed', 'audio', 'video'])
  const hrefAttributes = ['href', 'xlink:href']
  const safeImageData = /^data:image\/(png|jpeg|gif|webp);/i

  const elements = [safe, ...safe.querySelectorAll('*')]
  elements.forEach(element => {
    if (forbiddenElements.has(element.localName.toLowerCase())) {
      element.remove()
      return
    }
    for (const attribute of [...element.attributes]) {
      const name = attribute.name.toLowerCase()
      const value = attribute.value.trim().toLowerCase()
      if (name.startsWith('on')) {
        element.removeAttribute(attribute.name)
      } else if (
        hrefAttributes.includes(name) &&
        value &&
        !value.startsWith('#') &&
        !safeImageData.test(attribute.value.trim())
      ) {
        element.removeAttribute(attribute.name)
      } else if (name === 'style') {
        element.setAttribute(attribute.name, attribute.value.replace(/url\s*\([^)]*\)/gi, 'none'))
      }
    }
  })
  safe.querySelectorAll('style').forEach(style => {
    style.textContent = (style.textContent || '')
      .replace(/@import[^;]+;?/gi, '')
      .replace(/url\s*\((?!\s*['"]?data:image\/(?:png|jpeg|gif|webp);)[^)]*\)/gi, 'none')
  })
  return safe
}

export function serializeSvg(svg: SVGSVGElement, includeXmlHeader = true): string {
  const serialized = new XMLSerializer().serializeToString(svg)
  return includeXmlHeader ? `${XML_HEADER}\n${serialized}\n` : serialized
}

export function getRasterExportSize(
  layout: Pick<PublicationLayout, 'width' | 'height'>,
  pixelRatio = DEFAULT_RASTER_PIXEL_RATIO,
  maxSide = MAX_RASTER_SIDE,
  maxPixels = MAX_RASTER_PIXELS,
): RasterExportSize {
  if (!Number.isFinite(layout.width) || !Number.isFinite(layout.height) || !Number.isFinite(pixelRatio)) {
    throw new Error('导出画布尺寸或像素比无效')
  }
  const width = Math.max(1, layout.width)
  const height = Math.max(1, layout.height)
  const ratio = Math.min(pixelRatio, maxSide / width, maxSide / height, Math.sqrt(maxPixels / (width * height)))
  const safeRatio = Math.max(Number.EPSILON, ratio)

  return {
    width: Math.max(1, Math.floor(width * safeRatio)),
    height: Math.max(1, Math.floor(height * safeRatio)),
    pixelRatio: safeRatio,
  }
}

export function getRasterExportSizeForQuality(
  layout: Pick<PublicationLayout, 'width' | 'height'>,
  quality: PngExportQuality = 'hd',
): RasterExportSize {
  if (quality === 'hd') {
    return getRasterExportSize(layout, DEFAULT_RASTER_PIXEL_RATIO, MAX_RASTER_SIDE_HD, MAX_RASTER_PIXELS_HD)
  }
  return getRasterExportSize(layout, 1.5, MAX_RASTER_SIDE, MAX_RASTER_PIXELS)
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('PNG 导出图片加载失败'))
    image.src = src
  })
}

export async function rasterizeSvgToPngBlob(
  svg: SVGSVGElement,
  layout: Pick<PublicationLayout, 'width' | 'height'>,
  options?: RasterizePngOptions | PngExportQuality,
): Promise<Blob> {
  const quality: PngExportQuality = typeof options === 'string' ? options : options?.quality || 'hd'
  const customPixelRatio = typeof options === 'object' ? options?.pixelRatio : undefined
  const customMaxSide = typeof options === 'object' ? options?.maxSide : undefined
  const customMaxPixels = typeof options === 'object' ? options?.maxPixels : undefined

  const size =
    customPixelRatio !== undefined || customMaxSide !== undefined || customMaxPixels !== undefined
      ? getRasterExportSize(
          layout,
          customPixelRatio ?? DEFAULT_RASTER_PIXEL_RATIO,
          customMaxSide ?? MAX_RASTER_SIDE_HD,
          customMaxPixels ?? MAX_RASTER_PIXELS_HD,
        )
      : getRasterExportSizeForQuality(layout, quality)
  const svgBlob = new Blob([serializeSvg(svg)], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(svgBlob)

  try {
    const image = await loadImage(url)
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height

    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('当前浏览器不支持 PNG 导出')

    ctx.drawImage(image, 0, 0, size.width, size.height)

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => {
        if (blob) resolve(blob)
        else reject(new Error('PNG 导出失败'))
      }, 'image/png')
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}

function getPaperSize(paper: PublicationPaper, orientation: DropLinePrintOrientation) {
  const size = PAPER_MM[paper]
  return orientation === 'portrait' ? size : { width: size.height, height: size.width }
}

interface AxisRange {
  start: number
  end: number
  warning?: 'name-cut'
}

function boundaryCutsName(
  boundary: number,
  cards: PublicationLayout['cards'],
  axis: 'x' | 'y',
  padding: number,
): boolean {
  return cards.some(card => {
    const start = card[axis] - padding
    const end = card[axis] + (axis === 'x' ? card.width : card.height) + padding
    return boundary > start && boundary < end
  })
}

function createAxisRanges(
  total: number,
  tile: number,
  overlap: number,
  cards: PublicationLayout['cards'],
  axis: 'x' | 'y',
  padding: number,
): AxisRange[] {
  if (total <= tile) return [{ start: 0, end: total }]

  const step = tile - overlap
  const count = Math.ceil((total - overlap) / step)
  const ranges: AxisRange[] = Array.from({ length: count }, (_, index) => ({
    start: index * step,
    end: Math.min(total, index * step + tile),
  }))

  for (let index = 0; index < ranges.length - 1; index += 1) {
    const left = ranges[index]
    const right = ranges[index + 1]
    let offset: number | undefined

    for (let distance = 0; distance <= Math.ceil(overlap); distance += 1) {
      for (const candidate of distance === 0 ? [0] : [-distance, distance]) {
        if (
          !boundaryCutsName(left.end + candidate, cards, axis, padding) &&
          !boundaryCutsName(right.start + candidate, cards, axis, padding)
        ) {
          offset = candidate
          break
        }
      }
      if (offset !== undefined) break
    }

    if (offset === undefined) {
      left.warning = 'name-cut'
      right.warning = 'name-cut'
    } else {
      left.end += offset
      right.start += offset
    }
  }

  return ranges
}

export function createPrintLayoutPages(
  layout: PublicationLayout,
  options: PrintLayoutOptions | PublicationPaper,
): PrintLayoutPage[] {
  if (layout.width <= 0 || layout.height <= 0) return []

  const profile = normalizeDropLinePrintProfile(
    typeof options === 'string' ? { ...DEFAULT_DROP_LINE_PRINT_PROFILE, paper: options } : options,
  )
  const paper = getPaperSize(profile.paper, profile.orientation)
  const printableWidthMm = paper.width - profile.marginMm * 2
  const printableHeightMm = paper.height - profile.marginMm * 2
  const fit = Math.min((printableWidthMm * PX_PER_MM) / layout.width, (printableHeightMm * PX_PER_MM) / layout.height)

  if (!isPrintedNameTooSmall(profile.nameSize, fit)) {
    return [
      {
        index: 1,
        total: 1,
        row: 0,
        column: 0,
        x: 0,
        y: 0,
        width: layout.width,
        height: layout.height,
        widthMm: (layout.width * fit) / PX_PER_MM,
        heightMm: (layout.height * fit) / PX_PER_MM,
        scale: fit,
      },
    ]
  }

  const tileWidth = (printableWidthMm * PX_PER_MM) / profile.scale
  const tileHeight = (printableHeightMm * PX_PER_MM) / profile.scale
  const overlap = (profile.overlapMm * PX_PER_MM) / profile.scale
  const padding = profile.lineWidth / 2
  const columns = createAxisRanges(layout.width, tileWidth, overlap, layout.cards, 'x', padding)
  const rows = createAxisRanges(layout.height, tileHeight, overlap, layout.cards, 'y', padding)
  const nameTooSmall = isPrintedNameTooSmall(profile.nameSize, profile.scale)
  const pages = rows.flatMap((row, rowIndex) =>
    columns.map((column, columnIndex) => ({
      index: 0,
      total: 0,
      row: rowIndex,
      column: columnIndex,
      x: column.start,
      y: row.start,
      width: column.end - column.start,
      height: row.end - row.start,
      widthMm: ((column.end - column.start) * profile.scale) / PX_PER_MM,
      heightMm: ((row.end - row.start) * profile.scale) / PX_PER_MM,
      scale: profile.scale,
      warning: column.warning ?? row.warning ?? (nameTooSmall ? ('name-too-small' as const) : undefined),
    })),
  )

  return pages.map((page, index) => ({ ...page, index: index + 1, total: pages.length }))
}

export function createPrintDocument(options: CreatePrintDocumentOptions): string {
  const escapedTitle = escapeHtml(options.title)
  const orientation = options.orientation ?? 'landscape'
  const paper = getPaperSize(options.paper, orientation)

  const pagesHtml = options.pages
    .map((page, index) => {
      const svgMarkup = options.pageSvgMarkups[index] ?? ''
      const pageNumber = escapeHtml(String(page.index))
      const pageTotal = escapeHtml(String(page.total))

      return `
        <section class="print-sheet" aria-label="第 ${pageNumber} / ${pageTotal} 页">
          <div
            class="print-canvas"
            style="width: ${formatNumber(page.widthMm)}mm; height: ${formatNumber(page.heightMm)}mm;"
          >
            ${svgMarkup}
          </div>
          <span class="print-page-label" aria-hidden="true">第 ${pageNumber} / ${pageTotal} 页</span>
        </section>
      `
    })
    .join('\n')

  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapedTitle} - 打印排版</title>
    <style>
      ${getSvgThemeVariables()}

      @page {
        size: ${options.paper} ${orientation};
        margin: 0;
      }

      * {
        box-sizing: border-box;
      }

      html,
      body {
        margin: 0;
        min-height: 100%;
        background: var(--bg-shell, #e8ddc8);
      }

      body {
        color: var(--text-main, #241a10);
        font-family: 'Manrope', 'Noto Serif SC', sans-serif;
      }

      .print-sheet {
        position: relative;
        display: grid;
        place-items: center;
        width: ${formatNumber(paper.width)}mm;
        height: ${formatNumber(paper.height)}mm;
        overflow: hidden;
        background: var(--canvas-bg, var(--bg-paper, #fff9ef));
        break-after: page;
        page-break-after: always;
        print-color-adjust: exact;
        -webkit-print-color-adjust: exact;
      }

      .print-sheet:last-child {
        break-after: auto;
        page-break-after: auto;
      }

      .print-canvas {
        display: block;
        overflow: hidden;
      }

      .print-canvas > svg {
        display: block;
        width: 100%;
        height: 100%;
      }

      .print-page-label {
        position: absolute;
        right: 5mm;
        bottom: 4mm;
        padding: 1.5mm 2.4mm;
        border-radius: 999px;
        background: rgba(255, 249, 239, 0.82);
        border: 0.2mm solid rgba(117, 90, 57, 0.16);
        color: rgba(87, 66, 43, 0.62);
        font-size: 8pt;
        font-weight: 700;
        letter-spacing: 0.08em;
      }

      @media screen {
        body {
          display: grid;
          gap: 14px;
          justify-content: center;
          padding: 18px;
        }

        .print-sheet {
          box-shadow: 0 18px 48px rgba(70, 48, 24, 0.18);
        }
      }
    </style>
  </head>
  <body>
    ${pagesHtml}
    <script>
      const runPrint = () => {
        window.focus();
        window.setTimeout(() => window.print(), 120);
      };

      if (document.readyState === 'complete') {
        runPrint();
      } else {
        window.addEventListener('load', runPrint, { once: true });
      }
    </script>
  </body>
</html>
`
}

const PDF_CJK_FONT_NAME = 'NotoSerifSC'
const PDF_CJK_FONT_FILE = 'NotoSerifSC-Regular.ttf'
const PDF_CJK_FONT_URL = '/fonts/NotoSerifSC-Regular.ttf'
const PX_TO_PT = 0.75
const MAX_PDF_PT = 14400

let cachedPdfFontBase64Promise: Promise<string> | null = null

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  const chunkSize = 0x1000
  const parts: string[] = []
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize)
    parts.push(String.fromCharCode(...chunk))
  }
  return btoa(parts.join(''))
}

async function loadPdfCjkFontBase64(): Promise<string> {
  if (!cachedPdfFontBase64Promise) {
    cachedPdfFontBase64Promise = (async () => {
      const blob = await fetchBinaryResource(PDF_CJK_FONT_URL)
      const buffer = await blob.arrayBuffer()
      return arrayBufferToBase64(buffer)
    })().catch(err => {
      cachedPdfFontBase64Promise = null
      throw new Error(`加载 PDF 中文字体失败 (${err instanceof Error ? err.message : String(err)})`, { cause: err })
    })
  }
  return cachedPdfFontBase64Promise
}

const PDF_MAX_IMAGE_DATA_URL_LENGTH = 24_000
const PDF_MAX_IMAGE_DIMENSION = 320

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('加载 SVG 内嵌图片失败'))
    image.src = src
  })
}

async function compactDataUrlForPdf(dataUrl: string): Promise<string> {
  if (typeof document === 'undefined') {
    return dataUrl
  }
  const image = await loadHtmlImage(dataUrl)
  const naturalWidth = image.naturalWidth || image.width
  const naturalHeight = image.naturalHeight || image.height
  if (naturalWidth <= 0 || naturalHeight <= 0) {
    return dataUrl
  }

  const renderScaled = (maxDim: number, quality: number): string => {
    const scale = Math.min(1, maxDim / Math.max(naturalWidth, naturalHeight))
    const targetWidth = Math.max(1, Math.round(naturalWidth * scale))
    const targetHeight = Math.max(1, Math.round(naturalHeight * scale))
    const canvas = document.createElement('canvas')
    canvas.width = targetWidth
    canvas.height = targetHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return dataUrl
    }
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, targetWidth, targetHeight)
    ctx.drawImage(image, 0, 0, targetWidth, targetHeight)
    return canvas.toDataURL('image/jpeg', quality)
  }

  let compacted = renderScaled(PDF_MAX_IMAGE_DIMENSION, 0.82)
  if (compacted.length > 32_000) {
    compacted = renderScaled(200, 0.72)
  }
  return compacted
}

async function optimizeSvgImagesForPdf(svgElement: SVGSVGElement): Promise<void> {
  const imageNodes = Array.from(svgElement.querySelectorAll('image'))
  for (const node of imageNodes) {
    const href =
      node.getAttribute('href') || node.getAttributeNS(XLINK_NAMESPACE, 'href') || node.getAttribute('xlink:href')
    if (!href?.startsWith('data:image/') || href.startsWith('data:image/svg+xml')) {
      continue
    }
    const isWebp = href.startsWith('data:image/webp')
    if (!isWebp && href.length <= PDF_MAX_IMAGE_DATA_URL_LENGTH) {
      continue
    }
    try {
      const compacted = await compactDataUrlForPdf(href)
      node.setAttribute('href', compacted)
      node.removeAttribute('xlink:href')
      node.removeAttributeNS(XLINK_NAMESPACE, 'href')
    } catch {
      // Keep original image URL if canvas decoding is unavailable (e.g. unit test DOM).
    }
  }
}

export function normalizeSvgFontsForPdf(svgElement: SVGSVGElement, fontFamily = PDF_CJK_FONT_NAME): SVGSVGElement {
  const cloned = svgElement.cloneNode(true) as SVGSVGElement
  const textNodes = cloned.querySelectorAll('text, tspan')
  for (const node of textNodes) {
    node.setAttribute('font-family', fontFamily)
    node.setAttribute('font-weight', 'normal')
    node.setAttribute('font-style', 'normal')
    if (node instanceof SVGElement) {
      node.style.fontFamily = fontFamily
      node.style.fontWeight = 'normal'
      node.style.fontStyle = 'normal'
    }
  }
  const overrideStyle = document.createElementNS(SVG_NAMESPACE, 'style')
  overrideStyle.textContent = `text, tspan { font-family: "${fontFamily}", sans-serif !important; font-weight: normal !important; font-style: normal !important; }`
  cloned.appendChild(overrideStyle)
  return cloned
}

/**
 * 将纯矢量 SVG 直接在前端转换为无损矢量 PDF Blob 并下载（不弹系统打印窗口），
 * 通过按需加载静态中文字体 NotoSerifSC，保证导出 PDF 无限放大依然清晰且中文不乱码。
 */
export async function renderSvgToVectorPdfBlob(
  svgElement: SVGSVGElement,
  layout: Pick<PublicationLayout, 'width' | 'height'>,
): Promise<Blob> {
  if (!Number.isFinite(layout.width) || !Number.isFinite(layout.height) || layout.width <= 0 || layout.height <= 0) {
    throw new Error('导出 PDF 画布尺寸无效')
  }

  const [{ jsPDF }, fontBase64] = await Promise.all([import('jspdf'), loadPdfCjkFontBase64()])
  const globalObj = globalThis as { jspdf?: { jsPDF: typeof jsPDF } }
  if (!globalObj.jspdf) {
    globalObj.jspdf = { jsPDF }
  }
  const svg2pdfModule = await import('svg2pdf.js')

  const rawWidthPt = layout.width * PX_TO_PT
  const rawHeightPt = layout.height * PX_TO_PT
  const scale = Math.min(1, MAX_PDF_PT / Math.max(rawWidthPt, rawHeightPt))
  const pageWidthPt = Math.max(10, rawWidthPt * scale)
  const pageHeightPt = Math.max(10, rawHeightPt * scale)

  const doc = new jsPDF({
    orientation: pageWidthPt >= pageHeightPt ? 'landscape' : 'portrait',
    unit: 'pt',
    format: [pageWidthPt, pageHeightPt],
    compress: true,
  })

  doc.addFileToVFS(PDF_CJK_FONT_FILE, fontBase64)
  doc.addFont(PDF_CJK_FONT_FILE, PDF_CJK_FONT_NAME, 'normal')
  doc.setFont(PDF_CJK_FONT_NAME, 'normal')

  const preparedSvg = normalizeSvgFontsForPdf(svgElement, PDF_CJK_FONT_NAME)
  await optimizeSvgImagesForPdf(preparedSvg)
  const svgFn =
    typeof svg2pdfModule.svg2pdf === 'function'
      ? svg2pdfModule.svg2pdf
      : (svg2pdfModule as { default?: { svg2pdf?: typeof svg2pdfModule.svg2pdf } }).default?.svg2pdf
  if (typeof svgFn === 'function') {
    await svgFn(preparedSvg, doc, {
      x: 0,
      y: 0,
      width: pageWidthPt,
      height: pageHeightPt,
    })
  } else {
    await doc.svg(preparedSvg, {
      x: 0,
      y: 0,
      width: pageWidthPt,
      height: pageHeightPt,
    })
  }

  return doc.output('blob')
}
