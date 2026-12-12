import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive, ref } from 'vue'
import type { Person, PublicationData, PublicationSettings } from '../types/family'
import { usePublicationPersistence } from './usePublicationPersistence'

vi.mock('../api/publication', () => ({
  patchPublication: vi.fn(),
  updatePublication: vi.fn(),
  updatePublicationPerson: vi.fn(),
}))

import { patchPublication, updatePublicationPerson } from '../api/publication'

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

function createHarness(input: { people: Person[]; families?: Record<string, unknown> }) {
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
  vi.mocked(patchPublication).mockReset()
  vi.mocked(updatePublicationPerson).mockReset()
})

describe('usePublicationPersistence 人物行级版本令牌', () => {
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
