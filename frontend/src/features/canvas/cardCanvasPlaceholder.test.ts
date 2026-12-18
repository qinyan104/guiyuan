import { describe, expect, it, vi } from 'vitest'

import { defaultSettings } from '../../data/sampleFamily'
import type { PositionedCard } from '../../types/family'
import { type CardCanvasPlaceholderColors, drawCardCanvasPlaceholder } from './cardCanvasPlaceholder'

const card: PositionedCard = { personId: 'p1', x: 100, y: 80, width: 48, height: 180 }

const colors: CardCanvasPlaceholderColors = {
  panelFill: '#FAF7F0',
  panelStroke: '#D5CEC0',
  backgroundFill: '#FFFFFF',
  cardNameColor: '#111111',
  compactNameColor: '#222222',
  compactLineColor: '#B5A99A',
  fontFamily: '"Noto Serif SC", serif',
}

function createContext() {
  return {
    roundRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    fillText: vi.fn(),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    font: '',
    textAlign: '',
    textBaseline: '',
  } as unknown as CanvasRenderingContext2D
}

describe('drawCardCanvasPlaceholder', () => {
  it('draws the compact drop line and vertical name without a card frame', () => {
    const ctx = createContext()
    const roundRect = vi.mocked(ctx.roundRect)

    drawCardCanvasPlaceholder(ctx, card, { ...defaultSettings, showCard: false }, '张三', colors)

    expect(roundRect).not.toHaveBeenCalled()
    expect(ctx.fillRect).not.toHaveBeenCalled()
    expect(ctx.strokeRect).not.toHaveBeenCalled()
    expect(ctx.moveTo).toHaveBeenCalledWith(card.x + card.width / 2, card.y)
    expect(ctx.lineTo).toHaveBeenCalledWith(card.x + card.width / 2, card.y + card.height - 10)
    expect(ctx.arc).toHaveBeenCalledTimes(2)
    expect(ctx.fillText).toHaveBeenCalledTimes(2)
    expect(ctx.fillText).toHaveBeenNthCalledWith(
      1,
      '张',
      card.x + card.width / 2,
      card.y + defaultSettings.compactNameSize + 10,
    )
    expect(ctx.fillStyle).toBe(colors.compactNameColor)
    expect(ctx.font).toContain(colors.fontFamily)
  })

  it('matches the card frame radius, panel colors and name placement', () => {
    const ctx = createContext()

    drawCardCanvasPlaceholder(ctx, card, { ...defaultSettings, showCard: true }, '张三', colors)

    expect(ctx.roundRect).toHaveBeenCalledWith(card.x, card.y, card.width, card.height, defaultSettings.cardRadius)
    expect(ctx.strokeStyle).toBe(colors.panelStroke)
    expect(ctx.lineWidth).toBe(1.2)
    expect(ctx.fill).toHaveBeenCalled()
    expect(ctx.stroke).toHaveBeenCalled()
    expect(ctx.fillText).toHaveBeenCalledWith('张三', card.x + card.width / 2, card.y + 96)
    expect(ctx.font).toBe(`600 ${28 * defaultSettings.fontScale}px ${colors.fontFamily}`)
    expect(ctx.fillStyle).toBe(colors.cardNameColor)
  })
})
