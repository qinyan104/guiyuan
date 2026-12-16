import type { PositionedCard, PublicationData, PublicationSettings } from '../types/family'

export interface ImperialSuccessionPoint {
  x: number
  y: number
}

export interface ImperialSuccessionLink {
  fromPersonId: string
  toPersonId: string
  points: ImperialSuccessionPoint[]
}

// The line sits just above the name: below the header divider in full-card mode,
// and just above the top knot in compact drop-line mode.
const FULL_CARD_LINE_OFFSET = 66
const COMPACT_LINE_OFFSET = -7

const ROUTE_CARD_MARGIN = 8
const DEFAULT_GUTTER_OFFSET = 16
const SAME_ROW_CHANNEL_OFFSET = 16
const EPSILON = 0.01

interface CardRow {
  y: number
  top: number
  bottom: number
  cards: PositionedCard[]
}

interface FreeGap {
  min: number
  max: number
}

function pushPoint(points: ImperialSuccessionPoint[], x: number, y: number): void {
  const last = points[points.length - 1]
  if (last && Math.abs(last.x - x) < EPSILON && Math.abs(last.y - y) < EPSILON) return

  if (points.length >= 2) {
    const previous = points[points.length - 2]
    const sameX = Math.abs(previous.x - last.x) < EPSILON && Math.abs(last.x - x) < EPSILON
    const sameY = Math.abs(previous.y - last.y) < EPSILON && Math.abs(last.y - y) < EPSILON
    if (sameX || sameY) {
      points[points.length - 1] = { x, y }
      const before = points[points.length - 2]
      const updated = points[points.length - 1]
      if (before && Math.abs(before.x - updated.x) < EPSILON && Math.abs(before.y - updated.y) < EPSILON) {
        points.pop()
      }
      return
    }
  }

  points.push({ x, y })
}

function buildCardRows(cards: PositionedCard[]): CardRow[] {
  const sortedCards = [...cards].sort((left, right) => left.y - right.y || left.x - right.x)
  const rows: CardRow[] = []
  for (const card of sortedCards) {
    const lastRow = rows[rows.length - 1]
    if (lastRow && Math.abs(lastRow.y - card.y) <= 0.5) {
      lastRow.cards.push(card)
      lastRow.top = Math.min(lastRow.top, card.y)
      lastRow.bottom = Math.max(lastRow.bottom, card.y + card.height)
    } else {
      rows.push({
        y: card.y,
        top: card.y,
        bottom: card.y + card.height,
        cards: [card],
      })
    }
  }
  for (const row of rows) {
    row.cards.sort((left, right) => left.x - right.x)
  }
  return rows
}

function buildChannels(rows: CardRow[]): number[] {
  const channels: number[] = []
  for (let index = 0; index < rows.length - 1; index += 1) {
    channels.push((rows[index].bottom + rows[index + 1].top) / 2)
  }
  return channels
}

function buildFreeGaps(cards: PositionedCard[]): FreeGap[] {
  const sortedCards = [...cards].sort((left, right) => left.x - right.x)
  if (!sortedCards.length) return [{ min: -Infinity, max: Infinity }]

  const gaps: FreeGap[] = [{ min: -Infinity, max: sortedCards[0].x - ROUTE_CARD_MARGIN }]
  let previousRight = sortedCards[0].x + sortedCards[0].width

  for (let index = 1; index < sortedCards.length; index += 1) {
    const card = sortedCards[index]
    const rawMin = previousRight
    const rawMax = card.x
    if (rawMax > rawMin + EPSILON) {
      if (rawMax - rawMin >= ROUTE_CARD_MARGIN * 2) {
        gaps.push({ min: rawMin + ROUTE_CARD_MARGIN, max: rawMax - ROUTE_CARD_MARGIN })
      } else {
        const middle = (rawMin + rawMax) / 2
        gaps.push({ min: middle, max: middle })
      }
    }
    previousRight = Math.max(previousRight, card.x + card.width)
  }

  gaps.push({ min: previousRight + ROUTE_CARD_MARGIN, max: Infinity })
  return gaps
}

function nearestFreeX(cards: PositionedCard[], desiredX: number): number {
  let bestX = desiredX
  let bestDistance = Infinity
  for (const gap of buildFreeGaps(cards)) {
    const candidate = Math.min(Math.max(desiredX, gap.min), gap.max)
    const distance = Math.abs(candidate - desiredX)
    if (distance < bestDistance - EPSILON) {
      bestX = candidate
      bestDistance = distance
    }
  }
  return bestX
}

function adjacentGutter(card: PositionedCard, row: CardRow, side: 'left' | 'right'): number {
  const others = row.cards.filter(other => other !== card)
  if (side === 'left') {
    let neighbor: PositionedCard | undefined
    for (const other of others) {
      const otherRight = other.x + other.width
      if (otherRight <= card.x + EPSILON && (!neighbor || otherRight > neighbor.x + neighbor.width)) {
        neighbor = other
      }
    }
    if (neighbor) {
      const gapMin = neighbor.x + neighbor.width
      const gapMax = card.x
      return gapMax > gapMin + EPSILON ? (gapMin + gapMax) / 2 : gapMax
    }
    return card.x - DEFAULT_GUTTER_OFFSET
  }

  let neighbor: PositionedCard | undefined
  for (const other of others) {
    if (other.x >= card.x + card.width - EPSILON && (!neighbor || other.x < neighbor.x)) {
      neighbor = other
    }
  }
  if (neighbor) {
    const gapMin = card.x + card.width
    const gapMax = neighbor.x
    return gapMax > gapMin + EPSILON ? (gapMin + gapMax) / 2 : gapMin
  }
  return card.x + card.width + DEFAULT_GUTTER_OFFSET
}

function rowHasCardBetween(from: PositionedCard, to: PositionedCard, row: CardRow): boolean {
  const left = Math.min(from.x + from.width / 2, to.x + to.width / 2)
  const right = Math.max(from.x + from.width / 2, to.x + to.width / 2)
  return row.cards.some(
    card => card !== from && card !== to && card.x < right - EPSILON && card.x + card.width > left + EPSILON,
  )
}

function routeSuccession(
  from: PositionedCard,
  fromRowIndex: number,
  to: PositionedCard,
  toRowIndex: number,
  rows: CardRow[],
  channels: number[],
  lineOffset: number,
): ImperialSuccessionPoint[] {
  const startX = from.x + from.width / 2
  const startY = from.y + lineOffset
  const endX = to.x + to.width / 2
  const endY = to.y + lineOffset
  const points: ImperialSuccessionPoint[] = []
  pushPoint(points, startX, startY)

  if (fromRowIndex === toRowIndex) {
    const row = rows[fromRowIndex]
    if (!rowHasCardBetween(from, to, row)) {
      pushPoint(points, endX, endY)
      return points
    }

    // A sibling succession can have other siblings or consorts between the
    // two emperors in the same generation row. Lift the thread over the row
    // instead of striking through those names.
    const goingRight = endX >= startX
    const sourceGutterX = adjacentGutter(from, row, goingRight ? 'right' : 'left')
    const targetGutterX = adjacentGutter(to, row, goingRight ? 'left' : 'right')
    const channelY = row.top - SAME_ROW_CHANNEL_OFFSET
    pushPoint(points, sourceGutterX, startY)
    pushPoint(points, sourceGutterX, channelY)
    pushPoint(points, targetGutterX, channelY)
    pushPoint(points, targetGutterX, endY)
    pushPoint(points, endX, endY)
    return points
  }

  const goingDown = toRowIndex > fromRowIndex
  const sourceSide = endX < startX ? 'left' : 'right'
  const sourceGutterX = adjacentGutter(from, rows[fromRowIndex], sourceSide)
  pushPoint(points, sourceGutterX, startY)

  let channelY = goingDown ? channels[fromRowIndex] : channels[fromRowIndex - 1]
  pushPoint(points, sourceGutterX, channelY)
  let currentX = sourceGutterX

  if (goingDown) {
    for (let rowIndex = fromRowIndex + 1; rowIndex < toRowIndex; rowIndex += 1) {
      const gutterX = nearestFreeX(rows[rowIndex].cards, currentX)
      pushPoint(points, gutterX, channelY)
      channelY = channels[rowIndex]
      pushPoint(points, gutterX, channelY)
      currentX = gutterX
    }
  } else {
    for (let rowIndex = fromRowIndex - 1; rowIndex > toRowIndex; rowIndex -= 1) {
      const gutterX = nearestFreeX(rows[rowIndex].cards, currentX)
      pushPoint(points, gutterX, channelY)
      channelY = channels[rowIndex - 1]
      pushPoint(points, gutterX, channelY)
      currentX = gutterX
    }
  }

  const targetSide = currentX < endX ? 'left' : 'right'
  const targetGutterX = adjacentGutter(to, rows[toRowIndex], targetSide)
  pushPoint(points, targetGutterX, channelY)
  pushPoint(points, targetGutterX, endY)
  pushPoint(points, endX, endY)
  return points
}

/**
 * Threads consecutive emperors in the publication's chronological key order.
 *
 * Same-row successions are horizontal lines above the names. Cross-generation
 * successions route through free gutters between cards and horizontal channels
 * between rows, so the red thread never has to strike through card text.
 */
export function buildImperialSuccessionLinks(
  publication: PublicationData,
  cards: PositionedCard[],
  settings: Pick<PublicationSettings, 'layoutMode' | 'showCard'>,
): ImperialSuccessionLink[] {
  // Su layout stacks each generation vertically rather than sharing a row.
  if (settings.layoutMode === 'su') return []

  const emperorOrder = new Map<string, number>()
  for (const personId of Object.keys(publication.people)) {
    if (publication.people[personId]?.highlightRole === 'emperor') {
      emperorOrder.set(personId, emperorOrder.size)
    }
  }
  if (emperorOrder.size < 2) return []

  const cardByPersonId = new Map<string, PositionedCard>()
  for (const card of cards) {
    if (emperorOrder.has(card.personId)) cardByPersonId.set(card.personId, card)
  }
  const orderedEmperors: PositionedCard[] = []
  for (const personId of emperorOrder.keys()) {
    const card = cardByPersonId.get(personId)
    if (card) orderedEmperors.push(card)
  }
  if (orderedEmperors.length < 2) return []

  const rows = buildCardRows(cards)
  const channels = buildChannels(rows)
  const rowIndexByCard = new Map<PositionedCard, number>()
  rows.forEach((row, rowIndex) => {
    for (const card of row.cards) rowIndexByCard.set(card, rowIndex)
  })

  const lineOffset = settings.showCard ? FULL_CARD_LINE_OFFSET : COMPACT_LINE_OFFSET
  const links: ImperialSuccessionLink[] = []
  for (let index = 0; index < orderedEmperors.length - 1; index += 1) {
    const from = orderedEmperors[index]
    const to = orderedEmperors[index + 1]
    const fromRowIndex = rowIndexByCard.get(from)
    const toRowIndex = rowIndexByCard.get(to)
    if (fromRowIndex === undefined || toRowIndex === undefined) continue

    const points = routeSuccession(from, fromRowIndex, to, toRowIndex, rows, channels, lineOffset)
    if (points.length < 2) continue
    links.push({
      fromPersonId: from.personId,
      toPersonId: to.personId,
      points,
    })
  }
  return links
}

export function formatImperialSuccessionThread(links: ImperialSuccessionLink[]): string {
  const points: ImperialSuccessionPoint[] = []
  for (const link of links) {
    for (const point of link.points) {
      const last = points[points.length - 1]
      if (last && Math.abs(last.x - point.x) < EPSILON && Math.abs(last.y - point.y) < EPSILON) continue
      points.push(point)
    }
  }
  return points.map(point => `${point.x},${point.y}`).join(' ')
}
