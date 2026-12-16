import { describe, expect, it } from 'vitest'
import type { PositionedCard, PublicationData, PublicationSettings } from '../types/family'
import { buildImperialSuccessionLinks, formatImperialSuccessionThread } from './imperialSuccession'

function emperor(personId: string, name: string): PublicationData['people'][string] {
  return { id: personId, name, gender: 'male', highlightRole: 'emperor' }
}

function expectSegmentClearOfCard(
  start: { x: number; y: number },
  end: { x: number; y: number },
  card: PositionedCard,
) {
  const minX = Math.min(start.x, end.x)
  const maxX = Math.max(start.x, end.x)
  const minY = Math.min(start.y, end.y)
  const maxY = Math.max(start.y, end.y)
  const overlapsHorizontally = maxX > card.x && minX < card.x + card.width
  const overlapsVertically = maxY > card.y && minY < card.y + card.height
  expect(overlapsHorizontally && overlapsVertically).toBe(false)
}

describe('imperial succession thread', () => {
  it('links consecutive emperors across generation rows and routes through free gutters', () => {
    const publication = {
      people: {
        p1: emperor('p1', '太祖'),
        p2: emperor('p2', '太宗'),
        p3: emperor('p3', '下一辈皇帝'),
        blocker: { id: 'blocker', name: '同辈宗室', gender: 'male' },
      },
    } as unknown as PublicationData
    const blockerCard = { personId: 'blocker', x: 300, y: 260, width: 200, height: 120 }
    const cards: PositionedCard[] = [
      { personId: 'p1', x: 0, y: 0, width: 100, height: 120 },
      { personId: 'p2', x: 300, y: 0, width: 100, height: 120 },
      blockerCard,
      { personId: 'p3', x: 500, y: 520, width: 100, height: 120 },
    ]
    const settings = { layoutMode: 'modern', showCard: true } as Pick<
      PublicationSettings,
      'layoutMode' | 'showCard'
    >

    const links = buildImperialSuccessionLinks(publication, cards, settings)

    expect(links.map(link => [link.fromPersonId, link.toPersonId])).toEqual([
      ['p1', 'p2'],
      ['p2', 'p3'],
    ])
    expect(links[0].points).toEqual([
      { x: 50, y: 66 },
      { x: 350, y: 66 },
    ])
    expect(links[1].points[0]).toEqual({ x: 350, y: 66 })
    expect(links[1].points.at(-1)).toEqual({ x: 550, y: 586 })
    expect(links[1].points.length).toBeGreaterThan(2)

    for (const link of links) {
      for (let index = 0; index < link.points.length - 1; index += 1) {
        expectSegmentClearOfCard(link.points[index], link.points[index + 1], blockerCard)
      }
    }

    const threadPoints = formatImperialSuccessionThread(links).split(' ')
    expect(threadPoints[0]).toBe('50,66')
    expect(threadPoints.at(-1)).toBe('550,586')
    expect(threadPoints.filter(point => point === '350,66')).toHaveLength(1)
  })

  it('lifts same-row succession over intervening cards instead of crossing their names', () => {
    const publication = {
      people: {
        p1: emperor('p1', '兄终'),
        p2: emperor('p2', '弟及'),
      },
    } as unknown as PublicationData
    const interveningCard = { personId: 'sibling', x: 150, y: 0, width: 120, height: 120 }
    const cards: PositionedCard[] = [
      { personId: 'p1', x: 0, y: 0, width: 100, height: 120 },
      interveningCard,
      { personId: 'p2', x: 400, y: 0, width: 100, height: 120 },
    ]
    const settings = { layoutMode: 'modern', showCard: true } as Pick<
      PublicationSettings,
      'layoutMode' | 'showCard'
    >

    const [link] = buildImperialSuccessionLinks(publication, cards, settings)

    expect(link.points[0]).toEqual({ x: 50, y: 66 })
    expect(link.points.at(-1)).toEqual({ x: 450, y: 66 })
    expect(link.points.length).toBeGreaterThan(2)
    for (let index = 0; index < link.points.length - 1; index += 1) {
      expectSegmentClearOfCard(link.points[index], link.points[index + 1], interveningCard)
    }
  })
})
