import { describe, expect, it, vi } from 'vitest'

import { defaultSettings } from '../../data/sampleFamily'
import type { PositionedCard } from '../../types/family'
import { drawCardCanvasPlaceholder } from './cardCanvasPlaceholder'

const card: PositionedCard = { personId: 'p1', x: 100, y: 80, width: 48, height: 180 }

function createContext() {
  return {
    roundRect: vi.fn(),
    beginPath: vi.fn(),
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
  it('draws vertical text without a card frame in compact mode', () => {
    const ctx = createContext()
    const roundRect = vi.mocked(ctx.roundRect)

    drawCardCanvasPlaceholder(ctx, card, { ...defaultSettings, showCard: false }, '张三', {
      lineColor: '#000000',
      textColor: '#000000',
    })

    expect(roundRect).not.toHaveBeenCalled()
    expect(ctx.fillRect).not.toHaveBeenCalled()
    expect(ctx.strokeRect).not.toHaveBeenCalled()
    expect(ctx.fillText).toHaveBeenCalledTimes(2)
    expect(ctx.fillText).toHaveBeenNthCalledWith(
      1,
      '张',
      card.x + card.width / 2,
      card.y + defaultSettings.compactNameSize + 10,
    )
  })

  it('keeps the rounded frame in card mode', () => {
    const ctx = createContext()

    drawCardCanvasPlaceholder(ctx, card, { ...defaultSettings, showCard: true }, '张三', {
      lineColor: '#000000',
      textColor: '#000000',
    })

    expect(ctx.roundRect).toHaveBeenCalledTimes(1)
    expect(ctx.fill).toHaveBeenCalledTimes(1)
    expect(ctx.stroke).toHaveBeenCalledTimes(1)
    expect(ctx.fillText).toHaveBeenCalledWith(
      '张三',
      card.x + card.width / 2,
      card.y + card.height / 2,
      card.width - 16,
    )
  })
})
