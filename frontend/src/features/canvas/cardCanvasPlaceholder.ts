import type { PositionedCard, PublicationSettings } from '../../types/family'

export interface CardCanvasPlaceholderColors {
  panelFill: string
  panelStroke: string
  backgroundFill: string
  cardNameColor: string
  compactNameColor: string
  compactLineColor: string
  fontFamily: string
}

const FALLBACK_FONT_FAMILY = '"Noto Serif SC", "Songti SC", serif'

/** Canvas 大谱在人物纹理就绪前绘制的占位图；需与人物卡片的纯文字 / 卡片模式保持一致。 */
export function drawCardCanvasPlaceholder(
  ctx: CanvasRenderingContext2D,
  card: PositionedCard,
  settings: PublicationSettings,
  personName: string | undefined,
  colors: CardCanvasPlaceholderColors,
): void {
  const fontFamily = colors.fontFamily || FALLBACK_FONT_FAMILY
  const centerX = card.x + card.width / 2

  if (!settings.showCard) {
    // 与 PersonCardSvg 的竖排纯文字一致：无卡片边框，保留吊线和血缘节点。
    const lineColor = colors.compactLineColor || '#B5A99A'
    const dropLineBottom = card.y + card.height - 10
    ctx.strokeStyle = lineColor
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(centerX, card.y)
    ctx.lineTo(centerX, dropLineBottom)
    ctx.stroke()

    ctx.beginPath()
    ctx.arc(centerX, card.y, 4.5, 0, Math.PI * 2)
    ctx.fillStyle = colors.backgroundFill || '#FFFFFF'
    ctx.fill()
    ctx.stroke()

    ctx.beginPath()
    ctx.arc(centerX, card.y, 2, 0, Math.PI * 2)
    ctx.fillStyle = lineColor
    ctx.fill()

    if (!personName) return
    const fontSize = settings.compactNameSize
    const chars = Array.from(personName)
    const step = chars.length === 2 ? fontSize * 1.9 : chars.length === 3 ? fontSize * 1.55 : fontSize * 1.28
    ctx.fillStyle = colors.compactNameColor || '#1D1D1F'
    ctx.font = `500 ${fontSize}px ${fontFamily}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    const startY = card.y + fontSize + 10
    chars.forEach((char, index) => {
      ctx.fillText(char, centerX, startY + index * step)
    })
    return
  }

  ctx.fillStyle = colors.panelFill || settings.cardBackgroundColor || '#F3F1EB'
  ctx.strokeStyle = colors.panelStroke || 'rgba(0, 0, 0, 0.08)'
  ctx.lineWidth = 1.2
  if (typeof ctx.roundRect === 'function') {
    ctx.beginPath()
    ctx.roundRect(card.x, card.y, card.width, card.height, settings.cardRadius)
    ctx.fill()
    ctx.stroke()
  } else {
    ctx.fillRect(card.x, card.y, card.width, card.height)
    ctx.strokeRect(card.x, card.y, card.width, card.height)
  }
  if (!personName) return
  const chars = Array.from(personName)
  const fontSize = (chars.length >= 7 ? 21 : chars.length >= 5 ? 24 : 28) * settings.fontScale
  ctx.fillStyle = colors.cardNameColor || '#1D1D1F'
  ctx.font = `600 ${fontSize}px ${fontFamily}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  const spacedContext = ctx as CanvasRenderingContext2D & { letterSpacing?: string }
  const previousLetterSpacing = spacedContext.letterSpacing
  if ('letterSpacing' in ctx) spacedContext.letterSpacing = '0.08em'
  ctx.fillText(personName, centerX, card.y + 96)
  if ('letterSpacing' in ctx) spacedContext.letterSpacing = previousLetterSpacing ?? '0px'
}
