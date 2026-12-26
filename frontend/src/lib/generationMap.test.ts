import { describe, expect, it } from 'vitest'
import { computeGenerationMap } from './generationMap'
import type { PublicationData } from '../types/family'

function person(id: string, name: string) {
  return {
    id,
    name,
    gender: 'male' as const,
    birth: '',
    death: '',
    deceased: false,
    note: '',
  }
}

describe('computeGenerationMap', () => {
  it('assigns generations across root lineage without promoting married-in spouses to gen 1', () => {
    const pub: PublicationData = {
      title: '张氏家谱',
      subtitle: '',
      focusFamilyId: 'f1',
      people: {
        p1: person('p1', '张大明'),
        p2: person('p2', '李梅'),
        p3: person('p3', '张建国'),
        p4: person('p4', '王芳'),
        p5: person('p5', '张敏'),
      },
      families: {
        f1: { id: 'f1', adults: ['p1', 'p2'], children: ['p3'] },
        f2: { id: 'f2', adults: ['p3', 'p4'], children: ['p5'] },
      },
    }

    const gen = computeGenerationMap(pub)
    expect(gen.get('p1')).toBe(1)
    expect(gen.get('p2')).toBe(1)
    expect(gen.get('p3')).toBe(2)
    expect(gen.get('p4')).toBe(2)
    expect(gen.get('p5')).toBe(3)
  })

  it('handles cyclic graphs and multiple disconnected components without losing people', () => {
    const pub: PublicationData = {
      title: '张氏家谱',
      subtitle: '',
      focusFamilyId: 'f1',
      people: {
        a1: person('a1', '张强'),
        a2: person('a2', '张伟'),
        b1: person('b1', '陈刚'),
        b2: person('b2', '陈亮'),
      },
      families: {
        f1: { id: 'f1', adults: ['a1'], children: ['a2'] },
        f2: { id: 'f2', adults: ['a2'], children: ['a1'] },
        f3: { id: 'f3', adults: [], children: ['b1', 'b2'] },
      },
    }

    const gen = computeGenerationMap(pub)
    expect(gen.get('a1')).toBe(1)
    expect(gen.get('a2')).toBe(2)
    expect(gen.get('b1')).toBe(1)
    expect(gen.get('b2')).toBe(1)
  })

  it('normalizes reverse-inferred in-law ancestors across 2+ negative levels and ignores dangling person IDs', () => {
    const pub: PublicationData = {
      title: '张氏家谱',
      subtitle: '',
      focusFamilyId: 'f1',
      people: {
        p1: person('p1', '张大明'),
        p2: person('p2', '张建国'),
        p3: person('p3', '王芳'),
        p4: person('p4', '张敏'),
        w2: person('w2', '王父'),
        w1: person('w1', '王祖父'),
        w0: person('w0', '王曾祖'),
      },
      families: {
        f1: { id: 'f1', adults: ['p1', 'ghost-adult'], children: ['p2', 'ghost-child'] },
        f2: { id: 'f2', adults: ['p2', 'p3'], children: ['p4'] },
        // 王芳上溯三代（minGen = -1），确保 1 - minGen === 2（而非 1 + minGen === 0）
        f3: { id: 'f3', adults: ['w2'], children: ['p3'] },
        f4: { id: 'f4', adults: ['w1'], children: ['w2'] },
        f5: { id: 'f5', adults: ['w0'], children: ['w1'] },
      },
    }

    const gen = computeGenerationMap(pub)
    expect(gen.has('ghost-adult')).toBe(false)
    expect(gen.has('ghost-child')).toBe(false)
    expect(Math.min(...gen.values())).toBe(1)
    expect(gen.get('w0')).toBe(1)
    expect(gen.get('w1')).toBe(2)
    expect(gen.get('w2')).toBe(3)
    expect(gen.get('p3')).toBe(4)
    expect(gen.get('p2')).toBe(4)
    expect(gen.get('p4')).toBe(5)
  })

  it('returns empty map when publication has no families', () => {
    const gen = computeGenerationMap({ title: '', subtitle: '', focusFamilyId: '', people: {}, families: {} })
    expect(gen.size).toBe(0)
  })
})
