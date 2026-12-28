import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { defaultSettings } from '../data/sampleFamily'
import { createAdversarialChineseGenealogy } from '../test-utils/adversarialChineseGenealogy'
import type { LineSegment, PositionedCard, PublicationData, PublicationSettings } from '../types/family'
import { layoutPublication } from './layout'

function overlappingPairs(cards: PositionedCard[]): number {
  let overlaps = 0
  for (let i = 0; i < cards.length; i += 1) {
    for (let j = i + 1; j < cards.length; j += 1) {
      const a = cards[i]
      const b = cards[j]
      if (a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height) {
        overlaps += 1
      }
    }
  }
  return overlaps
}

function piercingLines(cards: PositionedCard[], lines: LineSegment[]): number {
  return lines.filter(
    line =>
      line.type !== 'spousal' &&
      cards.some(
        card =>
          Math.max(line.x1, line.x2) > card.x + 0.5 &&
          Math.min(line.x1, line.x2) < card.x + card.width - 0.5 &&
          Math.max(line.y1, line.y2) > card.y + 0.5 &&
          Math.min(line.y1, line.y2) < card.y + card.height - 0.5,
      ),
  ).length
}

describe('adversarial genealogy layout', () => {
  const publication = createAdversarialChineseGenealogy()

  for (const layoutMode of ['modern', 'ou', 'su'] as const) {
    it(`keeps connected remarriage families visible and cards separate in ${layoutMode}`, () => {
      const result = layoutPublication(publication, { ...defaultSettings, layoutMode })
      const rendered = new Set(result.cards.map(card => card.personId))
      const connectedIds = Object.keys(publication.people).filter(id => !['p17', 'p18', 'p19'].includes(id))
      expect(connectedIds.filter(id => !rendered.has(id))).toEqual([])
      expect(result.cards.find(card => card.personId === 'p4')?.relationBadge).toBe('继配')
      expect(rendered.has('p20')).toBe(true)
      expect(overlappingPairs(result.cards)).toBe(0)
    })
  }

  for (const generationGap of [defaultSettings.generationGap, 32]) {
    it(`routes modern parent connectors around cards at generationGap ${generationGap}`, () => {
      const result = layoutPublication(publication, { ...defaultSettings, generationGap })
      expect(piercingLines(result.cards, result.lines)).toBe(0)
    })
  }

  it('routes the three-adult parent connector from the bottom of the family', () => {
    const data = createAdversarialChineseGenealogy()
    data.focusFamilyId = 'f11'
    const result = layoutPublication(data, defaultSettings)
    expect(result.cards.map(card => card.personId)).toEqual(expect.arrayContaining(['p6', 'p6w1', 'p6w2', 'p21']))
    expect(piercingLines(result.cards, result.lines)).toBe(0)
  })

  it('keeps the Su family spine connected and preserves lineage roles', () => {
    const result = layoutPublication(publication, { ...defaultSettings, layoutMode: 'su' })
    const root = result.cards.find(card => card.personId === 'p1')
    expect(root).toBeDefined()
    if (!root) throw new Error('Missing root card')
    const spineX = root.x + root.width / 2
    const spine = result.lines
      .filter(line => line.x1 === spineX && line.x2 === spineX && line.y2 > line.y1)
      .sort((a, b) => a.y1 - b.y1)
    expect(spine.length).toBeGreaterThan(1)
    expect(spine[0].y1).toBe(root.y + root.height)
    let bottom = spine[0].y2
    for (const segment of spine.slice(1)) {
      expect(segment.y1).toBeLessThanOrEqual(bottom)
      bottom = Math.max(bottom, segment.y2)
    }
    expect(result.cards.find(card => card.personId === 'p11')?.lineageRole).toBe('married-out')
    expect(result.cards.find(card => card.personId === 'p11h')?.lineageRole).toBe('in-law')
    expect(result.cards.find(card => card.personId === 'p15')?.lineageRole).toBe('uxorilocal')
  })

  it('packs the real 500-person tree below 16000px with no card overlaps', () => {
    const sample = JSON.parse(
      readFileSync(resolve(process.cwd(), 'src/lib/__fixtures__/performance-test-500-persons.json'), 'utf8'),
    ) as { publication: PublicationData; settings: Partial<PublicationSettings> }
    const result = layoutPublication(sample.publication, { ...defaultSettings, ...sample.settings })
    expect(result.width).toBeLessThan(16000)
    expect(overlappingPairs(result.cards)).toBe(0)
  })
})
