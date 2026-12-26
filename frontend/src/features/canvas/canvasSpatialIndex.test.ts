import { describe, expect, it } from 'vitest'

import type { LineSegment, PositionedCard, PublicationLayout } from '../../types/family'
import {
  addSpatialItem,
  buildSpatialIndex,
  collectSpatialIndexes,
  queryCardsInBounds,
  queryLinesInBounds,
  SPATIAL_CELL_SIZE,
  spatialCellKey,
} from './canvasSpatialIndex'

function makeCard(personId: string, x: number, y: number, width = 100, height = 100): PositionedCard {
  return { personId, x, y, width, height }
}

function makeLine(x1: number, y1: number, x2: number, y2: number): LineSegment {
  return { x1, y1, x2, y2 }
}

function makeLayout(cards: PositionedCard[], lines: LineSegment[] = []): PublicationLayout {
  return {
    width: 10_000,
    height: 10_000,
    cards,
    lines,
    displayedPeople: cards.length,
    generationCount: 1,
    pageCount: 1,
    paperPixelWidth: 10_000,
    paperPixelHeight: 10_000,
    titleAreaHeight: 0,
  }
}

describe('canvasSpatialIndex', () => {
  it('builds cell keys from cell coordinates', () => {
    expect(spatialCellKey(0, 0)).toBe('0:0')
    expect(spatialCellKey(-1, 3)).toBe('-1:3')
  })

  it('adds an item to every cell its bounds span', () => {
    const buckets = new Map<string, number[]>()
    addSpatialItem(buckets, 7, 0, SPATIAL_CELL_SIZE * 2, 0, SPATIAL_CELL_SIZE - 1)

    expect([...buckets.keys()].sort()).toEqual(['0:0', '1:0', '2:0'])
    for (const bucket of buckets.values()) expect(bucket).toEqual([7])
  })

  it('returns sorted unique indexes for a query window', () => {
    const buckets = new Map<string, number[]>()
    addSpatialItem(buckets, 5, 10, 20, 10, 20)
    addSpatialItem(buckets, 2, 30, 40, 30, 40)
    addSpatialItem(buckets, 9, 50, 60, 50, 60)

    const indexes = collectSpatialIndexes(buckets, 0, 80, 0, 80)

    expect(indexes).toEqual([2, 5, 9])
    expect(new Set(indexes).size).toBe(indexes.length)
  })

  it('returns no indexes for an empty index', () => {
    const index = buildSpatialIndex(makeLayout([], []))

    expect(collectSpatialIndexes(index.cards, 0, 1000, 0, 1000)).toEqual([])
    expect(queryCardsInBounds(index, [], { left: 0, right: 1000, top: 0, bottom: 1000 })).toEqual([])
    expect(queryLinesInBounds(index, [], { left: 0, right: 1000, top: 0, bottom: 1000 })).toEqual([])
  })

  it('filters cards by their real bounds, not only by cell overlap', () => {
    const cards = [makeCard('inside', 100, 100), makeCard('touching-edge', 500, 100), makeCard('outside', 900, 100)]
    const index = buildSpatialIndex(makeLayout(cards))

    // The query window shares the first cell with `outside`, so the bucket hit must still be
    // filtered by the card rectangle.
    const visible = queryCardsInBounds(index, cards, { left: 0, right: 600, top: 0, bottom: 600 })

    expect(visible.map(card => card.personId)).toEqual(['inside', 'touching-edge'])
  })

  it('filters lines by their bounding box regardless of segment direction', () => {
    const lines = [makeLine(0, 0, 100, 0), makeLine(900, 900, 1000, 1000), makeLine(400, 400, 200, 200)]
    const index = buildSpatialIndex(makeLayout([], lines))

    const visible = queryLinesInBounds(index, lines, { left: 150, right: 450, top: 150, bottom: 450 })

    expect(visible).toEqual([makeLine(400, 400, 200, 200)])
  })

  it('indexes lines across every cell their span covers', () => {
    const lines = [makeLine(0, 0, SPATIAL_CELL_SIZE * 3, 0)]
    const index = buildSpatialIndex(makeLayout([], lines))

    expect([...index.lines.keys()].sort()).toEqual(['0:0', '1:0', '2:0', '3:0'])
  })

  it('keeps card and line buckets separate', () => {
    const cards = [makeCard('c1', 0, 0)]
    const lines = [makeLine(0, 0, 50, 50)]
    const index = buildSpatialIndex(makeLayout(cards, lines))

    expect(index.cards.get('0:0')).toEqual([0])
    expect(index.lines.get('0:0')).toEqual([0])
    expect(queryCardsInBounds(index, cards, { left: 0, right: 10, top: 0, bottom: 10 })).toEqual(cards)
    expect(queryLinesInBounds(index, lines, { left: 0, right: 10, top: 0, bottom: 10 })).toEqual(lines)
  })
})
