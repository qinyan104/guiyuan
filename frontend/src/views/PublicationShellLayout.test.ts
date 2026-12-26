import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { routerPush, listPublications, currentRoute } = vi.hoisted(() => ({
  routerPush: vi.fn(),
  listPublications: vi.fn(),
  currentRoute: {
    name: 'workbench',
    fullPath: '/publication/101',
    params: { id: '101' } as Record<string, string>,
    meta: { fullBleed: true } as Record<string, unknown>,
  },
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: routerPush }),
  useRoute: () => currentRoute,
}))

vi.mock('../api/auth', () => ({
  isAdmin: () => true,
}))

vi.mock('../api/publication', () => ({
  listPublications,
}))

import PublicationShellLayout from './PublicationShellLayout.vue'

beforeEach(() => {
  setActivePinia(createPinia())
  localStorage.clear()
  routerPush.mockClear()
  currentRoute.name = 'workbench'
  currentRoute.fullPath = '/publication/101'
  currentRoute.params = { id: '101' }
  currentRoute.meta = { fullBleed: true }
  listPublications.mockResolvedValue([
    {
      id: 101,
      revision: 1,
      title: '明代藩王世系图',
      subtitle: '',
      accessRole: 'OWNER',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-02T00:00:00Z',
    },
    {
      id: 202,
      revision: 2,
      title: '史氏族谱',
      subtitle: '',
      accessRole: 'OWNER',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
  ])
})

describe('PublicationShellLayout', () => {
  it('renders GitHub-style topbar with switcher and publication tabs, and navigates across views', async () => {
    const wrapper = mount(PublicationShellLayout, {
      global: {
        stubs: {
          RouterView: true,
          DarkModeToggle: true,
        },
      },
    })

    await flushPromises()

    expect(wrapper.get('[data-slot="publication-switcher"]').text()).toContain('明代藩王世系图')

    const tabs = wrapper.findAll('[data-slot="pub-tab"]')
    const labels = tabs.map(t => t.text())
    expect(labels).toEqual([
      '族谱画布',
      '家族相册',
      '大事年表',
      '世系统计',
      '协作动态',
      '出版导出',
      '审批中心',
      '人物认领',
    ])

    const statsTab = tabs.find(t => t.text() === '世系统计')
    await statsTab?.trigger('click')
    expect(routerPush).toHaveBeenCalledWith({
      name: 'publication-stats',
      params: { id: 101 },
    })

    const bookTab = tabs.find(t => t.text() === '出版导出')
    await bookTab?.trigger('click')
    expect(routerPush).toHaveBeenCalledWith({
      name: 'book-editor-publication',
      params: { publicationId: 101 },
    })

    await wrapper.get('[data-slot="lobby-link"]').trigger('click')
    expect(routerPush).toHaveBeenCalledWith({ name: 'publications' })
  })
})
