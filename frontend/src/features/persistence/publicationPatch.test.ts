import { describe, expect, it } from 'vitest'

import { defaultSettings } from '../../data/sampleFamily'
import type { FamilyUnit, Person, PublicationData } from '../../types/family'
import {
  buildPublicationPatch,
  computeEntitySignatures,
  type PublicationPatchBody,
  type PublicationPatchDraft,
  shouldSendFullPayload,
} from './publicationPatch'

function person(id: string, name: string, extra: Partial<Person> = {}): Person {
  return { id, name, gender: 'male', ...extra }
}

function family(id: string, adults: string[], children: string[] = [], extra: Partial<FamilyUnit> = {}): FamilyUnit {
  return { id, adults, children, ...extra }
}

function createPublication(): PublicationData {
  return {
    title: '测试族谱',
    subtitle: '',
    focusFamilyId: 'f1',
    revision: 3,
    people: {
      p1: person('p1', '始祖'),
      p2: person('p2', '二世'),
    },
    families: {
      f1: family('f1', ['p1', 'p2'], [], { childRelations: {}, adultRelations: {} }),
    },
  }
}

function draftFor(publication: PublicationData, baseline = computeEntitySignatures(publication, defaultSettings)) {
  return buildPublicationPatch(
    publication,
    defaultSettings,
    baseline,
    computeEntitySignatures(publication, defaultSettings),
  )
}

describe('computeEntitySignatures', () => {
  it('对同一内容给出同一签名，与键顺序无关', () => {
    const a: Person = { id: 'p1', name: '甲', gender: 'male' }
    const b = { gender: 'male', name: '甲', id: 'p1' } as Person
    const publicationA = { ...createPublication(), people: { p1: a } }
    const publicationB = { ...createPublication(), people: { p1: b } }

    expect(computeEntitySignatures(publicationA, defaultSettings).personSignatures.get('p1')).toBe(
      computeEntitySignatures(publicationB, defaultSettings).personSignatures.get('p1'),
    )
  })

  it('内容不同则签名不同（含嵌套对象）', () => {
    const base = computeEntitySignatures(createPublication(), defaultSettings)
    const changed = createPublication()
    changed.people.p1.mountPointTarget = {
      publicationId: 7,
      mountSummary: { publicationId: 7, personCount: 12 },
    }

    expect(computeEntitySignatures(changed, defaultSettings).personSignatures.get('p1')).not.toBe(
      base.personSignatures.get('p1'),
    )
  })
})

describe('buildPublicationPatch', () => {
  it('内容未变时补丁为空', () => {
    const publication = createPublication()
    const draft = draftFor(publication)

    expect(draft.patch.people).toEqual({})
    expect(draft.patch.families).toEqual({})
    expect(draft.patch.deletedPersonIds).toEqual([])
    expect(draft.patch.deletedFamilyIds).toEqual([])
    expect(draft.changedEntityCount).toBe(0)
    expect(draft.totalEntityCount).toBe(3)
    expect(shouldSendFullPayload(draft)).toBe(false)
  })

  it('只发送改动过的人物', () => {
    const publication = createPublication()
    const baseline = computeEntitySignatures(publication, defaultSettings)
    publication.people.p2 = { ...publication.people.p2, name: '二世改名' }

    const draft = draftFor(publication, baseline)

    expect(Object.keys(draft.patch.people)).toEqual(['p2'])
    expect(draft.patch.people.p2.name).toBe('二世改名')
    expect(draft.patch.families).toEqual({})
    expect(draft.changedPersonCount).toBe(1)
    expect(draft.changedEntityCount).toBe(1)
  })

  it('识别新增人物与新增家庭', () => {
    const publication = createPublication()
    const baseline = computeEntitySignatures(publication, defaultSettings)
    publication.people.p3 = person('p3', '三世')
    publication.families.f2 = family('f2', ['p3'])

    const draft = draftFor(publication, baseline)

    expect(Object.keys(draft.patch.people)).toEqual(['p3'])
    expect(Object.keys(draft.patch.families)).toEqual(['f2'])
    expect(draft.changedEntityCount).toBe(2)
  })

  it('识别删除的人物与家庭', () => {
    const publication = createPublication()
    const baseline = computeEntitySignatures(publication, defaultSettings)
    delete publication.people.p2
    delete publication.families.f1

    const draft = draftFor(publication, baseline)

    expect(draft.patch.deletedPersonIds).toEqual(['p2'])
    expect(draft.patch.deletedFamilyIds).toEqual(['f1'])
    expect(draft.patch.people).toEqual({})
    expect(draft.patch.families).toEqual({})
  })

  it('原地修改家庭的成员数组也会被发现', () => {
    const publication = createPublication()
    const baseline = computeEntitySignatures(publication, defaultSettings)
    publication.families.f1.children.push('p2')

    const draft = draftFor(publication, baseline)

    expect(Object.keys(draft.patch.families)).toEqual(['f1'])
    expect(draft.patch.families.f1.children).toEqual(['p2'])
  })

  it('只添加孩子时保留版本号，省略全部元数据', () => {
    const publication = createPublication()
    const baseline = computeEntitySignatures(publication, defaultSettings)
    publication.people.p3 = person('p3', '孩子')
    publication.families.f1.children.push('p3')
    const draft = draftFor(publication, baseline)
    expect(draft.patch.revision).toBe(3)
    for (const field of ['title', 'subtitle', 'focusFamilyId', 'info', 'settings']) {
      expect(draft.patch).not.toHaveProperty(field)
    }
  })

  it('仅清空副标题时发送空串，忽略缩放；原地改动信息或设置也可检测', () => {
    const publication = createPublication()
    publication.subtitle = '旧副标题'
    publication.info = { description: '旧简介' }
    const settings = { ...defaultSettings }
    const baseline = computeEntitySignatures(publication, settings)
    const patch = () =>
      buildPublicationPatch(publication, settings, baseline, computeEntitySignatures(publication, settings)).patch
    publication.subtitle = ''
    settings.zoom += 1
    expect(patch()).toEqual({
      revision: 3,
      subtitle: '',
      people: {},
      families: {},
      deletedPersonIds: [],
      deletedFamilyIds: [],
    })
    publication.info.description = '新简介'
    publication.focusFamilyId = ''
    settings.cardWidth += 1
    expect(patch()).toMatchObject({ info: { description: '新简介' }, focusFamilyId: '', settings })
    delete publication.info
    expect(JSON.parse(JSON.stringify(patch())).info).toEqual({})
  })
})

describe('shouldSendFullPayload', () => {
  function stubDraft(changedPersonCount: number, changedFamilyCount: number): PublicationPatchDraft {
    return {
      patch: {} as PublicationPatchBody,
      changedPersonCount,
      changedFamilyCount,
      deletedPersonCount: 0,
      deletedFamilyCount: 0,
      totalEntityCount: 10000,
      changedEntityCount: changedPersonCount + changedFamilyCount,
    }
  }

  it('小批量改动走补丁', () => {
    expect(shouldSendFullPayload(stubDraft(50, 20))).toBe(false)
  })

  it('家庭改动超过阈值时回退整份保存', () => {
    expect(shouldSendFullPayload(stubDraft(10, 201))).toBe(true)
  })

  it('人物改动超过阈值时回退整份保存', () => {
    expect(shouldSendFullPayload(stubDraft(5001, 0))).toBe(true)
  })
})
