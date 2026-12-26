import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import DashboardView from './DashboardView.vue'
import { listPublications } from '../api/publication'

const push = vi.fn()

vi.mock('vue-router', () => ({
  useRouter: () => ({
    push,
  }),
}))

vi.mock('../api/auth', () => ({
  isAdmin: vi.fn(() => false),
  isSuperAdmin: vi.fn(() => false),
}))

vi.mock('../api/admin', () => ({
  adminListUsers: vi.fn().mockResolvedValue({ items: [], page: 0, size: 5, total: 0, totalPages: 0 }),
  adminBackupDatabase: vi.fn(),
  adminCheckConsistency: vi.fn().mockResolvedValue({ totalIssues: 0, issues: [] }),
}))

vi.mock('../api/audit', () => ({
  listLogs: vi.fn().mockResolvedValue([]),
}))

vi.mock('../api/review', () => ({
  listReviews: vi.fn().mockResolvedValue([]),
}))

vi.mock('../api/branchStewardship', () => ({
  listBranchSyncRequests: vi.fn().mockResolvedValue([]),
}))

vi.mock('../api/claim', () => ({
  listClaims: vi.fn().mockResolvedValue([]),
  redeemClaimInvite: vi.fn(),
}))

vi.mock('../api/publication', () => ({
  listPublications: vi.fn(),
  createPublication: vi.fn(),
  getPublicationActivity: vi.fn().mockResolvedValue([]),
}))

describe('DashboardView', () => {
  beforeEach(() => {
    push.mockReset()
    vi.mocked(listPublications).mockReset()

    vi.mocked(listPublications).mockResolvedValue([
      {
        id: 7,
        revision: 1,
        title: '陈氏宗谱',
        subtitle: '测试卷',
        accessRole: 'OWNER',
        createdAt: '2026-05-10T12:00:00Z',
        updatedAt: '2026-05-10T12:00:00Z',
        lastUpdatedBy: 'alice',
        lastActivityAction: 'UPDATE_PUB',
      },
    ])
  })

  it('renders the latest publication title and access link', async () => {
    const wrapper = mount(DashboardView, {
      global: {
        stubs: {
          Teleport: {
            template: '<div><slot /></div>',
          },
        },
      },
    })

    await flushPromises()

    expect(wrapper.text()).toContain('陈氏宗谱')
    expect(wrapper.text()).toContain('继续编撰')
  })

  it('renders the recent publications panel with its publication count', async () => {
    const wrapper = mount(DashboardView, {
      global: {
        stubs: {
          Teleport: {
            template: '<div><slot /></div>',
          },
        },
      },
    })

    await flushPromises()

    expect(wrapper.text()).toContain('最近族谱')
    const countPill = wrapper.findAll('.tone-count-pill').find(el => el.text() === '1')
    expect(countPill).toBeDefined()
  })

  it('shows empty state when no publications', async () => {
    vi.mocked(listPublications).mockResolvedValue([])

    const wrapper = mount(DashboardView, {
      global: {
        stubs: {
          Teleport: {
            template: '<div><slot /></div>',
          },
        },
      },
    })

    await flushPromises()

    expect(wrapper.text()).toContain('创建第一个族谱')
  })

  it('renders unified standard dashboard labels consistently', async () => {
    const { useLexiconStore } = await import('../stores/lexicon')
    const store = useLexiconStore()
    store.setLexicon('archive')

    const wrapper = mount(DashboardView, {
      global: {
        stubs: {
          Teleport: {
            template: '<div><slot /></div>',
          },
        },
      },
    })

    await flushPromises()
    expect(wrapper.text()).toContain('继续编撰')
    expect(wrapper.text()).toContain('新建族谱')
  })

  it('renders recent activity feed, recent publications and inbox modules', async () => {
    const wrapper = mount(DashboardView, {
      global: {
        stubs: {
          Teleport: {
            template: '<div><slot /></div>',
          },
        },
      },
    })

    await flushPromises()

    expect(wrapper.text()).toContain('近期动态')
    expect(wrapper.text()).toContain('最近族谱')
    expect(wrapper.text()).toContain('待处理')
    expect(wrapper.text()).toContain('浏览官方范本（谱例馆）')
    expect(wrapper.text()).toContain('出版导出')
    expect(wrapper.text()).toContain('世系统计')
  })
})
