import type { ThemeMode, ThemeOption } from '../../stores/ui'
import { THEME_PRESETS } from '../../stores/ui'

export type { ThemeMode, ThemeOption }
export { THEME_PRESETS }

export interface ExportThemeVariables {
  '--canvas-bg': string
  '--bg-paper': string
  '--bg-shell': string
  '--bg-panel': string
  '--text-main': string
  '--text-sub': string
  '--text-soft': string
  '--tree-line-color': string
  '--card-panel-fill': string
  '--card-panel-stroke': string
  '--card-name-fill': string
  '--card-status-fill': string
  '--card-detail-fill': string
  '--card-inner-stroke': string
  '--card-header-fill': string
  '--card-hover-fill': string
  '--card-hover-stroke': string
  '--card-selected-stroke': string
  '--card-male-header': string
  '--card-female-header': string
  '--accent-signal': string
  '--accent-amber': string
  '--color-accent': string
  '--color-accent-deep': string
  '--color-warning': string
  '--color-neutral-1': string
  '--color-neutral-2': string
  '--color-neutral-3': string
  '--color-neutral-4': string
  '--color-neutral-5': string
  '--color-neutral-6': string
  '--color-neutral-7': string
  '--color-neutral-8': string
  '--color-neutral-9': string
  '--color-neutral-10': string
  '--color-male': string
  '--color-male-muted': string
  '--color-female': string
  '--color-female-muted': string
  '--color-alive': string
  '--color-deceased': string
  '--border-color': string
  '--line-soft': string
  '--color-card-stroke': string
  '--font-serif': string
  '--font-sans': string
}

const EXPORT_FONT_SERIF = "'Noto Serif SC', 'Source Han Serif SC', 'Songti SC', 'STSong', 'SimSun', serif"
const EXPORT_FONT_SANS = "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', system-ui, -apple-system, sans-serif"

export const EXPORT_THEME_VARIABLES: Record<ThemeMode, ExportThemeVariables> = {
  paper: {
    '--canvas-bg': '#F9F8F4',
    '--bg-paper': '#F9F8F4',
    '--bg-shell': '#F9F8F4',
    '--bg-panel': '#FFFFFF',
    '--text-main': '#363433',
    '--text-sub': '#6B6A64',
    '--text-soft': '#8B8982',
    '--tree-line-color': '#000000',
    '--card-panel-fill': '#FFFFFF',
    '--card-panel-stroke': '#E4E1D6',
    '--card-name-fill': '#22201E',
    '--card-status-fill': '#6B6A64',
    '--card-detail-fill': '#4F4D49',
    '--card-inner-stroke': '#E4E1D6',
    '--card-header-fill': '#F3F1EA',
    '--card-hover-fill': '#FBFAF6',
    '--card-hover-stroke': '#D2CDC0',
    '--card-selected-stroke': '#B83B2A',
    '--card-male-header': 'rgba(46, 92, 138, 0.08)',
    '--card-female-header': 'rgba(181, 61, 88, 0.08)',
    '--accent-signal': '#B83B2A',
    '--accent-amber': '#B48A44',
    '--color-accent': '#B83B2A',
    '--color-accent-deep': '#962D1F',
    '--color-warning': '#B48A44',
    '--color-neutral-1': '#F9F8F4',
    '--color-neutral-2': '#FFFFFF',
    '--color-neutral-3': '#F3F1EA',
    '--color-neutral-4': '#E4E1D6',
    '--color-neutral-5': '#D2CDC0',
    '--color-neutral-6': '#8B8982',
    '--color-neutral-7': '#6B6A64',
    '--color-neutral-8': '#4F4D49',
    '--color-neutral-9': '#363433',
    '--color-neutral-10': '#22201E',
    '--color-male': '#2E5C8A',
    '--color-male-muted': 'rgba(46, 92, 138, 0.08)',
    '--color-female': '#B53D58',
    '--color-female-muted': 'rgba(181, 61, 88, 0.08)',
    '--color-alive': '#3D7F5E',
    '--color-deceased': '#8B8982',
    '--border-color': '#E4E1D6',
    '--line-soft': '#D2CDC0',
    '--color-card-stroke': '#E4E1D6',
    '--font-serif': EXPORT_FONT_SERIF,
    '--font-sans': EXPORT_FONT_SANS,
  },
  slate: {
    '--canvas-bg': '#F5F7FA',
    '--bg-paper': '#F5F7FA',
    '--bg-shell': '#F5F7FA',
    '--bg-panel': '#FFFFFF',
    '--text-main': '#252D3A',
    '--text-sub': '#526174',
    '--text-soft': '#606D7E',
    '--tree-line-color': '#000000',
    '--card-panel-fill': '#FFFFFF',
    '--card-panel-stroke': '#DDE3EB',
    '--card-name-fill': '#192231',
    '--card-status-fill': '#526174',
    '--card-detail-fill': '#3C4B60',
    '--card-inner-stroke': '#DDE3EB',
    '--card-header-fill': '#EDF1F6',
    '--card-hover-fill': '#EDF1F6',
    '--card-hover-stroke': '#B7C2D0',
    '--card-selected-stroke': '#405E85',
    '--card-male-header': 'rgba(46, 92, 138, 0.08)',
    '--card-female-header': 'rgba(181, 61, 88, 0.08)',
    '--accent-signal': '#405E85',
    '--accent-amber': '#B48A44',
    '--color-accent': '#405E85',
    '--color-accent-deep': '#293F5C',
    '--color-warning': '#B48A44',
    '--color-neutral-1': '#F5F7FA',
    '--color-neutral-2': '#FFFFFF',
    '--color-neutral-3': '#EDF1F6',
    '--color-neutral-4': '#DDE3EB',
    '--color-neutral-5': '#B7C2D0',
    '--color-neutral-6': '#606D7E',
    '--color-neutral-7': '#526174',
    '--color-neutral-8': '#3C4B60',
    '--color-neutral-9': '#252D3A',
    '--color-neutral-10': '#192231',
    '--color-male': '#2E5C8A',
    '--color-male-muted': 'rgba(46, 92, 138, 0.08)',
    '--color-female': '#B53D58',
    '--color-female-muted': 'rgba(181, 61, 88, 0.08)',
    '--color-alive': '#3D7F5E',
    '--color-deceased': '#606D7E',
    '--border-color': '#DDE3EB',
    '--line-soft': '#DDE3EB',
    '--color-card-stroke': '#DDE3EB',
    '--font-serif': EXPORT_FONT_SERIF,
    '--font-sans': EXPORT_FONT_SANS,
  },
  pure: {
    '--canvas-bg': '#FAFAFA',
    '--bg-paper': '#FAFAFA',
    '--bg-shell': '#FAFAFA',
    '--bg-panel': '#FFFFFF',
    '--text-main': '#09090B',
    '--text-sub': '#71717A',
    '--text-soft': '#A1A1AA',
    '--tree-line-color': '#000000',
    '--card-panel-fill': '#FFFFFF',
    '--card-panel-stroke': '#E4E4E7',
    '--card-name-fill': '#09090B',
    '--card-status-fill': '#71717A',
    '--card-detail-fill': '#3F3F46',
    '--card-inner-stroke': '#E4E4E7',
    '--card-header-fill': '#F4F4F5',
    '--card-hover-fill': '#F4F4F5',
    '--card-hover-stroke': '#D4D4D8',
    '--card-selected-stroke': '#09090B',
    '--card-male-header': 'rgba(46, 92, 138, 0.08)',
    '--card-female-header': 'rgba(181, 61, 88, 0.08)',
    '--accent-signal': '#09090B',
    '--accent-amber': '#B48A44',
    '--color-accent': '#09090B',
    '--color-accent-deep': '#09090B',
    '--color-warning': '#B48A44',
    '--color-neutral-1': '#FAFAFA',
    '--color-neutral-2': '#FFFFFF',
    '--color-neutral-3': '#F4F4F5',
    '--color-neutral-4': '#E4E4E7',
    '--color-neutral-5': '#D4D4D8',
    '--color-neutral-6': '#A1A1AA',
    '--color-neutral-7': '#71717A',
    '--color-neutral-8': '#3F3F46',
    '--color-neutral-9': '#09090B',
    '--color-neutral-10': '#09090B',
    '--color-male': '#2E5C8A',
    '--color-male-muted': 'rgba(46, 92, 138, 0.08)',
    '--color-female': '#B53D58',
    '--color-female-muted': 'rgba(181, 61, 88, 0.08)',
    '--color-alive': '#3D7F5E',
    '--color-deceased': '#A1A1AA',
    '--border-color': '#E4E4E7',
    '--line-soft': '#E4E4E7',
    '--color-card-stroke': '#E4E4E7',
    '--font-serif': EXPORT_FONT_SERIF,
    '--font-sans': EXPORT_FONT_SANS,
  },
  pine: {
    '--canvas-bg': '#F7F8F6',
    '--bg-paper': '#F7F8F6',
    '--bg-shell': '#F7F8F6',
    '--bg-panel': '#FFFFFF',
    '--text-main': '#161D17',
    '--text-sub': '#5F685E',
    '--text-soft': '#8E968C',
    '--tree-line-color': '#000000',
    '--card-panel-fill': '#FFFFFF',
    '--card-panel-stroke': '#E2E5E0',
    '--card-name-fill': '#0D130E',
    '--card-status-fill': '#5F685E',
    '--card-detail-fill': '#353D34',
    '--card-inner-stroke': '#E2E5E0',
    '--card-header-fill': '#EFF1EE',
    '--card-hover-fill': '#EFF1EE',
    '--card-hover-stroke': '#CDD3CA',
    '--card-selected-stroke': '#14532D',
    '--card-male-header': 'rgba(46, 92, 138, 0.08)',
    '--card-female-header': 'rgba(181, 61, 88, 0.08)',
    '--accent-signal': '#14532D',
    '--accent-amber': '#B48A44',
    '--color-accent': '#14532D',
    '--color-accent-deep': '#052E16',
    '--color-warning': '#B48A44',
    '--color-neutral-1': '#F7F8F6',
    '--color-neutral-2': '#FFFFFF',
    '--color-neutral-3': '#EFF1EE',
    '--color-neutral-4': '#E2E5E0',
    '--color-neutral-5': '#CDD3CA',
    '--color-neutral-6': '#8E968C',
    '--color-neutral-7': '#5F685E',
    '--color-neutral-8': '#353D34',
    '--color-neutral-9': '#161D17',
    '--color-neutral-10': '#0D130E',
    '--color-male': '#2E5C8A',
    '--color-male-muted': 'rgba(46, 92, 138, 0.08)',
    '--color-female': '#B53D58',
    '--color-female-muted': 'rgba(181, 61, 88, 0.08)',
    '--color-alive': '#3D7F5E',
    '--color-deceased': '#8E968C',
    '--border-color': '#E2E5E0',
    '--line-soft': '#E2E5E0',
    '--color-card-stroke': '#E2E5E0',
    '--font-serif': EXPORT_FONT_SERIF,
    '--font-sans': EXPORT_FONT_SANS,
  },
  dark: {
    '--canvas-bg': '#0C0C0B',
    '--bg-paper': '#161513',
    '--bg-shell': '#0C0C0B',
    '--bg-panel': '#161513',
    '--text-main': '#E3E1DB',
    '--text-sub': '#A3A19D',
    '--text-soft': '#807E7A',
    '--tree-line-color': 'rgba(128, 126, 122, 0.55)',
    '--card-panel-fill': '#161513',
    '--card-panel-stroke': 'rgba(255, 255, 255, 0.07)',
    '--card-name-fill': '#FFFFFF',
    '--card-status-fill': '#A3A19D',
    '--card-detail-fill': '#C4C2BE',
    '--card-inner-stroke': 'rgba(255, 255, 255, 0.06)',
    '--card-header-fill': '#242220',
    '--card-hover-fill': '#242220',
    '--card-hover-stroke': 'rgba(255, 255, 255, 0.16)',
    '--card-selected-stroke': '#437EEB',
    '--card-male-header': 'rgba(87, 139, 191, 0.15)',
    '--card-female-header': 'rgba(220, 108, 133, 0.12)',
    '--accent-signal': '#437EEB',
    '--accent-amber': '#DFB15B',
    '--color-accent': '#437EEB',
    '--color-accent-deep': '#254F9E',
    '--color-warning': '#DFB15B',
    '--color-neutral-1': '#0C0C0B',
    '--color-neutral-2': '#161513',
    '--color-neutral-3': '#242220',
    '--color-neutral-4': '#383633',
    '--color-neutral-5': '#54524F',
    '--color-neutral-6': '#807E7A',
    '--color-neutral-7': '#A3A19D',
    '--color-neutral-8': '#C4C2BE',
    '--color-neutral-9': '#E3E1DB',
    '--color-neutral-10': '#F3F2EE',
    '--color-male': '#578BBF',
    '--color-male-muted': 'rgba(87, 139, 191, 0.15)',
    '--color-female': '#DC6C85',
    '--color-female-muted': 'rgba(220, 108, 133, 0.12)',
    '--color-alive': '#63B287',
    '--color-deceased': '#807E7A',
    '--border-color': 'rgba(255, 255, 255, 0.07)',
    '--line-soft': 'rgba(255, 255, 255, 0.07)',
    '--color-card-stroke': 'rgba(255, 255, 255, 0.07)',
    '--font-serif': EXPORT_FONT_SERIF,
    '--font-sans': EXPORT_FONT_SANS,
  },
}

const DARK_THEME_OVERRIDE_CSS = `
[data-theme="dark"] .person-card {
  --card-panel-fill: #161513 !important;
  --card-hover-fill: #242220 !important;
}
[data-theme="dark"] .person-card .person-card__name,
[data-theme="dark"] .person-card .person-card__name--compact,
[data-theme="dark"] .person-card--hovered .person-card__name,
[data-theme="dark"] .person-card--hovered .person-card__name--compact,
[data-theme="dark"] .person-card:hover .person-card__name--compact,
[data-theme="dark"] .person-card--selected .person-card__name--compact {
  fill: #FFFFFF !important;
}
[data-theme="dark"] .tree-lines path {
  stroke: rgba(128, 126, 122, 0.55);
}
[data-theme="dark"] .person-card__drop-line {
  stroke: rgba(255, 255, 255, 0.12);
}
`

export function getThemeCssVariables(theme: ThemeMode = 'pure'): Record<string, string> {
  const base = { ...EXPORT_THEME_VARIABLES[theme] }
  if (typeof window !== 'undefined' && document.documentElement.getAttribute('data-theme') === theme) {
    const computed = getComputedStyle(document.documentElement)
    for (const key of Object.keys(base) as (keyof ExportThemeVariables)[]) {
      const val = computed.getPropertyValue(key).trim()
      if (val) {
        base[key] = val
      }
    }
  }
  return base
}

export function buildExportThemeCss(targetTheme: ThemeMode = 'pure'): string {
  const vars = getThemeCssVariables(targetTheme)
  let css = `:root, svg, [data-theme="${targetTheme}"] {\n`
  for (const [key, val] of Object.entries(vars)) {
    css += `  ${key}: ${val};\n`
  }
  css += '}\n'

  if (targetTheme === 'dark') {
    css += DARK_THEME_OVERRIDE_CSS
  }

  return css
}

export function buildAllExportThemesCss(): string {
  let css = ''
  for (const preset of THEME_PRESETS) {
    const vars = EXPORT_THEME_VARIABLES[preset.id]
    const selector = preset.id === 'pure' ? ':root, [data-theme="pure"]' : `[data-theme="${preset.id}"]`
    css += `${selector} {\n`
    for (const [key, val] of Object.entries(vars)) {
      css += `  ${key}: ${val};\n`
    }
    css += '}\n'
  }

  css += DARK_THEME_OVERRIDE_CSS
  return css
}
