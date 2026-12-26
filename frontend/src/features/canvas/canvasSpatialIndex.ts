import type { LineSegment, PositionedCard, PublicationLayout } from '../../types/family'

export const SPATIAL_CELL_SIZE = 512

export type SpatialBuckets = Map<string, number[]>

export interface SpatialIndex {
  cards: SpatialBuckets
  lines: SpatialBuckets
}

export interface SpatialBounds {
  left: number
  right: number
  top: number
  bottom: number
}

export function spatialCellKey(x: number, y: number): string {
  return `${x}:${y}`
}

export function addSpatialItem(
  buckets: SpatialBuckets,
  index: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
) {
  const startX = Math.floor(minX / SPATIAL_CELL_SIZE)
  const endX = Math.floor(maxX / SPATIAL_CELL_SIZE)
  const startY = Math.floor(minY / SPATIAL_CELL_SIZE)
  const endY = Math.floor(maxY / SPATIAL_CELL_SIZE)

  for (let cellX = startX; cellX <= endX; cellX += 1) {
    for (let cellY = startY; cellY <= endY; cellY += 1) {
      const key = spatialCellKey(cellX, cellY)
      const bucket = buckets.get(key)
      if (bucket) bucket.push(index)
      else buckets.set(key, [index])
    }
  }
}

export function collectSpatialIndexes(
  buckets: SpatialBuckets,
  left: number,
  right: number,
  top: number,
  bottom: number,
): number[] {
  const indexes = new Set<number>()
  const startX = Math.floor(left / SPATIAL_CELL_SIZE)
  const endX = Math.floor(right / SPATIAL_CELL_SIZE)
  const startY = Math.floor(top / SPATIAL_CELL_SIZE)
  const endY = Math.floor(bottom / SPATIAL_CELL_SIZE)

  for (let cellX = startX; cellX <= endX; cellX += 1) {
    for (let cellY = startY; cellY <= endY; cellY += 1) {
      for (const index of buckets.get(spatialCellKey(cellX, cellY)) ?? []) {
        indexes.add(index)
      }
    }
  }

  return [...indexes].sort((leftIndex, rightIndex) => leftIndex - rightIndex)
}

export function buildSpatialIndex(layout: PublicationLayout): SpatialIndex {
  const cards: SpatialBuckets = new Map()
  const lines: SpatialBuckets = new Map()

  layout.cards.forEach((card, index) => {
    addSpatialItem(cards, index, card.x, card.x + card.width, card.y, card.y + card.height)
  })
  layout.lines.forEach((line, index) => {
    addSpatialItem(
      lines,
      index,
      Math.min(line.x1, line.x2),
      Math.max(line.x1, line.x2),
      Math.min(line.y1, line.y2),
      Math.max(line.y1, line.y2),
    )
  })

  return { cards, lines }
}

export function queryCardsInBounds(
  index: SpatialIndex,
  cards: PositionedCard[],
  bounds: SpatialBounds,
): PositionedCard[] {
  return collectSpatialIndexes(index.cards, bounds.left, bounds.right, bounds.top, bounds.bottom)
    .map(index => cards[index])
    .filter(
      card =>
        card.x + card.width >= bounds.left &&
        card.x <= bounds.right &&
        card.y + card.height >= bounds.top &&
        card.y <= bounds.bottom,
    )
}

export function queryLinesInBounds(index: SpatialIndex, lines: LineSegment[], bounds: SpatialBounds): LineSegment[] {
  return collectSpatialIndexes(index.lines, bounds.left, bounds.right, bounds.top, bounds.bottom)
    .map(index => lines[index])
    .filter(
      line =>
        Math.max(line.x1, line.x2) >= bounds.left &&
        Math.min(line.x1, line.x2) <= bounds.right &&
        Math.max(line.y1, line.y2) >= bounds.top &&
        Math.min(line.y1, line.y2) <= bounds.bottom,
    )
}
