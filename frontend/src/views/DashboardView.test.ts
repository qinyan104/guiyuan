import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import DashboardView from './DashboardView.vue'
import { createPublication, listPublications } from '../api/publication'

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
    vi.mocked(createPublication).mockReset()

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

  it('prevents duplicate creation while a dashboard request is pending', async () => {
    let resolveCreate!: (id: number) => void
    vi.mocked(createPublication).mockImplementation(
      () =>
        new Promise(resolve => {
          resolveCreate = resolve
        }),
    )

    const wrapper = mount(DashboardView, {
      global: { stubs: { Teleport: { template: '<div><slot /></div>' } } },
    })
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(button => button.text().includes('新建族谱'))
      ?.trigger('click')
    const inputs = wrapper.findAll('input')
    await inputs[0].setValue('测试族谱')

    await inputs[0].trigger('keyup.enter')
    await inputs[1].trigger('keyup.enter')
    const submit = wrapper.findAll('button').find(button => button.text().includes('创建中'))
    expect(submit?.attributes('disabled')).toBeDefined()
    expect(submit?.attributes('aria-busy')).toBe('true')
    expect(createPublication).toHaveBeenCalledTimes(1)

    resolveCreate(42)
    await flushPromises()
  })

  it('keeps the dashboard create dialog open and allows retry after failure', async () => {
    vi.mocked(createPublication).mockRejectedValueOnce(new Error('网络错误')).mockResolvedValueOnce(43)

    const wrapper = mount(DashboardView, {
      global: { stubs: { Teleport: { template: '<div><slot /></div>' } } },
    })
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(button => button.text().includes('新建族谱'))
      ?.trigger('click')
    await wrapper.findAll('input')[0].setValue('重试族谱')
    await wrapper
      .findAll('button')
      .find(button => button.text() === '创建')
      ?.trigger('click')
    await flushPromises()

    const dialog = wrapper.findAll('[role="dialog"]').find(item => item.text().includes('创建新族谱'))!
    expect(dialog.find('[role="alert"]').text()).toContain('创建失败: 网络错误')
    expect(dialog.exists()).toBe(true)

    await wrapper
      .findAll('button')
      .find(button => button.text() === '创建')
      ?.trigger('click')
    await flushPromises()
    expect(createPublication).toHaveBeenCalledTimes(2)
    expect(push).toHaveBeenCalledWith({ name: 'workbench', params: { id: 43 } })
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

  it('splits the empty-state template and import entries into separate actions', async () => {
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

    const templateEntry = wrapper.findAll('button').find(button => button.text().includes('用范本创建'))
    expect(templateEntry).toBeDefined()
    await templateEntry!.trigger('click')
    expect(push).toHaveBeenCalledWith({ name: 'publications', query: { tab: 'templates' } })

    const importEntry = wrapper.findAll('button').find(button => button.text().includes('导入已有家谱'))
    expect(importEntry).toBeDefined()
    await importEntry!.trigger('click')
    expect(push).toHaveBeenCalledWith({ name: 'publications', query: { intent: 'import' } })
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
