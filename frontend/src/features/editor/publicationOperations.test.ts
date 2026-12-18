import { describe, expect, it } from 'vitest'

import { samplePublication } from '../../data/sampleFamily'
import { createAdversarialChineseGenealogy } from '../../test-utils/adversarialChineseGenealogy'
import type { PublicationData } from '../../types/family'
import { validatePublicationData } from '../validation/draftSchema'
import { applyRelationshipAction, summarizeDeleteImpact } from './publicationOperations'

function clonePublication() {
  return JSON.parse(JSON.stringify(samplePublication))
}

describe('publication operations', () => {
  it('adds a spouse and selects the new person', () => {
    const publication = clonePublication()
    delete publication.people.p6
    publication.families.f2.adults = ['p3']

    const result = applyRelationshipAction(publication, { type: 'add-spouse', personId: 'p3' })

    expect(result).toEqual({
      ok: true,
      value: expect.objectContaining({
        historyLabel: '新增配偶 · 朱标',
        selectedPersonId: expect.stringMatching(/^p\d+$/),
      }),
    })

    if (!result.ok) {
      return
    }

    const family = result.value.publication.families.f2
    expect(family.adults).toHaveLength(2)
    expect(result.value.publication.people[result.value.selectedPersonId]).toEqual(
      expect.objectContaining({
        note: '配偶',
      }),
    )
  })

  it('adds son and daughter with explicit genders', () => {
    const sonResult = applyRelationshipAction(clonePublication(), { type: 'add-child', personId: 'p4', gender: 'male' })
    const daughterResult = applyRelationshipAction(clonePublication(), {
      type: 'add-child',
      personId: 'p4',
      gender: 'female',
    })

    expect(sonResult).toEqual({
      ok: true,
      value: expect.objectContaining({
        historyLabel: '新增儿子 · 朱棣',
        selectedPersonId: expect.stringMatching(/^p\d+$/),
      }),
    })

    expect(daughterResult).toEqual({
      ok: true,
      value: expect.objectContaining({
        historyLabel: '新增女儿 · 朱棣',
        selectedPersonId: expect.stringMatching(/^p\d+$/),
      }),
    })

    if (!sonResult.ok || !daughterResult.ok) {
      return
    }

    expect(sonResult.value.publication.people[sonResult.value.selectedPersonId]).toEqual(
      expect.objectContaining({ gender: 'male', note: expect.stringContaining('孙') }),
    )

    expect(daughterResult.value.publication.people[daughterResult.value.selectedPersonId]).toEqual(
      expect.objectContaining({ gender: 'female', note: expect.stringContaining('孙女') }),
    )
  })

  it('moves child order within the family', () => {
    const result = applyRelationshipAction(clonePublication(), {
      type: 'move-child',
      parentPersonId: 'p4',
      childId: 'p10',
      direction: 1,
    })

    expect(result).toEqual({
      ok: true,
      value: expect.objectContaining({
        historyLabel: '调整子女顺序 · 朱高炽',
      }),
    })

    if (!result.ok) {
      return
    }

    expect(result.value.publication.families.f3.children).toEqual(['p12', 'p10', 'p37'])
  })

  it('can switch a female branch between married-out and uxorilocal', () => {
    const publication = clonePublication()
    const result = applyRelationshipAction(publication, {
      type: 'set-branch-mode',
      personId: 'p18',
      branchMode: 'uxorilocal',
    })

    expect(result).toEqual({
      ok: true,
      value: expect.objectContaining({
        historyLabel: '设为招婿支 · 永安公主',
        selectedPersonId: 'p18',
        focusFamilyId: 'f6',
      }),
    })

    if (!result.ok) {
      return
    }

    expect(result.value.publication.families.f6.branchMode).toBe('uxorilocal')
  })

  it('cleans relationship references when deleting a person', () => {
    const publication = clonePublication()
    const summary = summarizeDeleteImpact(publication, 'p3')

    expect(summary).toMatchObject({
      spouseNames: ['常氏'],
      parentNames: ['朱元璋', '马秀英'],
      childNames: expect.arrayContaining(['朱雄英', '朱允炆', '江都公主', '朱允熥']),
      removedFamilyIds: expect.arrayContaining(['f29']),
    })
    expect(summary?.childNames).toHaveLength(4)

    const result = applyRelationshipAction(publication, { type: 'delete-person', personId: 'p3' })
    expect(result).toEqual({
      ok: true,
      value: expect.objectContaining({
        historyLabel: '删除人物 · 朱标',
      }),
    })

    if (!result.ok) {
      return
    }

    expect(result.value.publication.people.p3).toBeUndefined()
    expect(result.value.focusFamilyId).toBe('f1')
    expect(result.value.publication.families.f1.children).toEqual(['p5'])
    expect(result.value.publication.families.f2).toEqual({
      id: 'f2',
      adults: ['p6'],
      children: ['p35', 'p36'],
    })
    expect(result.value.publication.families.f29).toBeUndefined()
    expect(result.value.publication.people.p7).toBeDefined()
    expect(result.value.publication.people.p8).toBeDefined()
    expect(result.value.publication.families[result.value.focusFamilyId]).toBeDefined()
  })

  it('blocks adding duplicate spouse relations', () => {
    const result = applyRelationshipAction(clonePublication(), { type: 'add-spouse', personId: 'p3' })

    expect(result).toEqual({
      ok: false,
      issues: [
        {
          code: 'operation-conflict',
          path: 'personId',
          message: '朱标 已有配偶关系。',
        },
      ],
    })
  })

  it('adds a child to the requested remarriage family and rejects a family without the parent', () => {
    const publication = createAdversarialChineseGenealogy()
    const result = applyRelationshipAction(publication, {
      type: 'add-child',
      personId: 'p2',
      gender: 'female',
      familyId: 'f3',
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return

    const childId = result.value.selectedPersonId
    expect(result.value.publication.families.f3.children).toEqual(['p8', childId])
    expect(result.value.publication.families.f2.children).toEqual(['p6', 'p7', 'p10'])
    expect(result.value.publication.people[childId].gender).toBe('female')
    expect(result.value.focusFamilyId).toBe('f3')
    expect(
      applyRelationshipAction(publication, {
        type: 'add-child',
        personId: 'p2',
        gender: 'male',
        familyId: 'f10',
      }),
    ).toEqual(expect.objectContaining({ ok: false }))
    expect(publication.families.f3.children).toEqual(['p8'])
  })

  it('adds named children in one operation and rejects invalid batches without changing the input', () => {
    const publication = createAdversarialChineseGenealogy()
    const result = applyRelationshipAction(publication, {
      type: 'add-children-batch',
      personId: 'p2',
      familyId: 'f3',
      children: [
        { name: '周明德', gender: 'male' },
        { name: '周蕙兰', gender: 'female' },
      ],
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return

    const family = result.value.publication.families.f3
    const ids = family.children.slice(-2)
    expect(ids.map(id => result.value.publication.people[id].name)).toEqual(['周明德', '周蕙兰'])
    expect(ids.map(id => result.value.publication.people[id].gender)).toEqual(['male', 'female'])
    expect(result.value.selectedPersonId).toBe(ids[1])
    expect(result.value.focusFamilyId).toBe('f3')
    expect(result.value.historyLabel).toContain('2')
    expect(validatePublicationData(result.value.publication)).toEqual([])

    expect(
      applyRelationshipAction(publication, {
        type: 'add-children-batch',
        personId: 'p2',
        familyId: 'f3',
        children: [
          { name: '可用', gender: 'male' },
          { name: ' ', gender: 'female' },
        ],
      }).ok,
    ).toBe(false)
    expect(
      applyRelationshipAction(publication, {
        type: 'add-children-batch',
        personId: 'p2',
        children: [],
      }).ok,
    ).toBe(false)
    expect(publication.families.f3.children).toEqual(['p8'])
  })

  it('moves a primary child link while keeping secondary parents and descendants', () => {
    const publication = createAdversarialChineseGenealogy()
    publication.people.p7.primaryParentFamilyId = 'f2'
    const result = applyRelationshipAction(publication, {
      type: 'reparent-person',
      personId: 'p7',
      targetParentPersonId: 'p2',
      targetFamilyId: 'f3',
      relationType: 'foster',
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return

    const next = result.value.publication
    expect(next.families.f2.children).not.toContain('p7')
    expect(next.families.f3.children).toEqual(['p8', 'p7'])
    expect(next.families.f3.childRelations?.p7).toBe('foster')
    expect(next.families.f4.children).toContain('p7')
    expect(next.families.f4.childRelations?.p7).toBe('adoptive')
    expect(next.people.p7.primaryParentFamilyId).toBe('f3')
    expect(next.families.f8.children).toEqual(['p12'])
    expect(validatePublicationData(next)).toEqual([])
    expect(publication.families.f2.children).toContain('p7')
  })

  it('rejects reparenting under self, descendants through secondary links, or an unrelated family', () => {
    const publication = createAdversarialChineseGenealogy()
    for (const targetParentPersonId of ['p7', 'p12']) {
      const result = applyRelationshipAction(publication, {
        type: 'reparent-person',
        personId: 'p7',
        targetParentPersonId,
      })
      expect(result.ok).toBe(false)
    }
    expect(
      applyRelationshipAction(publication, {
        type: 'reparent-person',
        personId: 'p2',
        targetParentPersonId: 'p7',
        targetFamilyId: 'f8',
      }).ok,
    ).toBe(false) // p7 is a descendant of p2, including through a secondary parent family.
    expect(
      applyRelationshipAction(publication, {
        type: 'reparent-person',
        personId: 'p7',
        targetParentPersonId: 'p2',
        targetFamilyId: 'f10',
      }).ok,
    ).toBe(false)
  })

  it('rejects a cycle through another adult in the chosen parent family', () => {
    const publication: PublicationData = {
      title: '环路测试',
      subtitle: '',
      focusFamilyId: 'f1',
      people: {
        p1: { id: 'p1', name: '先人', gender: 'male' },
        p2: { id: 'p2', name: '目标父母', gender: 'male' },
        p3: { id: 'p3', name: '先人之子', gender: 'female' },
      },
      families: {
        f1: { id: 'f1', adults: ['p1'], children: ['p3'] },
        f2: { id: 'f2', adults: ['p2', 'p3'], children: [] },
      },
    }
    const result = applyRelationshipAction(publication, {
      type: 'reparent-person',
      personId: 'p1',
      targetParentPersonId: 'p2',
      targetFamilyId: 'f2',
    })
    expect(result.ok).toBe(false)
    expect(publication.families.f2.children).toEqual([])
  })

  it('links an existing spouse into a single-adult family and removes an empty duplicate family', () => {
    const publication: PublicationData = {
      title: '测试',
      subtitle: '',
      focusFamilyId: 'f2',
      people: {
        p1: { id: 'p1', name: '甲', gender: 'male' },
        p2: { id: 'p2', name: '乙', gender: 'female' },
      },
      families: {
        f1: { id: 'f1', adults: ['p1'], children: [] },
        f2: { id: 'f2', adults: ['p2'], children: [] },
      },
    }
    const result = applyRelationshipAction(publication, {
      type: 'link-existing-spouse',
      personId: 'p1',
      spousePersonId: 'p2',
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.publication.families.f1.adults).toEqual(['p1', 'p2'])
    expect(result.value.publication.families.f2).toBeUndefined()
    expect(result.value.focusFamilyId).toBe('f1')
    expect(Object.keys(result.value.publication.people)).toEqual(['p1', 'p2'])
    expect(
      applyRelationshipAction(result.value.publication, {
        type: 'link-existing-spouse',
        personId: 'p1',
        spousePersonId: 'p2',
      }).ok,
    ).toBe(false)
    expect(
      applyRelationshipAction(publication, {
        type: 'link-existing-spouse',
        personId: 'p1',
        spousePersonId: 'p1',
      }).ok,
    ).toBe(false)
  })

  it('creates a remarriage when requested or the focal person already has a spouse', () => {
    const publication = createAdversarialChineseGenealogy()
    const result = applyRelationshipAction(publication, {
      type: 'link-existing-spouse',
      personId: 'p2',
      spousePersonId: 'p18',
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const family = result.value.publication.families[result.value.focusFamilyId]
    expect(family.adults).toEqual(['p2', 'p18'])
    expect(family.adultRelations).toEqual({ p18: 'remarried' })
    expect(result.value.publication.families.f2.adults).toEqual(['p2', 'p3'])
    expect(result.value.publication.families.f10.adults).toEqual(['p17', 'p18'])
  })

  it('merges details and all family roles while repointing relations and primary-parent references', () => {
    const publication: PublicationData = {
      title: '合并测试',
      subtitle: '',
      focusFamilyId: 'f4',
      people: {
        p1: {
          id: 'p1',
          dbId: 11,
          rowVersion: 2,
          name: '目标',
          gender: 'unknown',
          birth: ' ',
          note: '已有记录',
          primaryParentFamilyId: 'f2',
        },
        p2: { id: 'p2', dbId: 22, rowVersion: 4, name: '来源', gender: 'female', birth: '1900', note: '补充记录' },
        p3: { id: 'p3', name: '伴侣', gender: 'male' },
        p4: { id: 'p4', name: '长辈', gender: 'female' },
        p5: { id: 'p5', name: '孩子', gender: 'male', primaryParentFamilyId: 'f5' },
        p6: { id: 'p6', name: '另一个孩子', gender: 'female', primaryParentFamilyId: 'f3' },
      },
      families: {
        f1: { id: 'f1', adults: ['p4'], children: ['p1', 'p2'], childRelations: { p2: 'adoptive' } },
        f2: { id: 'f2', adults: ['p4'], children: ['p1'], childRelations: { p1: 'co_heir' } },
        f3: { id: 'f3', adults: ['p2', 'p3'], children: ['p6'], adultRelations: { p2: 'remarried' } },
        f4: { id: 'f4', adults: ['p2'], children: [] },
        f5: { id: 'f5', adults: ['p1', 'p3'], children: ['p5'] },
      },
    }
    const result = applyRelationshipAction(publication, {
      type: 'merge-people',
      targetPersonId: 'p1',
      sourcePersonId: 'p2',
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const next = result.value.publication
    expect(next.people.p2).toBeUndefined()
    expect(next.people.p1).toEqual(
      expect.objectContaining({
        id: 'p1',
        dbId: 11,
        rowVersion: 2,
        name: '目标',
        gender: 'female',
        birth: '1900',
        note: '已有记录\n补充记录',
        primaryParentFamilyId: 'f2',
      }),
    )
    expect(next.families.f1.children).toEqual(['p1'])
    expect(next.families.f1.childRelations).toEqual({ p1: 'adoptive' })
    expect(next.families.f3.adults).toEqual(['p1', 'p3'])
    expect(next.families.f3.adultRelations).toEqual({ p1: 'remarried' })
    expect(next.families.f4).toBeUndefined()
    expect(next.families.f5).toBeUndefined()
    expect(next.families.f3.children).toEqual(['p6', 'p5'])
    expect(next.people.p5.primaryParentFamilyId).toBe('f3')
    expect(next.focusFamilyId).toBe('f3')
    expect(validatePublicationData(next)).toEqual([])
    expect(publication.people.p2).toBeDefined()
  })

  it('resolves adult-child collisions when merging and rejects missing or identical people', () => {
    const publication: PublicationData = {
      title: '冲突测试',
      subtitle: '',
      focusFamilyId: 'f1',
      people: {
        p1: { id: 'p1', name: '甲', gender: 'male', primaryParentFamilyId: 'f1' },
        p2: { id: 'p2', name: '乙', gender: 'male' },
        p3: { id: 'p3', name: '丙', gender: 'female' },
      },
      families: { f1: { id: 'f1', adults: ['p2', 'p3'], children: ['p1'], childRelations: { p1: 'adoptive' } } },
    }
    const result = applyRelationshipAction(publication, {
      type: 'merge-people',
      targetPersonId: 'p1',
      sourcePersonId: 'p2',
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.publication.families.f1).toEqual({ id: 'f1', adults: ['p1', 'p3'], children: [] })
    expect(result.value.publication.people.p1.primaryParentFamilyId).toBeUndefined()
    expect(
      applyRelationshipAction(publication, {
        type: 'merge-people',
        targetPersonId: 'p1',
        sourcePersonId: 'p1',
      }).ok,
    ).toBe(false)
    expect(
      applyRelationshipAction(publication, {
        type: 'merge-people',
        targetPersonId: 'p1',
        sourcePersonId: 'p999',
      }).ok,
    ).toBe(false)
  })
})
