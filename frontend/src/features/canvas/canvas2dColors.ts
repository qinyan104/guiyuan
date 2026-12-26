import type { PublicationSettings } from '../../types/family'

export interface CanvasColors {
  lineColor: string
  cardPanelFill: string
  cardPanelStroke: string
  backgroundFill: string
  cardNameColor: string
  compactNameColor: string
  compactLineColor: string
  fontFamily: string
}

export type CanvasColorSettings = Partial<
  Pick<PublicationSettings, 'cardBackgroundColor' | 'compactNameColor' | 'compactLineColor'>
>

/** 画布首次绘制前（`updateCanvasColors` 尚未执行）使用的初始配色。 */
export const DEFAULT_CANVAS_COLORS: CanvasColors = {
  lineColor: '#000000',
  cardPanelFill: '#FFFFFF',
  cardPanelStroke: 'rgba(0, 0, 0, 0.08)',
  backgroundFill: '#FFFFFF',
  cardNameColor: '#1D1D1F',
  compactNameColor: '#1D1D1F',
  compactLineColor: '#9CA3AF',
  fontFamily: '"Noto Serif SC", "Songti SC", serif',
}

export function readCanvasCssValue(styles: CSSStyleDeclaration, names: string[], fallback: string): string {
  for (const name of names) {
    const value = styles.getPropertyValue(name).trim()
    if (value) return value
  }
  return fallback
}

export function readCanvasColors(styles: CSSStyleDeclaration, settings: CanvasColorSettings = {}): CanvasColors {
  const themeDefaultFills = new Set(['#f3f1eb', '#ffffff'])
  const configuredPanelFill = settings.cardBackgroundColor?.trim()
  const configuredCompactName = settings.compactNameColor?.trim()
  const configuredCompactLine = settings.compactLineColor?.trim()
  return {
    lineColor: readCanvasCssValue(styles, ['--tree-line-color', '--color-tree-line'], '#000000'),
    cardPanelFill:
      configuredPanelFill && !themeDefaultFills.has(configuredPanelFill.toLowerCase())
        ? configuredPanelFill
        : readCanvasCssValue(styles, ['--card-panel-fill', '--color-card-fill'], '#FFFFFF'),
    cardPanelStroke: readCanvasCssValue(styles, ['--card-panel-stroke', '--color-card-stroke'], 'rgba(0, 0, 0, 0.08)'),
    backgroundFill: readCanvasCssValue(styles, ['--bg-panel', '--color-card-fill'], '#FFFFFF'),
    cardNameColor: readCanvasCssValue(
      styles,
      ['--card-name-fill', '--color-neutral-10', '--color-foreground'],
      '#1D1D1F',
    ),
    compactNameColor:
      configuredCompactName && configuredCompactName.toLowerCase() !== '#1d1d1f'
        ? configuredCompactName
        : readCanvasCssValue(styles, ['--card-compact-name-fill', '--card-name-fill', '--color-neutral-10'], '#1D1D1F'),
    compactLineColor:
      configuredCompactLine && configuredCompactLine.toLowerCase() !== '#c43a31' ? configuredCompactLine : '#B5A99A',
    fontFamily: readCanvasCssValue(styles, ['--font-serif'], '"Noto Serif SC", "Songti SC", serif'),
  }
}
