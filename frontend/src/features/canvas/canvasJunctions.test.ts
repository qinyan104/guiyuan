import { describe, expect, it } from 'vitest'

import type { LineSegment } from '../../types/family'
import { computeLineJunctions } from './canvasJunctions'

function line(x1: number, y1: number, x2: number, y2: number): LineSegment {
  return { x1, y1, x2, y2 }
}

function sortJunctions(junctions: Array<{ x: number; y: number }>) {
  return [...junctions].sort((left, right) => left.x - right.x || left.y - right.y)
}

describe('computeLineJunctions', () => {
  it('returns nothing for a single line', () => {
    expect(computeLineJunctions([line(0, 0, 100, 0)])).toEqual([])
  })

  it('marks shared endpoints of chained segments', () => {
    const junctions = computeLineJunctions([line(0, 0, 100, 0), line(100, 0, 100, 80)])

    expect(sortJunctions(junctions)).toEqual([{ x: 100, y: 0 }])
  })

  it('marks T-junctions where an endpoint lands on a perpendicular segment', () => {
    const junctions = computeLineJunctions([line(0, 50, 200, 50), line(100, 50, 100, 150)])

    expect(sortJunctions(junctions)).toEqual([{ x: 100, y: 50 }])
  })

  it('ignores endpoints that touch a segment only at its own endpoint', () => {
    // (200, 50) 与水平线端点重合但垂直线并未在内部相交，交点只应来自共享端点 (0,50)。
    const junctions = computeLineJunctions([line(0, 50, 200, 50), line(200, 50, 200, 150)])

    expect(sortJunctions(junctions)).toEqual([{ x: 200, y: 50 }])
  })

  it('deduplicates junction points found by both passes', () => {
    // (100,0) 既是共享端点，也是水平线与垂直线的 T 形交点，只能出现一次。
    const junctions = computeLineJunctions([line(0, 0, 100, 0), line(100, 0, 200, 0), line(100, 0, 100, 100)])

    expect(sortJunctions(junctions)).toEqual([{ x: 100, y: 0 }])
  })
})
