import viewerTemplate from './generated/shareViewerTemplate.html?raw'
import { escapeHtml } from './publicationExport'
import { THEME_PRESETS, type ThemeMode } from './exportTheme'

const scriptPattern = /<script\b[^>]*>([\s\S]*?)<\/script>/i
const compiledScript = viewerTemplate.match(scriptPattern)?.[1]
if (!compiledScript) throw new Error('Share viewer build is missing its inline runtime')
const htmlShell = viewerTemplate
  .replace(scriptPattern, '')
  .replace(/\/\*\s*__GUIYUAN_THEME_CSS__\s*\*\//, '__GUIYUAN_THEME_CSS__')
  .replace('</body>', '<script>__GUIYUAN_SCRIPT__</script>\n</body>')

function serializeInlineScriptValue(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

// Keep the existing helper contract while using the compiled TypeScript runtime.
export function buildEmbeddedScript(dataJson: string, isEncrypted: boolean, defaultTheme: ThemeMode = 'paper'): string {
  const plainData = isEncrypted ? 'null' : serializeInlineScriptValue(dataJson)
  const encryptedBlob = isEncrypted ? serializeInlineScriptValue(JSON.parse(dataJson)) : 'null'
  return `(function() {
  'use strict';
  var DATA_JSON = ${plainData};
  var ENCRYPTED_BLOB = ${encryptedBlob};
  var DEFAULT_THEME = ${serializeInlineScriptValue(defaultTheme)};
  ${compiledScript}
})();`
}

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
  const defaultTheme = THEME_PRESETS.find(theme => theme.id === options.defaultTheme)?.id || 'paper'
  const replacements: Record<string, string> = {
    TITLE: escapeHtml(options.isEncrypted ? '加密族谱' : options.title),
    DEFAULT_THEME: defaultTheme,
    // CSS and JavaScript are raw-text HTML contexts: prevent closing their tags.
    THEME_CSS: options.themeCss.replace(/</g, '\\3c '),
    THEME_OPTIONS: THEME_PRESETS.map(
      theme =>
        `<button type="button" class="theme-option${theme.id === defaultTheme ? ' active' : ''}" data-theme-id="${theme.id}"><span class="theme-dot" style="background: ${escapeHtml(theme.accentColor)}"></span><span>${escapeHtml(theme.name)}</span></button>`,
    ).join('\n'),
    SCRIPT: options.script
      .replace(/<\/script/gi, '<\\/script')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029'),
  }
  // One pass prevents placeholder-like text in publication data from being substituted again.
  return htmlShell.replace(
    /__GUIYUAN_(TITLE|DEFAULT_THEME|THEME_CSS|THEME_OPTIONS|SCRIPT)__/g,
    (_, key: string) => replacements[key],
  )
}
