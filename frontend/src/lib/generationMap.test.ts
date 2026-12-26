import { describe, expect, it } from 'vitest'
import type { PublicationData } from '../types/family'
import { computeGenerationMap } from './generationMap'

describe('computeGenerationMap', () => {
  it('assigns married-in spouses to their partner generation instead of generation 1', () => {
    const pub: PublicationData = {
      title: '测试族谱',
      subtitle: '',
      focusFamilyId: 'f1',
      people: {
        p1: { id: 'p1', name: '朱元璋', gender: 'male' },
        p2: { id: 'p2', name: '马秀英', gender: 'female' },
        p3: { id: 'p3', name: '朱棣', gender: 'male' },
        p4: { id: 'p4', name: '徐皇后', gender: 'female' },
        p5: { id: 'p5', name: '朱高炽', gender: 'male' },
        p6: { id: 'p6', name: '孤立成员', gender: 'male' },
      },
      families: {
        f1: { id: 'f1', adults: ['p1', 'p2'], children: ['p3'] },
        f2: { id: 'f2', adults: ['p3', 'p4'], children: ['p5'] },
      },
    }

    const genMap = computeGenerationMap(pub)
    expect(genMap.get('p1')).toBe(1)
    expect(genMap.get('p2')).toBe(1)
    expect(genMap.get('p3')).toBe(2)
    // 徐皇后没有父母节点，但作为第 2 世朱棣的配偶，应准确归为第 2 世而非第 1 世
    expect(genMap.get('p4')).toBe(2)
    expect(genMap.get('p5')).toBe(3)
    expect(genMap.get('p6')).toBeUndefined()
  })
})
