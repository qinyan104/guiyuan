import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive, ref } from 'vue'
import type { Person, PublicationData, PublicationSettings } from '../types/family'
import { usePublicationPersistence } from './usePublicationPersistence'

vi.mock('../api/publication', () => ({
  patchPublication: vi.fn(),
  updatePublication: vi.fn(),
  updatePublicationPerson: vi.fn(),
}))

import { patchPublication, updatePublication, updatePublicationPerson } from '../api/publication'
import { getConflictDraft } from '../features/conflict/conflictDraft'

const settings = {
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
} satisfies PublicationSettings as PublicationSettings

function makePerson(overrides: Partial<Person> = {}): Person {
  return { id: 'p1', name: '张三', gender: 'male', rowVersion: 0, ...overrides }
}

function createHarness(input: { people: Person[]; families?: Record<string, unknown>; isReadOnly?: boolean }) {
  const publication = reactive({
    title: '测试族谱',
    subtitle: '',
    focusFamilyId: '',
    info: null,
    revision: 5,
    people: Object.fromEntries(input.people.map(person => [person.id, { ...person }])),
    families: input.families ?? {},
  }) as unknown as PublicationData

  const serverPublicationId = ref<number | null>(1)
  const serverRevision = ref<number | null>(5)
  const persistence = usePublicationPersistence({
    publication,
    settings,
    loading: ref(false),
    serverPublicationId,
    serverRevision,
    baselineReady: ref(true),
    isReadOnly: ref(input.isReadOnly ?? false),
    feedback: {
      errorMessage: ref(''),
      setError: vi.fn(),
      clearError: vi.fn(),
      successMessage: ref(''),
      setSuccess: vi.fn(),
    } as never,
  })
  // 模拟「加载完成」：基线、令牌、结构签名全部以服务端文档为准
  persistence.captureSyncBaseline()

  return { publication, persistence, serverPublicationId, serverRevision }
}

beforeEach(() => {
  localStorage.clear()
  vi.mocked(updatePublication).mockReset()
  vi.mocked(patchPublication).mockReset()
  vi.mocked(updatePublicationPerson).mockReset()
})

afterEach(() => {
  vi.useRealTimers()
})

function personConflictError(personVersion = 4, person: Person = makePerson({ name: '服务端姓名' })) {
  return {
    response: {
      status: 409,
      data: { message: '该人物已被他人修改', data: { personId: 'p1', personVersion, person } },
    },
    config: { url: '/publications/1/people/p1' },
  }
}

describe('usePublicationPersistence 人物行级版本令牌', () => {
  const stale = { response: { status: 409, data: { message: '整谱已过期' } }, config: { url: '/publications/1' } }

  it('跳号后仍能独立保存另一人，但新增孩子自动保存遇到整谱冲突时保留输入', async () => {
    vi.useFakeTimers()
    const { publication, persistence, serverRevision } = createHarness({
      people: [makePerson(), makePerson({ id: 'p2' })],
    })
    vi.mocked(updatePublicationPerson)
      .mockResolvedValueOnce({ newRevision: 7, personVersion: 1 })
      .mockResolvedValueOnce({ newRevision: 8, personVersion: 1 })
    publication.people.p1.note = '甲的小传'
    await persistence.saveToServer()
    publication.people.p2.note = '乙的小传'
    await persistence.saveToServer()
    expect(updatePublicationPerson).toHaveBeenLastCalledWith(
      1,
      'p2',
      expect.objectContaining({ expectedPersonVersion: 0 }),
    )
    expect(publication.people.p1.rowVersion).toBe(1)
    expect(serverRevision.value).toBe(5)
    expect(publication.revision).toBe(5)

    publication.people.child = makePerson({ id: 'child', name: '孩子' })
    publication.families.f1 = { id: 'f1', adults: ['p1'], children: ['child'] }
    vi.mocked(patchPublication).mockRejectedValueOnce(stale)
    persistence.markDirty()
    await vi.advanceTimersByTimeAsync(3000)
    const patch = vi.mocked(patchPublication).mock.calls[0][1]
    expect(patch.revision).toBe(5)
    expect(patch).not.toHaveProperty('title')
    expect(Object.keys(patch.people)).toEqual(['child'])
    expect(persistence.syncStatus.value).toBe('conflict')
    expect(getConflictDraft(1)).toMatchObject({
      serverRevision: 5,
      publication: { revision: 5, people: { child: { name: '孩子' } } },
    })
    persistence.markDirty()
    await vi.advanceTimersByTimeAsync(5000)
    expect(patchPublication).toHaveBeenCalledTimes(1)
  })

  it('跳号时在途的大批家庭修改仍用旧基线全量提交，冲突后保留草稿', async () => {
    const { publication, persistence } = createHarness({ people: [makePerson()] })
    vi.mocked(updatePublicationPerson).mockResolvedValueOnce({ newRevision: 7, personVersion: 1 })
    publication.people.p1.note = '小传'
    const saving = persistence.saveToServer()
    for (let i = 0; i <= 200; i++) {
      publication.families[i] = { id: String(i), adults: ['p1'], children: [] }
    }
    await saving
    expect(persistence.syncStatus.value).toBe('pending')
    vi.mocked(updatePublication).mockRejectedValueOnce(stale)
    await expect(persistence.saveToServer()).rejects.toThrow('整谱已过期')
    expect(vi.mocked(updatePublication).mock.calls[0][1].revision).toBe(5)
    expect(getConflictDraft(1)?.publication.families[200]).toBeDefined()
  })

  it('连续修订推进整谱基线，单人请求在途改动只补交改动的元数据', async () => {
    const { publication, persistence, serverRevision } = createHarness({ people: [makePerson()] })
    vi.mocked(updatePublicationPerson).mockResolvedValueOnce({ newRevision: 6, personVersion: 1 })
    publication.people.p1.note = '小传'
    const saving = persistence.saveToServer()
    publication.subtitle = '新副标题'
    await saving
    expect(serverRevision.value).toBe(6)
    vi.mocked(patchPublication).mockResolvedValueOnce({ newRevision: 7 })
    await persistence.saveToServer()
    const patch = vi.mocked(patchPublication).mock.calls[0][1]
    expect(patch).toMatchObject({ revision: 6, subtitle: '新副标题', people: {} })
    expect(patch).not.toHaveProperty('title')
    expect(patch).not.toHaveProperty('settings')
    expect(serverRevision.value).toBe(7)
  })

  it('采用服务端资料时只更新此人、清除旧资料与草稿，并推进后续保存令牌', async () => {
    const { publication, persistence, serverRevision } = createHarness({
      people: [
        makePerson({ primaryParentFamilyId: 'f-local', isMountPoint: false, note: '旧备注' }),
        makePerson({ id: 'p2' }),
      ],
    })
    const otherPerson = publication.people.p2
    const serverPerson = makePerson({
      name: '服务端姓名',
      primaryParentFamilyId: 'f-server',
      isMountPoint: true,
      mountPointTarget: { publicationId: 99 },
    })
    vi.mocked(updatePublicationPerson).mockRejectedValueOnce(personConflictError(4, serverPerson))
    publication.people.p1 = { ...publication.people.p1, name: '本地姓名' } as Person
    await expect(persistence.saveToServer()).rejects.toThrow('该人物已被他人修改')

    expect(persistence.personConflict.value?.localPersonSnapshot.name).toBe('本地姓名')
    publication.people.p1.name = '冲突后继续修改'
    expect(persistence.personConflict.value?.localPersonSnapshot.name).toBe('本地姓名')
    expect(getConflictDraft(1)).not.toBeNull()
    persistence.acceptServerPerson()

    expect(publication.people.p1).toMatchObject({
      name: '服务端姓名',
      rowVersion: 4,
      primaryParentFamilyId: 'f-local',
      isMountPoint: false,
    })
    expect(publication.people.p1?.note).toBeUndefined()
    expect(publication.people.p1?.mountPointTarget).toBeUndefined()
    expect(publication.people.p2).toBe(otherPerson)
    expect(serverRevision.value).toBe(5)
    expect(persistence.syncStatus.value).toBe('saved')
    expect(persistence.lastSyncedSignature.value).toBe(persistence.buildPersistedSignature())
    expect(persistence.personConflict.value).toBeNull()
    expect(persistence.conflictMessage.value).toBe('')
    expect(persistence.conflictDraftSaved.value).toBe(false)
    expect(getConflictDraft(1)).toBeNull()
    await persistence.saveToServer()
    expect(updatePublicationPerson).toHaveBeenCalledTimes(1)
    expect(updatePublication).not.toHaveBeenCalled()
    expect(patchPublication).not.toHaveBeenCalled()

    publication.people.p1 = { ...publication.people.p1, note: '下一次编辑' } as Person
    vi.mocked(updatePublicationPerson).mockResolvedValueOnce({ newRevision: 7, personVersion: 5 })
    await persistence.saveToServer()
    expect(vi.mocked(updatePublicationPerson).mock.calls[1]?.[2].expectedPersonVersion).toBe(4)
    expect(persistence.syncStatus.value).toBe('saved')
  })

  it('保留当前本地资料并使用最新 expectedPersonVersion 重试，无需整谱保存', async () => {
    const { publication, persistence } = createHarness({ people: [makePerson()] })
    vi.mocked(updatePublicationPerson)
      .mockRejectedValueOnce(personConflictError())
      .mockResolvedValueOnce({ newRevision: 7, personVersion: 5 })
    publication.people.p1 = { ...publication.people.p1, name: '本地姓名', note: '我的备注' } as Person
    await expect(persistence.saveToServer()).rejects.toThrow()
    publication.people.p1.note = '冲突后补充的备注'

    await persistence.overwriteWithLocalPerson()

    expect(vi.mocked(updatePublicationPerson).mock.calls[1]?.[2]).toMatchObject({
      name: '本地姓名',
      note: '冲突后补充的备注',
      expectedPersonVersion: 4,
    })
    expect(publication.people.p1?.rowVersion).toBe(5)
    expect(persistence.syncStatus.value).toBe('saved')
    expect(persistence.personConflict.value).toBeNull()
    expect(getConflictDraft(1)).toBeNull()
    expect(updatePublication).not.toHaveBeenCalled()
    expect(patchPublication).not.toHaveBeenCalled()
  })

  it.each(['other-person', 'metadata', 'structure'] as const)(
    '覆盖时先重试冲突人物，再保存其他待提交改动：%s',
    async change => {
      vi.useFakeTimers()
      const { publication, persistence } = createHarness({ people: [makePerson(), makePerson({ id: 'p2' })] })
      let rejectFirstSave!: (reason: unknown) => void
      vi.mocked(updatePublicationPerson)
        .mockImplementationOnce(
          () =>
            new Promise((_resolve, reject) => {
              rejectFirstSave = reject
            }),
        )
        .mockResolvedValueOnce({ newRevision: 7, personVersion: 5 })
      publication.people.p1 = { ...publication.people.p1, note: '我的备注' } as Person
      const saving = persistence.saveToServer()
      if (change === 'other-person') {
        publication.people.p2 = { ...publication.people.p2, name: '其他人物的新姓名' } as Person
      }
      if (change === 'metadata') publication.title = '新的谱名'
      if (change === 'structure') {
        publication.people.p1 = { ...publication.people.p1, primaryParentFamilyId: 'new-family' } as Person
      }
      rejectFirstSave(personConflictError())
      await expect(saving).rejects.toThrow()

      await persistence.overwriteWithLocalPerson()

      expect(vi.mocked(updatePublicationPerson).mock.calls[1]?.[2]).toMatchObject({
        note: '我的备注',
        expectedPersonVersion: 4,
      })
      expect(patchPublication).not.toHaveBeenCalled()
      expect(updatePublication).not.toHaveBeenCalled()
      expect(persistence.personConflict.value).toBeNull()
      expect(persistence.syncStatus.value).toBe('pending')
      expect(publication.people.p1?.rowVersion).toBe(5)

      if (change === 'other-person') {
        vi.mocked(updatePublicationPerson).mockResolvedValueOnce({ newRevision: 8, personVersion: 1 })
        await persistence.saveToServer()
        expect(vi.mocked(updatePublicationPerson).mock.calls[2]).toMatchObject([
          1,
          'p2',
          { name: '其他人物的新姓名', expectedPersonVersion: 0 },
        ])
        expect(patchPublication).not.toHaveBeenCalled()
      } else {
        vi.mocked(patchPublication).mockRejectedValueOnce(stale)
        await expect(persistence.saveToServer()).rejects.toThrow('整谱已过期')
        const patch = vi.mocked(patchPublication).mock.calls[0]?.[1]
        expect(patch?.revision).toBe(5)
        expect(getConflictDraft(1)?.serverRevision).toBe(5)
        if (change === 'metadata') {
          expect(patch?.title).toBe('新的谱名')
          expect(patch?.people).not.toHaveProperty('p1')
        } else {
          expect(patch?.people.p1?.primaryParentFamilyId).toBe('new-family')
        }
      }
      expect(persistence.syncStatus.value).toBe(change === 'other-person' ? 'saved' : 'conflict')
      persistence.dispose()
    },
  )

  it('覆盖时再次发生并发修改，重新保留冲突快照与更新后的版本', async () => {
    const { publication, persistence } = createHarness({ people: [makePerson()] })
    vi.mocked(updatePublicationPerson)
      .mockRejectedValueOnce(personConflictError())
      .mockRejectedValueOnce(personConflictError(5, makePerson({ note: '另一人的再次修改' })))
    publication.people.p1 = { ...publication.people.p1, note: '我的备注' } as Person
    await expect(persistence.saveToServer()).rejects.toThrow()
    await expect(persistence.overwriteWithLocalPerson()).rejects.toThrow()
    expect(persistence.syncStatus.value).toBe('conflict')
    expect(persistence.personConflict.value).toMatchObject({
      personVersion: 5,
      serverPerson: { note: '另一人的再次修改' },
    })
    expect(getConflictDraft(1)).not.toBeNull()
  })

  it('自动保存收到单人 409 后保持 conflict 状态并暂停重试', async () => {
    vi.useFakeTimers()
    const { publication, persistence } = createHarness({ people: [makePerson()] })
    vi.mocked(updatePublicationPerson).mockRejectedValueOnce(personConflictError())
    publication.people.p1 = { ...publication.people.p1, note: '本地编辑' } as Person
    persistence.markDirty()
    await vi.advanceTimersByTimeAsync(3000)
    expect(persistence.syncStatus.value).toBe('conflict')
    await vi.advanceTimersByTimeAsync(9000)
    expect(updatePublicationPerson).toHaveBeenCalledTimes(1)
    persistence.dispose()
  })

  it('采用服务端时保留请求在途的其他编辑，后续只提交仍未同步的实体', async () => {
    vi.useFakeTimers()
    const { publication, persistence } = createHarness({ people: [makePerson(), makePerson({ id: 'p2' })] })
    let rejectSave!: (reason: unknown) => void
    vi.mocked(updatePublicationPerson).mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectSave = reject
        }),
    )
    publication.people.p1 = { ...publication.people.p1, note: '我的备注' } as Person
    const saving = persistence.saveToServer()
    publication.people.p2 = { ...publication.people.p2, name: '其他人物的新姓名' } as Person
    publication.title = '新的谱名'
    rejectSave(personConflictError())
    await expect(saving).rejects.toThrow()
    persistence.acceptServerPerson()
    expect(persistence.syncStatus.value).toBe('pending')
    vi.mocked(patchPublication).mockResolvedValueOnce({ newRevision: 7, personVersions: { p2: 1 } })
    await persistence.saveToServer()
    expect(vi.mocked(patchPublication).mock.calls[0]?.[1]).toMatchObject({
      title: '新的谱名',
      people: { p2: { name: '其他人物的新姓名' } },
    })
    expect(vi.mocked(patchPublication).mock.calls[0]?.[1].people).not.toHaveProperty('p1')
    expect(persistence.syncStatus.value).toBe('saved')
    persistence.dispose()
  })

  it('采用服务端资料不会丢失请求在途对本人的家庭与挂载结构变更', async () => {
    vi.useFakeTimers()
    const { publication, persistence } = createHarness({ people: [makePerson()] })
    let rejectSave!: (reason: unknown) => void
    vi.mocked(updatePublicationPerson).mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectSave = reject
        }),
    )
    publication.people.p1 = { ...publication.people.p1, note: '我的备注' } as Person
    const saving = persistence.saveToServer()
    publication.people.p1 = {
      ...publication.people.p1,
      primaryParentFamilyId: 'new-family',
      isMountPoint: true,
      mountPointTarget: { publicationId: 99 },
    } as Person
    rejectSave(personConflictError())
    await expect(saving).rejects.toThrow()
    persistence.acceptServerPerson()
    expect(persistence.syncStatus.value).toBe('pending')
    expect(publication.people.p1).toMatchObject({
      primaryParentFamilyId: 'new-family',
      isMountPoint: true,
      mountPointTarget: { publicationId: 99 },
    })
    vi.mocked(patchPublication).mockResolvedValueOnce({ newRevision: 7, personVersions: { p1: 5 } })
    await persistence.saveToServer()
    expect(vi.mocked(patchPublication).mock.calls[0]?.[1].people.p1).toMatchObject({
      primaryParentFamilyId: 'new-family',
      isMountPoint: true,
    })
    persistence.dispose()
  })

  it('只读模式拒绝两种单人冲突解决动作', async () => {
    const { publication, persistence } = createHarness({ people: [makePerson()], isReadOnly: true })
    vi.mocked(updatePublicationPerson).mockRejectedValueOnce(personConflictError())
    publication.people.p1 = { ...publication.people.p1, note: '本地编辑' } as Person
    await expect(persistence.saveToServer()).rejects.toThrow()
    persistence.acceptServerPerson()
    await persistence.overwriteWithLocalPerson()
    expect(persistence.syncStatus.value).toBe('conflict')
    expect(publication.people.p1?.note).toBe('本地编辑')
    expect(updatePublicationPerson).toHaveBeenCalledTimes(1)
  })

  it('撤销把 rowVersion 倒回旧值后，下一次保存仍用服务端最新令牌（不自冲突）', async () => {
    const { publication, persistence } = createHarness({ people: [makePerson()] })
    const undoSnapshot = { ...publication.people.p1 }

    vi.mocked(updatePublicationPerson).mockResolvedValue({ newRevision: 6, personVersion: 1 })
    publication.people.p1 = { ...publication.people.p1, note: '第一次改' } as Person
    await persistence.saveToServer()

    expect(vi.mocked(updatePublicationPerson)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(updatePublicationPerson).mock.calls[0]?.[2]).toMatchObject({ expectedPersonVersion: 0 })
    expect(publication.people.p1?.rowVersion).toBe(1)

    // Ctrl+Z：历史快照把 note 与 rowVersion 一起倒回旧值
    publication.people.p1 = { ...undoSnapshot, note: '撤销后重新编辑' } as Person
    expect(publication.people.p1?.rowVersion).toBe(0)

    vi.mocked(updatePublicationPerson).mockResolvedValue({ newRevision: 7, personVersion: 2 })
    await persistence.saveToServer()

    expect(vi.mocked(updatePublicationPerson)).toHaveBeenCalledTimes(2)
    // 关键断言：令牌表没有被撤销栈污染，仍是服务端确认的 1
    expect(vi.mocked(updatePublicationPerson).mock.calls[1]?.[2]).toMatchObject({ expectedPersonVersion: 1 })
  })

  it('增量 Patch 回传的 personVersions 被采纳，紧接着的单人编辑不再自冲突', async () => {
    const { publication, persistence } = createHarness({
      people: [makePerson(), makePerson({ id: 'p2', name: '李四', gender: 'female' })],
      families: { f1: { id: 'f1', adults: ['p1'], children: [] } },
    })

    vi.mocked(patchPublication).mockResolvedValue({ newRevision: 6, personVersions: { p1: 1 } })
    publication.people.p1 = { ...publication.people.p1, name: '张三（补丁改）' } as Person
    publication.families.f1 = { id: 'f1', adults: ['p1'], children: ['p2'] } as never
    await persistence.saveToServer()

    expect(vi.mocked(patchPublication)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(updatePublicationPerson)).not.toHaveBeenCalled()
    expect(publication.revision).toBe(6)

    vi.mocked(updatePublicationPerson).mockResolvedValue({ newRevision: 7, personVersion: 2 })
    publication.people.p1 = { ...publication.people.p1, note: '补充备注' } as Person
    await persistence.saveToServer()

    expect(vi.mocked(updatePublicationPerson)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(updatePublicationPerson).mock.calls[0]?.[1]).toBe('p1')
    expect(vi.mocked(updatePublicationPerson).mock.calls[0]?.[2]).toMatchObject({ expectedPersonVersion: 1 })
  })

  it('服务端未回传版本的人物会被清掉令牌，下一次保守回落增量通道', async () => {
    const { publication, persistence } = createHarness({
      people: [makePerson(), makePerson({ id: 'p2', name: '李四', gender: 'female' })],
      families: { f1: { id: 'f1', adults: ['p1'], children: [] } },
    })

    // 旧后端：只回 newRevision，不回 personVersions
    vi.mocked(patchPublication).mockResolvedValue({ newRevision: 6 })
    publication.people.p1 = { ...publication.people.p1, name: '张三（补丁改）' } as Person
    publication.families.f1 = { id: 'f1', adults: ['p1'], children: ['p2'] } as never
    await persistence.saveToServer()

    vi.mocked(patchPublication).mockResolvedValue({ newRevision: 7 })
    publication.people.p1 = { ...publication.people.p1, note: '补充备注' } as Person
    await persistence.saveToServer()

    // 令牌未知 → 绝不发 expectedPersonVersion，回落增量 Patch
    expect(vi.mocked(updatePublicationPerson)).not.toHaveBeenCalled()
    expect(vi.mocked(patchPublication)).toHaveBeenCalledTimes(2)
  })
})
