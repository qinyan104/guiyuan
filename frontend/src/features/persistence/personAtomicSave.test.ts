import { describe, expect, it } from 'vitest'
import type { Person, PublicationData, PublicationSettings } from '../../types/family'
import {
  advanceBaselineAfterPersonSave,
  buildMetadataSignature,
  computePersonStructuralSignature,
  computeStructuralSignatures,
  type PersonAtomicPlanInput,
  planPersonAtomicSave,
} from './personAtomicSave'
import { computeEntitySignatures, computePersonSignature, type PatchBaseline } from './publicationPatch'

const settings: PublicationSettings = {
  paper: 'A3',
  layoutMode: 'modern',
  cardWidth: 160,
  cardRadius: 24,
  cardShadowOpacity: 18,
  cardBackgroundColor: '#F3F1EB',
  generationGap: 170,
  siblingGap: 88,
  partnerGap: 96,
  fontScale: 1,
  compactNameSize: 22,
  compactNameColor: '#1D1D1F',
  compactLineColor: '#B5A99A',
  zoom: 1,
  showCard: true,
  showBirth: true,
  showDeath: true,
  showAge: true,
  showNote: true,
  showStatus: true,
  showLineage: true,
  showPhoto: true,
  paddingX: 120,
  paddingY: 88,
}

function person(overrides: Partial<Person> = {}): Person {
  return { id: 'p1', name: '张三', gender: 'male', rowVersion: 0, ...overrides }
}

function publication(people: Person[], families: Record<string, unknown> = {}): PublicationData {
  return {
    title: '测试族谱',
    subtitle: '',
    focusFamilyId: '',
    info: null,
    revision: 3,
    people: Object.fromEntries(people.map(p => [p.id, p])),
    families,
  } as unknown as PublicationData
}

/** 用「加载时」的文档建立基线，模拟真实加载流程。 */
function baselineOf(doc: PublicationData): PatchBaseline {
  return computeEntitySignatures(doc, settings)
}

/** 模拟服务端已确认的令牌表：加载时与文档里的 rowVersion 一致。 */
function tokensOf(doc: PublicationData): Map<string, number> {
  const tokens = new Map<string, number>()
  for (const [personId, value] of Object.entries(doc.people)) {
    if (typeof value.rowVersion === 'number') tokens.set(personId, value.rowVersion)
  }
  return tokens
}

/** 按真实调用方式组装输入：基线、令牌表、结构签名都来自「加载时」的文档。 */
function plan(
  loaded: PublicationData,
  edited: PublicationData,
  overrides: Partial<PersonAtomicPlanInput> = {},
  editSettings: PublicationSettings = settings,
) {
  return planPersonAtomicSave({
    publication: edited,
    settings: editSettings,
    personBaseline: baselineOf(loaded),
    metadataBaseline: buildMetadataSignature(loaded, settings),
    personVersions: tokensOf(loaded),
    structuralBaseline: computeStructuralSignatures(loaded),
    ...overrides,
  })
}

describe('planPersonAtomicSave', () => {
  it('仅改一个人物的资料时给出单人物原子保存计划', () => {
    const loaded = publication([person(), person({ id: 'p2', name: '李四', gender: 'female', rowVersion: 7 })])
    const edited = publication([
      person({ name: '张三（改）', birth: '1900-01-01', note: '补一行生平' }),
      person({ id: 'p2', name: '李四', gender: 'female', rowVersion: 7 }),
    ])

    const result = plan(loaded, edited)

    expect(result).not.toBeNull()
    expect(result?.personId).toBe('p1')
    expect(result?.rowVersion).toBe(0)
    expect(result?.payload).toMatchObject({
      name: '张三（改）',
      birth: '1900-01-01',
      note: '补一行生平',
      gender: 'male',
      expectedPersonVersion: 0,
    })
  })

  it('只换头像时才把新 avatarUrl 带进载荷', () => {
    const loaded = publication([person({ avatarUrl: '/api/photos/1' })])
    const edited = publication([person({ avatarUrl: '/api/photos/9' })])

    expect(plan(loaded, edited)?.payload.avatarUrl).toBe('/api/photos/9')
  })

  it('家庭结构变化时回落到增量 Patch', () => {
    const loaded = publication([person()], { f1: { id: 'f1', adults: ['p1'], children: [] } })
    const edited = publication([person()], { f1: { id: 'f1', adults: ['p1'], children: ['p2'] } })

    expect(plan(loaded, edited)).toBeNull()
  })

  it('同时改两个人时回落到增量 Patch', () => {
    const loaded = publication([person(), person({ id: 'p2', name: '李四', rowVersion: 1 })])
    const edited = publication([
      person({ name: '张三（改）' }),
      person({ id: 'p2', name: '李四（改）', rowVersion: 1 }),
    ])

    expect(plan(loaded, edited)).toBeNull()
  })

  it('新增人物时回落到增量 Patch', () => {
    const loaded = publication([person()])
    const edited = publication([person({ name: '张三（改）' }), person({ id: 'p9', name: '新人' })])

    expect(plan(loaded, edited)).toBeNull()
  })

  it('删除人物时回落到增量 Patch', () => {
    const loaded = publication([person(), person({ id: 'p2', name: '李四' })])
    const edited = publication([person({ name: '张三（改）' })])

    expect(plan(loaded, edited)).toBeNull()
  })

  it('标题、版式设置或 focusFamilyId 变化时回落到原有通道', () => {
    const loaded = publication([person()])
    const renamedTitle = { ...publication([person({ name: '张三（改）' })]), title: '新标题' }
    const newFocus = { ...publication([person({ name: '张三（改）' })]), focusFamilyId: 'f9' }
    const renamed = publication([person({ name: '张三（改）' })])

    expect(plan(loaded, renamedTitle)).toBeNull()
    expect(plan(loaded, newFocus)).toBeNull()
    expect(plan(loaded, renamed, {}, { ...settings, cardWidth: 200 })).toBeNull()
  })

  it('只改缩放比例时仍然命中单人原子通道（zoom 只是可视化状态）', () => {
    const loaded = publication([person()])
    const edited = publication([person({ name: '张三（改）' })])

    expect(plan(loaded, edited, {}, { ...settings, zoom: 2.5 })?.personId).toBe('p1')
  })

  it('改主家庭 primaryParentFamilyId 时必须回落到增量 Patch', () => {
    const loaded = publication([person()])
    const edited = publication([person({ primaryParentFamilyId: 'f9' })])

    expect(computePersonStructuralSignature(edited.people.p1)).not.toBe(
      computePersonStructuralSignature(loaded.people.p1),
    )
    expect(plan(loaded, edited)).toBeNull()
  })

  it('把 isMountPoint 从 true 改回 false 时必须回落到增量 Patch', () => {
    const loaded = publication([person({ isMountPoint: true, mountPointTarget: { publicationId: 9 } })])
    const edited = publication([person({ isMountPoint: false, name: '张三（改）' })])

    expect(plan(loaded, edited)).toBeNull()
  })

  it('挂载点人物与缺少服务端版本令牌的人物都不走原子通道', () => {
    const mountLoaded = publication([person()])
    const mountEdited = publication([person({ isMountPoint: true, name: '张三（改）' })])
    expect(plan(mountLoaded, mountEdited)).toBeNull()

    const versionlessLoaded = publication([person({ rowVersion: undefined })])
    const versionlessEdited = publication([person({ rowVersion: undefined, name: '张三（改）' })])
    expect(plan(versionlessLoaded, versionlessEdited)).toBeNull()
  })

  it('没有基线或没有令牌表时不敢赌改动范围', () => {
    const edited = publication([person({ name: '张三（改）' })])

    expect(
      planPersonAtomicSave({
        publication: edited,
        settings,
        personBaseline: null,
        metadataBaseline: null,
        personVersions: null,
        structuralBaseline: null,
      }),
    ).toBeNull()
    expect(
      planPersonAtomicSave({
        publication: edited,
        settings,
        personBaseline: baselineOf(edited),
        metadataBaseline: null,
        personVersions: new Map([['p1', 0]]),
        structuralBaseline: computeStructuralSignatures(edited),
      }),
    ).toBeNull()
  })

  it('撤销后文档里的旧 rowVersion 不会成为 CAS 期望值（以令牌表为准）', () => {
    const loaded = publication([person()])
    // 撤销恢复出来的文档把 rowVersion 倒回了旧值，但令牌表已被服务端推进到 1
    const restored = publication([person({ rowVersion: 0, name: '张三（改）' })])

    const result = plan(loaded, restored, { personVersions: new Map([['p1', 1]]) })

    expect(result?.payload.expectedPersonVersion).toBe(1)
    expect(result?.rowVersion).toBe(1)
  })
})

describe('computePersonSignature', () => {
  it('忽略 rowVersion，避免撤销带回旧版本号造成假 diff', () => {
    expect(computePersonSignature(person({ rowVersion: 0 }))).toBe(computePersonSignature(person({ rowVersion: 5 })))
  })
})

describe('advanceBaselineAfterPersonSave', () => {
  it('只推进被保存人物的签名，其余签名保持发送时的快照', () => {
    const loaded = publication([person({ name: '张三（改）' }), person({ id: 'p2', name: '李四', rowVersion: 1 })])
    const signaturesAtSend = baselineOf(loaded)
    const p2Signature = signaturesAtSend.personSignatures.get('p2')

    const next = advanceBaselineAfterPersonSave(signaturesAtSend, 'p1', loaded.people.p1, 1)

    expect(next.personSignatures.get('p2')).toBe(p2Signature)
    expect(next.familySignatures).toEqual(signaturesAtSend.familySignatures)
    // 推进后的基线等于「同一内容 + 新 rowVersion」的签名，因此不会触发无意义的重存
    expect(next.personSignatures.get('p1')).toBe(
      computeEntitySignatures(
        publication([person({ name: '张三（改）', rowVersion: 1 })]),
        settings,
      ).personSignatures.get('p1'),
    )
  })
})
