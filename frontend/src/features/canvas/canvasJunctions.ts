import type { LineSegment } from '../../types/family'

export interface LineJunction {
  x: number
  y: number
}

/** 素式（Su）画风需要的连接点：共享端点与 T 形交点。 */
export function computeLineJunctions(lines: LineSegment[]): LineJunction[] {
  const junctionPoints = new Set<string>()
  const endpoints = new Set<string>()

  // Pass 1: collect shared endpoints
  for (const line of lines) {
    const p1 = `${line.x1},${line.y1}`
    const p2 = `${line.x2},${line.y2}`
    if (endpoints.has(p1)) junctionPoints.add(p1)
    if (endpoints.has(p2)) junctionPoints.add(p2)
    endpoints.add(p1)
    endpoints.add(p2)
  }

  // Pass 2: T-junction detection using spatial index (O(L) instead of O(L²))
  // Group axis-aligned lines by their fixed coordinate
  const verticalByX = new Map<number, { y1: number; y2: number }[]>()
  const horizontalByY = new Map<number, { x1: number; x2: number }[]>()

  for (const line of lines) {
    if (line.x1 === line.x2) {
      const yMin = Math.min(line.y1, line.y2)
      const yMax = Math.max(line.y1, line.y2)
      const arr = verticalByX.get(line.x1)
      if (arr) arr.push({ y1: yMin, y2: yMax })
      else verticalByX.set(line.x1, [{ y1: yMin, y2: yMax }])
    } else if (line.y1 === line.y2) {
      const xMin = Math.min(line.x1, line.x2)
      const xMax = Math.max(line.x1, line.x2)
      const arr = horizontalByY.get(line.y1)
      if (arr) arr.push({ x1: xMin, x2: xMax })
      else horizontalByY.set(line.y1, [{ x1: xMin, x2: xMax }])
    }
  }

  // Check each endpoint against perpendicular lines at that coordinate
  for (const line of lines) {
    const points = [
      { x: line.x1, y: line.y1 },
      { x: line.x2, y: line.y2 },
    ]
    for (const p of points) {
      const key = `${p.x},${p.y}`
      if (junctionPoints.has(key)) continue

      if (line.x1 === line.x2) {
        // Current line is vertical — check if point lies on any horizontal line at this y
        const horizontals = horizontalByY.get(p.y)
        if (horizontals) {
          for (const h of horizontals) {
            if (p.x > h.x1 && p.x < h.x2) {
              junctionPoints.add(key)
              break
            }
          }
        }
      } else if (line.y1 === line.y2) {
        // Current line is horizontal — check if point lies on any vertical line at this x
        const verticals = verticalByX.get(p.x)
        if (verticals) {
          for (const v of verticals) {
            if (p.y > v.y1 && p.y < v.y2) {
              junctionPoints.add(key)
              break
            }
          }
        }
      }
    }
  }

  return Array.from(junctionPoints).map(s => {
    const [x, y] = s.split(',').map(Number)
    return { x, y }
  })
}
