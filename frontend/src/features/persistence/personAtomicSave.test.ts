import { describe, expect, it } from 'vitest'
import type { Person, PublicationData, PublicationSettings } from '../../types/family'
import { advanceBaselineAfterPersonSave, buildMetadataSignature, planPersonAtomicSave } from './personAtomicSave'
import { computeEntitySignatures, type PatchBaseline } from './publicationPatch'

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
  return computeEntitySignatures(doc)
}

describe('planPersonAtomicSave', () => {
  it('仅改一个人物的资料时给出单人物原子保存计划', () => {
    const loaded = publication([person(), person({ id: 'p2', name: '李四', gender: 'female', rowVersion: 7 })])
    const baseline = baselineOf(loaded)
    const metadataBaseline = buildMetadataSignature(loaded, settings)

    const edited = publication([
      person({ name: '张三（改）', birth: '1900-01-01', note: '补一行生平' }),
      person({ id: 'p2', name: '李四', gender: 'female', rowVersion: 7 }),
    ])

    const plan = planPersonAtomicSave({
      publication: edited,
      settings,
      personBaseline: baseline,
      metadataBaseline,
    })

    expect(plan).not.toBeNull()
    expect(plan?.personId).toBe('p1')
    expect(plan?.rowVersion).toBe(0)
    expect(plan?.payload).toMatchObject({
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

    const plan = planPersonAtomicSave({
      publication: edited,
      settings,
      personBaseline: baselineOf(loaded),
      metadataBaseline: buildMetadataSignature(loaded, settings),
    })

    expect(plan?.payload.avatarUrl).toBe('/api/photos/9')
  })

  it('家庭结构变化时回落到增量 Patch', () => {
    const loaded = publication([person()], { f1: { id: 'f1', adults: ['p1'], children: [] } })
    const edited = publication([person()], { f1: { id: 'f1', adults: ['p1'], children: ['p2'] } })

    expect(
      planPersonAtomicSave({
        publication: edited,
        settings,
        personBaseline: baselineOf(loaded),
        metadataBaseline: buildMetadataSignature(loaded, settings),
      }),
    ).toBeNull()
  })

  it('同时改两个人时回落到增量 Patch', () => {
    const loaded = publication([person(), person({ id: 'p2', name: '李四', rowVersion: 1 })])
    const edited = publication([
      person({ name: '张三（改）' }),
      person({ id: 'p2', name: '李四（改）', rowVersion: 1 }),
    ])

    expect(
      planPersonAtomicSave({
        publication: edited,
        settings,
        personBaseline: baselineOf(loaded),
        metadataBaseline: buildMetadataSignature(loaded, settings),
      }),
    ).toBeNull()
  })

  it('新增人物时回落到增量 Patch', () => {
    const loaded = publication([person()])
    const edited = publication([person({ name: '张三（改）' }), person({ id: 'p9', name: '新人' })])

    expect(
      planPersonAtomicSave({
        publication: edited,
        settings,
        personBaseline: baselineOf(loaded),
        metadataBaseline: buildMetadataSignature(loaded, settings),
      }),
    ).toBeNull()
  })

  it('删除人物时回落到增量 Patch', () => {
    const loaded = publication([person(), person({ id: 'p2', name: '李四' })])
    const edited = publication([person({ name: '张三（改）' })])

    expect(
      planPersonAtomicSave({
        publication: edited,
        settings,
        personBaseline: baselineOf(loaded),
        metadataBaseline: buildMetadataSignature(loaded, settings),
      }),
    ).toBeNull()
  })

  it('标题、版式设置或 focusFamilyId 变化时回落到原有通道', () => {
    const loaded = publication([person()])
    const baseline = baselineOf(loaded)
    const metadataBaseline = buildMetadataSignature(loaded, settings)

    const renamedTitle = { ...publication([person({ name: '张三（改）' })]), title: '新标题' }
    const newSettings = { ...settings, cardWidth: 200 }
    const newFocus = { ...publication([person({ name: '张三（改）' })]), focusFamilyId: 'f9' }

    for (const [doc, docSettings] of [
      [renamedTitle, settings],
      [newFocus, settings],
      [publication([person({ name: '张三（改）' })]), newSettings],
    ] as const) {
      expect(
        planPersonAtomicSave({
          publication: doc,
          settings: docSettings,
          personBaseline: baseline,
          metadataBaseline,
        }),
      ).toBeNull()
    }
  })

  it('挂载点人物与缺少 rowVersion 的人物都不走原子通道', () => {
    const mountLoaded = publication([person()])
    const mountEdited = publication([person({ isMountPoint: true, name: '张三（改）' })])
    expect(
      planPersonAtomicSave({
        publication: mountEdited,
        settings,
        personBaseline: baselineOf(mountLoaded),
        metadataBaseline: buildMetadataSignature(mountLoaded, settings),
      }),
    ).toBeNull()

    const versionlessLoaded = publication([person({ rowVersion: undefined })])
    const versionlessEdited = publication([person({ rowVersion: undefined, name: '张三（改）' })])
    expect(
      planPersonAtomicSave({
        publication: versionlessEdited,
        settings,
        personBaseline: baselineOf(versionlessLoaded),
        metadataBaseline: buildMetadataSignature(versionlessLoaded, settings),
      }),
    ).toBeNull()
  })

  it('没有基线时不敢赌改动范围', () => {
    const edited = publication([person({ name: '张三（改）' })])

    expect(
      planPersonAtomicSave({ publication: edited, settings, personBaseline: null, metadataBaseline: null }),
    ).toBeNull()
  })
})

describe('advanceBaselineAfterPersonSave', () => {
  it('只推进被保存人物的签名，其余签名保持发送时的快照', () => {
    const loaded = publication([person(), person({ id: 'p2', name: '李四', rowVersion: 1 })])
    const signaturesAtSend = baselineOf(loaded)
    const p2Signature = signaturesAtSend.personSignatures.get('p2')

    const next = advanceBaselineAfterPersonSave(signaturesAtSend, 'p1', loaded.people.p1, 1)

    expect(next.personSignatures.get('p1')).not.toBe(signaturesAtSend.personSignatures.get('p1'))
    expect(next.personSignatures.get('p2')).toBe(p2Signature)
    expect(next.familySignatures).toEqual(signaturesAtSend.familySignatures)
    // 推进后的基线与「带上新 rowVersion 的当前文档」一致，因此不会触发无意义的重存
    expect(next.personSignatures.get('p1')).toBe(
      computeEntitySignatures(publication([person({ rowVersion: 1 })])).personSignatures.get('p1'),
    )
  })
})
