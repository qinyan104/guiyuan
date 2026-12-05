import type { PublicationData, PublicationSettings } from '../../types/family'
import { escapeHtml, sanitizeStandaloneSvg, serializeSvg } from './publicationExport'
import { createPortablePublication } from '../persistence/draftPersistence'
import { isPersonDeceased } from '../../lib/personStatus'
import { buildAllExportThemesCss, getThemeCssVariables, THEME_PRESETS, type ThemeMode } from './exportTheme'

export interface ShareHtmlOptions {
  publication: PublicationData
  settings: PublicationSettings
  standaloneSvg: SVGSVGElement
  password?: string
  theme?: ThemeMode
  onProgress?: (stage: string, percent: number) => void
}

interface EncryptedPayload {
  v: number
  salt: string
  iv: string
  data: string
}

function arrayBufferToBase64(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
  const chunkSize = 8192
  const chunks: string[] = []
  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)))
  }
  return btoa(chunks.join(''))
}

async function encryptPayload(jsonString: string, password: string): Promise<EncryptedPayload> {
  const encoder = new TextEncoder()
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))

  const keyMaterial = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey'])

  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt'],
  )

  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(jsonString))

  return {
    v: 1,
    salt: arrayBufferToBase64(salt),
    iv: arrayBufferToBase64(iv),
    data: arrayBufferToBase64(new Uint8Array(encrypted)),
  }
}

export function buildInfoHeader(pub: PublicationData): string {
  const parts: string[] = []
  if (pub.title) {
    parts.push(`<h1>${escapeHtml(pub.title)}</h1>`)
  }
  if (pub.subtitle) {
    parts.push(`<h2>${escapeHtml(pub.subtitle)}</h2>`)
  }

  const infoItems: string[] = []
  if (pub.info?.description) {
    infoItems.push(`<p class="info-desc">${escapeHtml(pub.info.description)}</p>`)
  }
  if (pub.info?.ancestralOrigin) {
    infoItems.push(
      `<span class="info-tag">\u90e1\u671b/\u7956\u7c4d\uff1a${escapeHtml(pub.info.ancestralOrigin)}</span>`,
    )
  }
  if (pub.info?.hallName) {
    infoItems.push(`<span class="info-tag">\u5802\u53f7\uff1a${escapeHtml(pub.info.hallName)}</span>`)
  }
  if (pub.info?.familyMotto) {
    infoItems.push(`<span class="info-tag">\u65cf\u8bad\uff1a${escapeHtml(pub.info.familyMotto)}</span>`)
  }
  if (infoItems.length) {
    parts.push(`<div class="pub-info">${infoItems.join('')}</div>`)
  }
  return parts.join('\n')
}

function buildStatsHtml(pub: PublicationData): string {
  const people = Object.values(pub.people)
  const total = people.length
  const deceased = people.filter(p => isPersonDeceased(p)).length
  const alive = total - deceased

  const parts: string[] = [`<span>\u5171 ${total} \u4eba</span>`]
  if (alive > 0) parts.push(`<span>\u5728\u4e16 ${alive} \u4eba</span>`)
  if (deceased > 0) parts.push(`<span>\u5df2\u6545 ${deceased} \u4eba</span>`)
  return parts.join(' \u00b7 ')
}

import { buildEmbeddedScript } from './shareHtmlRuntime'
export { buildEmbeddedScript } from './shareHtmlRuntime'

import { buildHtmlTemplate } from './shareHtmlTemplate'
export { buildHtmlTemplate } from './shareHtmlTemplate'

function isThemeMode(value: unknown): value is ThemeMode {
  return typeof value === 'string' && THEME_PRESETS.some(preset => preset.id === value)
}

export async function generateShareHtml(options: ShareHtmlOptions): Promise<string> {
  const { publication, settings, standaloneSvg, password, theme, onProgress } = options
  const publicationTheme = (publication as PublicationData & { theme?: unknown }).theme
  const activeTheme: ThemeMode = theme ?? (isThemeMode(publicationTheme) ? publicationTheme : 'paper')

  onProgress?.('capturing', 25)

  // Phase 2: Capture theme variables
  const themeVars = getThemeCssVariables(activeTheme)
  onProgress?.('capturing', 30)

  // Phase 3: Serialize SVG (make theme variables & background follow active [data-theme])
  const safeSvg = sanitizeStandaloneSvg(standaloneSvg)
  const svgStyle = safeSvg.querySelector('style[data-export-style="publication"]')
  if (svgStyle?.textContent) {
    svgStyle.textContent = svgStyle.textContent.replace(/:root,\s*svg,\s*\[data-theme="[^"]+"\]\s*\{[\s\S]*?\}\s*/g, '')
  }
  const bgRect = safeSvg.querySelector('[data-export-background="publication"]')
  if (bgRect) {
    const currentFill = bgRect.getAttribute('fill') || ''
    if (!currentFill.startsWith('url(')) {
      bgRect.setAttribute('fill', 'var(--canvas-bg, var(--bg-paper, #FAF9F6))')
    }
  }
  const svgMarkup = serializeSvg(safeSvg, false)
  onProgress?.('building', 40)

  // Phase 4: Create portable publication (inline photos)
  const portablePub = await createPortablePublication(publication)
  onProgress?.('building', 60)

  // Phase 5: Build data payload
  const payload = JSON.stringify({
    publication: portablePub,
    settings,
    themeVars,
    svgMarkup,
    defaultTheme: activeTheme,
  })
  onProgress?.('building', 70)

  // Phase 6: Optional encryption
  let dataJson: string
  let isEncrypted = false

  if (password) {
    onProgress?.('encrypting', 75)
    const encrypted = await encryptPayload(payload, password)
    dataJson = JSON.stringify(encrypted)
    isEncrypted = true
    onProgress?.('encrypting', 85)
  } else {
    dataJson = payload
    onProgress?.('assembling', 85)
  }

  // Phase 7: Build HTML
  onProgress?.('assembling', 90)
  const themeCss = buildAllExportThemesCss()
  const infoHeader = buildInfoHeader(publication)
  const statsHtml = buildStatsHtml(publication)
  const generatedAt = new Date().toLocaleString('zh-CN')
  const script = buildEmbeddedScript(dataJson, isEncrypted, activeTheme)

  const html = buildHtmlTemplate({
    title: (publication.title ?? '').trim() || '未命名',
    themeCss,
    infoHeader,
    statsHtml,
    script,
    isEncrypted,
    generatedAt,
    defaultTheme: activeTheme,
  })

  onProgress?.('done', 100)
  return html
}
