import { describe, expect, it } from 'vitest'

import { DEFAULT_CANVAS_COLORS, readCanvasColors, readCanvasCssValue } from './canvas2dColors'

function makeStyles(values: Record<string, string>): CSSStyleDeclaration {
  return {
    getPropertyValue: (name: string) => values[name] ?? '',
  } as unknown as CSSStyleDeclaration
}

describe('readCanvasCssValue', () => {
  it('returns the first non-empty variable', () => {
    const styles = makeStyles({ '--color-tree-line': '  #111111  ', '--tree-line-color': '' })

    expect(readCanvasCssValue(styles, ['--tree-line-color', '--color-tree-line'], '#000000')).toBe('#111111')
  })

  it('falls back when no variable is defined', () => {
    expect(readCanvasCssValue(makeStyles({}), ['--missing'], 'fallback')).toBe('fallback')
  })
})

describe('readCanvasColors', () => {
  it('uses the built-in fallbacks when no CSS variables or settings are provided', () => {
    expect(readCanvasColors(makeStyles({}))).toEqual({
      lineColor: '#000000',
      cardPanelFill: '#FFFFFF',
      cardPanelStroke: 'rgba(0, 0, 0, 0.08)',
      backgroundFill: '#FFFFFF',
      cardNameColor: '#1D1D1F',
      compactNameColor: '#1D1D1F',
      compactLineColor: '#B5A99A',
      fontFamily: '"Noto Serif SC", "Songti SC", serif',
    })
  })

  it('resolves theme variables before falling back', () => {
    const styles = makeStyles({
      '--tree-line-color': '#222222',
      '--card-panel-fill': '#fafafa',
      '--card-panel-stroke': '#dddddd',
      '--bg-panel': '#fcfcfc',
      '--card-name-fill': '#333333',
      '--card-compact-name-fill': '#444444',
      '--font-serif': 'Georgia, serif',
    })

    expect(readCanvasColors(styles)).toEqual({
      lineColor: '#222222',
      cardPanelFill: '#fafafa',
      cardPanelStroke: '#dddddd',
      backgroundFill: '#fcfcfc',
      cardNameColor: '#333333',
      compactNameColor: '#444444',
      compactLineColor: '#B5A99A',
      fontFamily: 'Georgia, serif',
    })
  })

  it('prefers configured panel fill over theme default fills', () => {
    const styles = makeStyles({ '--card-panel-fill': '#f3f1eb' })

    expect(readCanvasColors(styles, { cardBackgroundColor: ' #eeeeee ' }).cardPanelFill).toBe('#eeeeee')
    // 主题默认底色（#f3f1eb / #ffffff）不算用户配置，回落到 CSS 变量。
    expect(readCanvasColors(styles, { cardBackgroundColor: '#FFFFFF' }).cardPanelFill).toBe('#f3f1eb')
  })

  it('prefers configured compact colors unless they are the built-in defaults', () => {
    const styles = makeStyles({ '--card-compact-name-fill': '#555555' })

    expect(readCanvasColors(styles, { compactNameColor: '#0f0f0f' }).compactNameColor).toBe('#0f0f0f')
    expect(readCanvasColors(styles, { compactNameColor: '#1D1D1F' }).compactNameColor).toBe('#555555')
    expect(readCanvasColors(makeStyles({}), { compactLineColor: '#123456' }).compactLineColor).toBe('#123456')
    expect(readCanvasColors(makeStyles({}), { compactLineColor: '#C43A31' }).compactLineColor).toBe('#B5A99A')
  })

  it('exposes the initial colors used before the first theme read', () => {
    expect(DEFAULT_CANVAS_COLORS.compactLineColor).toBe('#9CA3AF')
    expect(DEFAULT_CANVAS_COLORS.fontFamily).toBe('"Noto Serif SC", "Songti SC", serif')
  })
})
