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
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary)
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

export function buildHtmlTemplate(options: {
  title: string
  themeCss: string
  infoHeader: string
  statsHtml: string
  script: string
  isEncrypted: boolean
  generatedAt: string
  defaultTheme?: ThemeMode
}): string {
  const defaultTheme = options.defaultTheme || 'paper'
  return `<!DOCTYPE html>
<html lang="zh-CN" data-theme="${defaultTheme}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(options.isEncrypted ? '加密族谱' : options.title)} - 族谱分享</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&family=Noto+Serif+SC:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
${options.themeCss}

:root {
  --font-serif: 'Noto Serif SC', 'Songti SC', 'STSong', 'SimSun', serif;
  --font-sans: 'Manrope', 'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif;
}

* { margin: 0; padding: 0; box-sizing: border-box; }

body {
  font-family: var(--font-sans);
  background: var(--shell-bg-image, var(--bg-shell, #f5f0e8));
  color: var(--text-main, #241a10);
  overflow: hidden;
  height: 100vh;
  display: flex;
  flex-direction: column;
}

/* Password gate */
#password-gate {
  display: none;
  position: fixed;
  inset: 0;
  background: var(--shell-bg-image, var(--bg-shell, #f5f0e8));
  z-index: 9999;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 20px;
}
#password-gate .gate-box {
  background: var(--bg-paper, #fff9ef);
  border: 1px solid var(--card-panel-stroke, rgba(0,0,0,0.08));
  border-radius: 8px;
  padding: 48px;
  text-align: center;
  max-width: 380px;
  width: 90%;
  box-shadow: 0 8px 32px rgba(0,0,0,0.06);
}
#password-gate h2 {
  font-family: 'Songti SC', 'SimSun', serif;
  font-size: 1.2rem;
  margin-bottom: 8px;
}
#password-gate p {
  font-size: 0.85rem;
  color: var(--text-soft, #8a8078);
  margin-bottom: 24px;
}
#pwd-input {
  width: 100%;
  padding: 14px 16px;
  border: 1px solid var(--card-panel-stroke, #e0ddd8);
  border-radius: 4px;
  font-size: 1rem;
  background: var(--bg-shell, #f5f0e8);
  color: var(--text-main, #241a10);
  outline: none;
  margin-bottom: 12px;
}
#pwd-input:focus {
  border-color: var(--accent-signal, #b08d57);
}
#pwd-submit {
  width: 100%;
  padding: 14px;
  background: var(--accent-signal, #b08d57);
  color: #fff;
  border: none;
  border-radius: 4px;
  font-size: 0.9rem;
  font-weight: 600;
  cursor: pointer;
}
#pwd-submit:hover { opacity: 0.9; }
#pwd-error {
  color: #c0392b;
  font-size: 0.8rem;
  min-height: 1.2em;
  margin-top: 4px;
}

/* App layout */
#app {
  display: none;
  flex-direction: column;
  height: 100vh;
  overflow: hidden;
}

/* Header */
#pub-header {
  padding: 16px 28px 14px;
  background: color-mix(in srgb, var(--bg-paper, #FAF9F6) 92%, transparent);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border-bottom: 1px solid var(--card-panel-stroke, rgba(0,0,0,0.08));
  position: relative;
  flex-shrink: 0;
  z-index: 30;
  transition: padding 0.25s ease;
}
#pub-header.collapsed #pub-header-content,
#pub-header.collapsed #share-toolbar {
  display: none;
}
#pub-header.collapsed {
  padding: 10px 28px;
  min-height: 50px;
}
#pub-header h1 {
  font-family: 'Noto Serif SC', 'Songti SC', 'STSong', serif;
  font-size: 1.35rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  margin-bottom: 2px;
  padding-right: 220px;
}
#pub-header h2 {
  font-family: 'Noto Serif SC', 'Songti SC', 'STSong', serif;
  font-size: 0.9rem;
  font-weight: 400;
  color: var(--text-soft, #8a8078);
  margin-bottom: 8px;
}
.pub-info {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}
.info-desc {
  font-size: 0.82rem;
  color: var(--text-sub, #6b6252);
  line-height: 1.55;
  width: 100%;
  margin-bottom: 2px;
}
.info-tag {
  font-size: 0.72rem;
  padding: 3px 10px;
  background: var(--bg-shell, #f5f0e8);
  border-radius: 999px;
  color: var(--text-sub, #6b6252);
  border: 1px solid var(--card-panel-stroke, rgba(0,0,0,0.08));
}
#header-actions {
  position: absolute;
  right: 28px;
  top: 14px;
  display: flex;
  align-items: center;
  gap: 6px;
  z-index: 40;
}
.theme-dropdown-container {
  position: relative;
}
#layout-btn,
#theme-btn,
#header-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 30px;
  font-size: 12px;
  font-weight: 500;
  padding: 0 12px;
  background: var(--bg-panel, #f3f1eb);
  border: 1px solid var(--card-panel-stroke, rgba(0,0,0,0.1));
  border-radius: 999px;
  cursor: pointer;
  color: var(--text-main, #241a10);
  transition: border-color 0.15s ease, background 0.15s ease, color 0.15s ease;
}
#layout-btn:hover,
#theme-btn:hover,
#header-toggle:hover {
  border-color: var(--color-accent, #9a4d36);
  color: var(--color-accent, #9a4d36);
}
.theme-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  display: inline-block;
  flex-shrink: 0;
  border: 1px solid rgba(0,0,0,0.12);
}
.theme-chevron {
  font-size: 0.65rem;
  color: var(--text-soft, #8a8078);
}
.theme-menu {
  display: none;
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  background: var(--bg-panel, #ffffff);
  border: 1px solid var(--card-panel-stroke, rgba(0,0,0,0.12));
  border-radius: 6px;
  box-shadow: 0 4px 16px rgba(0,0,0,0.15);
  padding: 4px;
  min-width: 120px;
  z-index: 100;
  flex-direction: column;
  gap: 2px;
}
.theme-menu.show {
  display: flex;
}
.theme-option {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border: none;
  background: transparent;
  color: var(--text-main, #241a10);
  font-size: 0.75rem;
  border-radius: 4px;
  cursor: pointer;
  text-align: left;
  width: 100%;
}
.theme-option:hover {
  background: var(--card-header-fill, rgba(0,0,0,0.05));
}
.theme-option.active {
  font-weight: 600;
  color: var(--accent-signal, #c63c2e);
}
#header-toggle:hover { color: var(--color-accent, #9a4d36); }

/* Tree viewport */
#tree-viewport {
  flex: 1;
  overflow: hidden;
  position: relative;
  background: var(--canvas-bg, var(--bg-paper, #fff9ef));
  cursor: grab;
}
#tree-viewport:active { cursor: grabbing; }
#tree-camera {
  position: absolute;
  left: 0;
  top: 0;
  transform-origin: 0 0;
}
#tree-camera svg {
  display: block;
}
#tree-camera .person-card {
  cursor: pointer;
}

/* Detail panel */
#detail-panel {
  position: fixed;
  inset: 0;
  background: rgba(20,19,18,0.22);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.25s ease;
  z-index: 1000;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}
#detail-panel.visible {
  opacity: 1;
  pointer-events: auto;
}
.detail-card {
  width: 860px;
  max-width: calc(100vw - 20px);
  max-height: 88vh;
  background: rgba(249,248,245,0.95);
  backdrop-filter: blur(32px);
  -webkit-backdrop-filter: blur(32px);
  border-radius: var(--radius-xl, 24px);
  border: 1px solid rgba(255,255,255,0.45);
  box-shadow: 0 24px 64px rgba(20,19,18,0.12), inset 0 1px 0 rgba(255,255,255,0.66);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  transform: translateY(18px) scale(0.98);
  transition: transform 0.3s cubic-bezier(0.22, 1, 0.36, 1);
}
#detail-panel.visible .detail-card {
  transform: translateY(0) scale(1);
}
.detail-bar {
  display: flex;
  align-items: center;
  padding: 16px 22px 10px;
  flex-shrink: 0;
  border-bottom: 1px solid var(--color-card-stroke, rgba(120,118,112,0.16));
  background: linear-gradient(180deg, rgba(255,255,255,0.55), rgba(255,255,255,0));
}
.detail-bar > span:first-child,
#detail-close {
  min-width: 44px;
}
.detail-bar-title {
  flex: 1;
  text-align: center;
  font-size: 16px;
  font-weight: 600;
  color: var(--color-neutral-10, #241a10);
}
#detail-close {
  border: 0;
  background: none;
  color: var(--color-accent, var(--accent-signal, #9a4d36));
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
  padding: 0;
  text-align: right;
}
#detail-close:hover {
  opacity: 0.72;
}

#detail-content {
  padding: 0;
  overflow: hidden;
  flex: 1;
  min-height: 0;
  display: flex;
}
.detail-body {
  display: flex;
  gap: 0;
  overflow: hidden;
  flex: 1;
  min-height: 0;
}
.detail-left,
.detail-right {
  overflow-y: auto;
}
.detail-left::-webkit-scrollbar,
.detail-right::-webkit-scrollbar { width: 3px; }
.detail-left::-webkit-scrollbar-thumb,
.detail-right::-webkit-scrollbar-thumb { background: color-mix(in srgb, var(--color-neutral-7, #8a8078) 18%, transparent); border-radius: 3px; }
.detail-left {
  width: 220px;
  flex-shrink: 0;
  padding: 24px 20px 22px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  border-right: 1px solid var(--color-card-stroke, rgba(120,118,112,0.16));
  background: linear-gradient(180deg, rgba(255,255,255,0.3), rgba(255,255,255,0));
}
.detail-right {
  flex: 1;
  padding: 24px 24px 22px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.detail-profile {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  width: 100%;
}
.detail-avatar {
  width: 96px;
  height: 96px;
  border-radius: var(--radius-lg, 14px);
  object-fit: contain;
  border: 1px solid var(--color-card-stroke, rgba(120,118,112,0.16));
  background: var(--color-neutral-2, #f1eee7);
}
.detail-avatar--empty {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--color-neutral-7, #8a8078);
  font-size: 32px;
  font-weight: 700;
}
.detail-name {
  font-family: 'Songti SC', 'SimSun', serif;
  font-size: 28px;
  line-height: 1.2;
  font-weight: 700;
  color: var(--color-neutral-9, #241a10);
  padding: 4px 0;
  text-align: center;
}
.detail-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  justify-content: center;
}
.detail-tags span {
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  border-radius: var(--radius-full, 999px);
  background: rgba(255,255,255,0.86);
  border: 1px solid var(--color-card-stroke, rgba(120,118,112,0.16));
  color: var(--color-neutral-8, #6f6254);
  font-size: 11px;
  font-weight: 600;
}
.detail-tags .alive { color: #416f57; }
.detail-tags .deceased { color: var(--color-neutral-7, #746b61); }

.detail-group {
  background: var(--color-neutral-1, rgba(255,255,255,0.72));
  border: 1px solid var(--color-card-stroke, rgba(120,118,112,0.16));
  border-radius: var(--radius-lg, 14px);
  padding: 16px;
}
.detail-group-title {
  font-size: 11px;
  font-weight: 600;
  color: var(--color-neutral-9, #241a10);
  margin-bottom: 12px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--color-card-stroke, rgba(120,118,112,0.14));
}
.detail-fields {
  display: grid;
  gap: 1px;
}
.detail-field {
  display: grid;
  grid-template-columns: 56px 1fr;
  gap: 12px;
  padding: 8px 0;
  font-size: 14px;
}
.detail-field + .detail-field {
  border-top: 1px solid var(--color-card-stroke, rgba(120,118,112,0.12));
}
.detail-label {
  color: var(--color-neutral-7, #8a8078);
  font-size: 12px;
  font-weight: 500;
}
.detail-value {
  color: var(--color-neutral-9, #241a10);
  line-height: 1.6;
  word-break: break-word;
  font-weight: 500;
}

.detail-relations {
  display: grid;
  gap: 10px;
}
.rel-group {
  margin: 0;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 10px 0;
}
.rel-group + .rel-group {
  border-top: 1px solid var(--color-card-stroke, rgba(120,118,112,0.16));
}
.rel-label {
  width: 36px;
  flex-shrink: 0;
  padding-top: 6px;
  font-size: 13px;
  font-weight: 600;
  color: var(--color-neutral-9, #241a10);
}
.rel-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.rel-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  padding: 6px 12px 6px 6px;
  background: var(--color-neutral-1, rgba(255,255,255,0.86));
  border: 1px solid var(--color-card-stroke, rgba(120,118,112,0.16));
  border-radius: var(--radius-md, 10px);
  cursor: pointer;
  color: var(--color-neutral-9, #241a10);
  font-weight: 500;
  transition: all 0.15s;
}
.rel-avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--color-neutral-7, #8a8078) 10%, transparent);
  font-size: 10px;
  font-weight: 600;
  color: var(--color-neutral-7, #8a8078);
  flex-shrink: 0;
}
.rel-name {
  max-width: 70px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rel-item.gm { background: color-mix(in srgb, var(--color-accent, #9a4d36) 6%, transparent); }
.rel-item.gf { background: color-mix(in srgb, var(--color-error, #c43a31) 6%, transparent); }
.rel-item:hover {
  border-color: var(--color-accent, var(--accent-signal, #9a4d36));
  background: color-mix(in srgb, var(--color-accent, #9a4d36) 4%, transparent);
  color: var(--color-accent, var(--accent-signal, #9a4d36));
}

/* Toolbar (Search + View Switch) */
#share-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 10px;
  flex-wrap: wrap;
}
#share-search-wrap {
  position: relative;
  flex: 1;
  min-width: 180px;
  max-width: 320px;
}
#share-search-input {
  width: 100%;
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid var(--card-panel-stroke, rgba(0,0,0,0.12));
  background: var(--bg-shell, #f5f0e8);
  color: var(--text-main, #241a10);
  font-size: 13px;
  outline: none;
}
#share-search-input:focus {
  border-color: var(--color-accent, #9a4d36);
}
#share-search-results {
  display: none;
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  right: 0;
  max-height: 260px;
  overflow-y: auto;
  background: var(--bg-paper, #fff9ef);
  border: 1px solid var(--card-panel-stroke, rgba(0,0,0,0.12));
  border-radius: 12px;
  box-shadow: 0 10px 28px rgba(0,0,0,0.14);
  z-index: 60;
}
#share-search-results.open { display: block; }
.search-result-item {
  width: 100%;
  text-align: left;
  padding: 8px 12px;
  border: none;
  background: transparent;
  color: var(--text-main, #241a10);
  font-size: 13px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.search-result-item:hover {
  background: color-mix(in srgb, var(--color-accent, #9a4d36) 8%, transparent);
}
.search-result-meta {
  font-size: 11px;
  color: var(--text-soft, #8a8078);
  white-space: nowrap;
}
.view-switch {
  display: inline-flex;
  padding: 2px;
  border-radius: 999px;
  background: var(--bg-shell, #f5f0e8);
  border: 1px solid var(--card-panel-stroke, rgba(0,0,0,0.1));
}
.view-switch-btn {
  border: none;
  background: transparent;
  color: var(--text-soft, #8a8078);
  font-size: 12px;
  font-weight: 500;
  padding: 5px 12px;
  border-radius: 999px;
  cursor: pointer;
}
.view-switch-btn.active {
  background: var(--bg-paper, #fff9ef);
  color: var(--text-main, #241a10);
  box-shadow: 0 1px 4px rgba(0,0,0,0.08);
}

/* Zoom controls */
#zoom-controls {
  position: absolute;
  left: 16px;
  bottom: 16px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px;
  border-radius: 999px;
  background: var(--bg-paper, rgba(255, 249, 239, 0.94));
  border: 1px solid var(--card-panel-stroke, rgba(0,0,0,0.12));
  box-shadow: 0 4px 14px rgba(0,0,0,0.1);
  z-index: 20;
}
.zoom-btn {
  border: none;
  background: transparent;
  color: var(--text-main, #241a10);
  font-size: 13px;
  font-weight: 600;
  min-width: 30px;
  height: 30px;
  padding: 0 8px;
  border-radius: 999px;
  cursor: pointer;
}
.zoom-btn:hover {
  background: color-mix(in srgb, var(--color-accent, #9a4d36) 10%, transparent);
  color: var(--color-accent, #9a4d36);
}

/* Directory view */
#directory-view {
  display: none;
  flex: 1;
  overflow-y: auto;
  padding: 20px 24px 32px;
}
.dir-container {
  max-width: 820px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.dir-gen-group {
  background: var(--bg-paper, #fff9ef);
  border: 1px solid var(--card-panel-stroke, rgba(0,0,0,0.08));
  border-radius: 14px;
  padding: 14px 16px;
}
.dir-gen-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-accent, #9a4d36);
  margin-bottom: 10px;
  display: flex;
  justify-content: space-between;
}
.dir-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 8px;
}
.dir-person-btn {
  text-align: left;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--card-panel-stroke, rgba(0,0,0,0.08));
  background: var(--bg-shell, #f5f0e8);
  color: var(--text-main, #241a10);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.dir-person-btn:hover {
  border-color: var(--color-accent, #9a4d36);
}
.dir-person-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-weight: 600;
  font-size: 14px;
}
.dir-person-dates {
  font-size: 11.5px;
  color: var(--text-soft, #8a8078);
}

/* Top-right floating layout panel */
#layout-panel {
  display: none;
  position: fixed;
  top: 56px;
  right: 28px;
  width: 286px;
  max-height: calc(100vh - 108px);
  overflow-y: auto;
  background: color-mix(in srgb, var(--bg-paper, #FAF9F6) 92%, transparent);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border: 1px solid var(--card-panel-stroke, rgba(0,0,0,0.1));
  border-radius: 18px;
  box-shadow: 0 18px 42px rgba(0,0,0,0.16);
  padding: 16px;
  z-index: 55;
}
#layout-panel.open { display: block; }
.lp-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--card-panel-stroke, rgba(0,0,0,0.08));
}
.lp-head h3 {
  font-family: 'Noto Serif SC', 'Songti SC', serif;
  font-size: 14.5px;
  font-weight: 700;
  color: var(--text-main, #241a10);
}
.lp-head-btns { display: flex; align-items: center; gap: 6px; }
.lp-mini-btn {
  border: 1px solid var(--card-panel-stroke, rgba(0,0,0,0.1));
  background: var(--bg-panel, #f3f1eb);
  color: var(--text-sub, #6b6252);
  border-radius: 999px;
  padding: 3px 9px;
  font-size: 11px;
  cursor: pointer;
  transition: all 0.15s ease;
}
.lp-mini-btn:hover { color: var(--color-accent, #9a4d36); border-color: var(--color-accent, #9a4d36); }
.lp-group { margin-bottom: 14px; }
.lp-group:last-child { margin-bottom: 0; }
.lp-group-title {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--text-soft, #8a8078);
  margin-bottom: 8px;
}
.lp-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 12.5px;
  color: var(--text-main, #241a10);
  margin-bottom: 8px;
  padding: 8px 10px;
  border-radius: 10px;
  background: var(--bg-panel, #f3f1eb);
  border: 1px solid var(--card-panel-stroke, rgba(0,0,0,0.06));
}
.lp-row input[type="range"] { flex: 1; accent-color: var(--color-accent, #9a4d36); }
.lp-row input[type="color"] {
  width: 24px;
  height: 24px;
  padding: 0;
  border: 1px solid var(--card-panel-stroke, rgba(0,0,0,0.15));
  border-radius: 50%;
  background: transparent;
  cursor: pointer;
}
.lp-toggle-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}
.lp-check {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--text-main, #241a10);
  padding: 7px 10px;
  border-radius: 10px;
  background: var(--bg-panel, #f3f1eb);
  border: 1px solid var(--card-panel-stroke, rgba(0,0,0,0.06));
  cursor: pointer;
  transition: border-color 0.15s ease;
}
.lp-check:hover {
  border-color: var(--color-accent, #9a4d36);
}
.lp-check input { accent-color: var(--color-accent, #9a4d36); }

/* Footer */
#pub-footer {
  padding: 10px 32px;
  background: var(--bg-paper, #fff9ef);
  border-top: 1px solid var(--card-panel-stroke, rgba(0,0,0,0.06));
  font-size: 0.75rem;
  color: var(--text-soft, #8a8078);
  display: flex;
  justify-content: space-between;
  flex-shrink: 0;
}

@media (max-width: 900px) {
  #pub-header { padding: 10px 14px; }
  #pub-header.collapsed { padding: 10px 14px; }
  #pub-header h1 { font-size: 1.08rem; padding-right: 175px; }
  #header-actions { right: 14px; top: 10px; gap: 4px; }
  #layout-btn, #theme-btn, #header-toggle { height: 28px; padding: 0 9px; font-size: 11px; }
  #detail-panel {
    padding: 12px;
  }
  .detail-card {
    max-height: 88vh;
    border-radius: 18px;
  }
  .detail-body { flex-direction: column; }
  .detail-left {
    width: auto;
    border-right: none;
    border-bottom: 1px solid rgba(120,118,112,0.16);
  }
  .detail-right { padding: 18px 16px 20px; }
  #tree-viewport { font-size: 16px; }
  #detail-close { width: auto; height: auto; font-size: 15px; }
  .detail-field { grid-template-columns: 48px 1fr; }
  #pub-footer { padding: 8px 12px; flex-direction: column; gap: 4px; font-size: 0.78rem; }
  #share-toolbar { margin-top: 8px; }
  #share-search-wrap { max-width: none; }
  #zoom-controls { left: 12px; bottom: 12px; }
  #layout-panel { left: 10px; right: 10px; width: auto; top: 68px; max-height: 70vh; }
  #directory-view { padding: 12px 12px 24px; }
  .dir-grid { grid-template-columns: 1fr; }
  #password-gate input {
    font-size: 16px;
    padding: 12px 16px;
  }
  #password-gate button {
    padding: 12px 24px;
    font-size: 16px;
  }
}
</style>
</head>
<body>

<div id="password-gate">
  <div class="gate-box">
    <h2>\u65cf\u8c31\u5df2\u52a0\u5bc6</h2>
    <p>\u8bf7\u8f93\u5165\u5bc6\u7801\u4ee5\u67e5\u770b\u5185\u5bb9</p>
    <input type="password" id="pwd-input" placeholder="\u8bf7\u8f93\u5165\u5bc6\u7801" autocomplete="off">
    <button id="pwd-submit">解密</button>
    <div id="pwd-error"></div>
  </div>
</div>

<div id="app">
  <header id="pub-header">
    <div id="header-actions">
      <button id="layout-btn" class="lp-mini-btn" type="button" title="版式与显示设置">版式</button>
      <div class="theme-dropdown-container">
        <button id="theme-btn" type="button" title="切换配色">
          <span class="theme-dot" id="current-theme-dot"></span>
          <span id="current-theme-name">配色</span>
          <span class="theme-chevron">&#9662;</span>
        </button>
        <div id="theme-menu" class="theme-menu">
          ${THEME_PRESETS.map(t => `<button type="button" class="theme-option${t.id === defaultTheme ? ' active' : ''}" data-theme-id="${t.id}"><span class="theme-dot" style="background: ${t.accentColor}"></span><span>${escapeHtml(t.name)}</span></button>`).join('\n          ')}
        </div>
      </div>
      <button id="header-toggle" type="button">收起</button>
    </div>
    <div id="pub-header-content">${options.isEncrypted ? '' : options.infoHeader}</div>
    <div id="share-toolbar">
      <div id="share-search-wrap">
        <input id="share-search-input" type="search" placeholder="搜索姓名或字号定位..." autocomplete="off">
        <div id="share-search-results"></div>
      </div>
      <div class="view-switch" role="tablist" aria-label="显示模式">
        <button id="view-btn-tree" class="view-switch-btn active" type="button">世系图</button>
        <button id="view-btn-dir" class="view-switch-btn" type="button">世系名录</button>
      </div>
    </div>
  </header>

  <aside id="layout-panel" aria-label="版式设置">
    <div class="lp-head">
      <h3>版式设置</h3>
      <div class="lp-head-btns">
        <button id="lp-reset-btn" class="lp-mini-btn" type="button">恢复默认</button>
        <button id="lp-close-btn" class="lp-mini-btn" type="button">关闭</button>
      </div>
    </div>
    <div class="lp-group">
      <div class="lp-group-title">卡片外观与字号</div>
      <label class="lp-row">
        <span>字体倍率</span>
        <input id="lp-font-scale" type="range" min="0.72" max="1.40" step="0.02" value="1">
        <span id="lp-font-scale-val">1.00x</span>
      </label>
      <label class="lp-row">
        <span>卡片圆角</span>
        <input id="lp-radius" type="range" min="0" max="32" step="2" value="24">
        <span id="lp-radius-val">24px</span>
      </label>
      <label class="lp-row">
        <span>卡片阴影</span>
        <input id="lp-shadow" type="range" min="0" max="40" step="2" value="18">
        <span id="lp-shadow-val">18%</span>
      </label>
      <label class="lp-row">
        <span>卡片底色</span>
        <div style="display:flex;align-items:center;gap:6px;">
          <input id="lp-bg-color" type="color" value="#F3F1EB">
          <button id="lp-bg-clear" class="lp-mini-btn" type="button">随主题</button>
        </div>
      </label>
    </div>
    <div class="lp-group">
      <div class="lp-group-title">内容显示</div>
      <label class="lp-check" style="margin-bottom:6px;"><input type="checkbox" data-lp-toggle="showCard" checked><span>显示卡片框体</span></label>
      <div class="lp-toggle-grid">
        <label class="lp-check"><input type="checkbox" data-lp-toggle="showBirth" checked><span>生年</span></label>
        <label class="lp-check"><input type="checkbox" data-lp-toggle="showDeath" checked><span>卒年</span></label>
        <label class="lp-check"><input type="checkbox" data-lp-toggle="showAge" checked><span>年龄</span></label>
        <label class="lp-check"><input type="checkbox" data-lp-toggle="showNote" checked><span>注记</span></label>
        <label class="lp-check"><input type="checkbox" data-lp-toggle="showStatus" checked><span>在世状态</span></label>
        <label class="lp-check"><input type="checkbox" data-lp-toggle="showPhoto" checked><span>照片</span></label>
        <label class="lp-check"><input type="checkbox" data-lp-toggle="showLineage" checked><span>世系标记</span></label>
      </div>
      <p style="margin-top:8px;font-size:11px;color:var(--text-soft,#8a8078);line-height:1.4;">注：卡片宽度与代际/兄弟间距请在导出前于工作台调整。</p>
    </div>
  </aside>

  <main id="tree-viewport">
    <div id="tree-camera"></div>
    <div id="zoom-controls" aria-label="缩放控制">
      <button id="zoom-out-btn" class="zoom-btn" type="button" title="缩小">－</button>
      <button id="zoom-reset-btn" class="zoom-btn" type="button" title="适应全图">全图</button>
      <button id="zoom-in-btn" class="zoom-btn" type="button" title="放大">＋</button>
    </div>
  </main>

  <section id="directory-view" aria-label="世系名录">
    <div id="directory-content" class="dir-container"></div>
  </section>

  <aside id="detail-panel">
    <div class="detail-card">
      <div class="detail-bar">
        <span></span>
        <span class="detail-bar-title">人物信息</span>
        <button id="detail-close">关闭</button>
      </div>
      <div id="detail-content"></div>
    </div>
  </aside>

  <footer id="pub-footer">
    <span id="pub-stats">${options.isEncrypted ? '' : options.statsHtml}</span>
    <span>生成于：${escapeHtml(options.generatedAt)} · 族谱分享</span>
  </footer>
</div>

<script>
${options.script}
</script>
</body>
</html>`
}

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
  if (svgStyle && svgStyle.textContent) {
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
    title: publication.title.trim() || '未命名',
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
