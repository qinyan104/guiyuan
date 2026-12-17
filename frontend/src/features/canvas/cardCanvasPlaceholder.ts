import type { PositionedCard, PublicationSettings } from '../../types/family'

interface PlaceholderColors {
  lineColor: string
  textColor: string
}

/** Canvas 大谱在人物纹理就绪前绘制的占位图；需与人物卡片的纯文字 / 卡片模式保持一致。 */
export function drawCardCanvasPlaceholder(
  ctx: CanvasRenderingContext2D,
  card: PositionedCard,
  settings: PublicationSettings,
  personName: string | undefined,
  colors: PlaceholderColors,
): void {
  if (!settings.showCard) {
    // 纯文字竖排本身没有卡片边框，占位图也要按竖排字形绘制，避免缩小后出现假圆角框。
    if (!personName) return
    const fontSize = settings.compactNameSize
    const chars = Array.from(personName)
    const step = chars.length === 2 ? fontSize * 1.9 : chars.length === 3 ? fontSize * 1.55 : fontSize * 1.28
    ctx.fillStyle = settings.compactNameColor || '#1D1D1F'
    ctx.font = `500 ${fontSize}px "Noto Serif SC", "Songti SC", serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    const x = card.x + card.width / 2
    const startY = card.y + fontSize + 10
    chars.forEach((char, index) => {
      ctx.fillText(char, x, startY + index * step)
    })
    return
  }

  ctx.fillStyle = settings.cardBackgroundColor || '#f3f1eb'
  ctx.strokeStyle = colors.lineColor
  ctx.lineWidth = 1.4
  if (typeof ctx.roundRect === 'function') {
    ctx.beginPath()
    ctx.roundRect(card.x, card.y, card.width, card.height, Math.min(12, settings.cardRadius))
    ctx.fill()
    ctx.stroke()
  } else {
    ctx.fillRect(card.x, card.y, card.width, card.height)
    ctx.strokeRect(card.x, card.y, card.width, card.height)
  }
  if (!personName) return
  const fontSize = Math.min(22, Math.max(9, card.width * 0.14))
  ctx.fillStyle = colors.textColor
  ctx.font = `600 ${fontSize}px "Noto Serif SC", "Songti SC", serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(personName, card.x + card.width / 2, card.y + card.height / 2, Math.max(12, card.width - 16))
}
