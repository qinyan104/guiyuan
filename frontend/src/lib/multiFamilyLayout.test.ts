import { describe, expect, it } from 'vitest'
import { defaultSettings } from '../data/sampleFamily'
import { normalizePublicationData, validatePublicationData } from '../features/validation/draftSchema'
import type { PublicationData } from '../types/family'
import { layoutPublication } from './layout'

function buildMultiFamilySample(): PublicationData {
  return {
    title: '多家庭测试谱',
    subtitle: '过继与再婚',
    focusFamilyId: 'f1',
    people: {
      p1: { id: 'p1', name: '祖父', gender: 'male' },
      p2: { id: 'p2', name: '大伯', gender: 'male' },
      p3: { id: 'p3', name: '二叔', gender: 'male' },
      p4: { id: 'p4', name: '二婶', gender: 'female' },
      p5: { id: 'p5', name: '继室', gender: 'female' },
      p6: { id: 'p6', name: '嗣子', gender: 'male', primaryParentFamilyId: 'f2' },
      p7: { id: 'p7', name: '嗣孙', gender: 'male' },
    },
    families: {
      f1: { id: 'f1', adults: ['p1'], children: ['p2', 'p3'] },
      f2: {
        id: 'f2',
        adults: ['p2'],
        children: ['p6'],
        childRelations: { p6: 'adoptive' },
      },
      f3: {
        id: 'f3',
        adults: ['p3', 'p4'],
        children: ['p6'],
      },
      f4: {
        id: 'f4',
        adults: ['p3', 'p5'],
        children: [],
        adultRelations: { p5: 'remarried' },
      },
      f5: {
        id: 'f5',
        adults: ['p6'],
        children: ['p7'],
      },
    },
  }
}

describe('multi-family relationships', () => {
  it('validates and preserves remarriage and adoption without stripping cross-family members', () => {
    const sample = buildMultiFamilySample()
    expect(validatePublicationData(sample)).toEqual([])

    const normalized = normalizePublicationData(sample)
    expect(normalized.families.f2.children).toEqual(['p6'])
    expect(normalized.families.f3.children).toEqual(['p6'])
    expect(normalized.families.f4.adults).toEqual(['p3', 'p5'])
  })

  it('rejects invalid primaryParentFamilyId', () => {
    const sample = buildMultiFamilySample()
    sample.people.p6.primaryParentFamilyId = 'f999'

    const issues = validatePublicationData(sample)
    expect(issues.some(item => item.path === 'people.p6.primaryParentFamilyId')).toBe(true)
  })

  it('lays out adopted subtree only under primaryParentFamilyId and marks secondary family as 出嗣', () => {
    const sample = buildMultiFamilySample()
    const layout = layoutPublication(sample, defaultSettings)

    const p6Cards = layout.cards.filter(card => card.personId === 'p6')
    expect(p6Cards).toHaveLength(2)
    expect(p6Cards.map(card => card.relationBadge).sort()).toEqual(['出嗣', '嗣'])

    // 嗣孙 p7 只在主父母家庭(f2->f5)下出现一次，不会在生父家庭(f3)下重复展开
    const p7Cards = layout.cards.filter(card => card.personId === 'p7')
    expect(p7Cards).toHaveLength(1)
  })
})
