import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import PoeticHeader from '../components/PoeticHeader.vue'

const { logoutDeferred, logout, routerPush, listPublications, currentRoute } = vi.hoisted(() => {
  const state = {
    logoutDeferred: createDeferred<void>(),
  }

  return {
    logoutDeferred: state,
    logout: vi.fn(() => state.logoutDeferred.promise),
    routerPush: vi.fn(),
    listPublications: vi.fn(),
    currentRoute: {
      name: 'dashboard',
      fullPath: '/',
      params: {} as Record<string, string | number>,
      meta: {} as Record<string, unknown>,
    },
  }
})

vi.mock('vue-router', () => ({
  useRouter: () => ({
    push: routerPush,
  }),
  useRoute: () => currentRoute,
}))

vi.mock('../api/publication', () => ({
  listPublications,
}))

vi.mock('../composables/useTheme', () => ({
  useTheme: () => ({
    currentTheme: { value: 'light' },
    setTheme: vi.fn(),
  }),
}))

vi.mock('../api/auth', () => ({
  logout,
  getUsername: () => 'alice',
  getRole: () => 'ADMIN',
  isAdmin: () => true,
}))

import AdminLayout from './AdminLayout.vue'

beforeEach(() => {
  setActivePinia(createPinia())
  localStorage.clear()
  currentRoute.name = 'dashboard'
  currentRoute.fullPath = '/'
  currentRoute.params = {}
  currentRoute.meta = {}
  logoutDeferred.logoutDeferred = createDeferred<void>()
  logout.mockClear()
  routerPush.mockClear()
  listPublications.mockReset()
  listPublications.mockResolvedValue([
    {
      id: 101,
      revision: 3,
      title: '明代藩王世系图',
      subtitle: '',
      accessRole: 'OWNER',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-02T00:00:00Z',
    },
    {
      id: 202,
      revision: 1,
      title: '史氏族谱',
      subtitle: '卷一',
      accessRole: 'OWNER',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
  ])
})

describe('AdminLayout logout flow', () => {
  it('waits for logout completion before navigating to login', async () => {
    const wrapper = mount(AdminLayout, {
      attachTo: document.body,
      global: {
        stubs: {
          RouterView: true,
          GlobalSearch: true,
          ThemeSwitcher: true,
          Transition: false,
        },
      },
    })

    await wrapper.find('.user-profile-pill').trigger('click')
    await flushPromises()

    const logoutItem = document.body.querySelector<HTMLElement>('.menu-item.danger')
    expect(logoutItem).not.toBeNull()
    logoutItem?.click()
    await flushPromises()

    expect(logout).toHaveBeenCalledTimes(1)
    expect(routerPush).not.toHaveBeenCalled()

    logoutDeferred.logoutDeferred.resolve()
    await flushPromises()

    expect(routerPush).toHaveBeenCalledWith({ name: 'login' })
    wrapper.unmount()
  })

  it('renders a visible fallback while the child route component is unresolved', () => {
    const wrapper = mount(AdminLayout, {
      global: {
        stubs: {
          RouterView: {
            template: '<slot :Component="null" />',
          },
          GlobalSearch: true,
          ThemeSwitcher: true,
          Transition: false,
        },
      },
    })

    expect(wrapper.text()).toContain('Loading page for /...')
  })

  it('renders a slimmed sidebar without redundant labels or footer quote and merges page title & actions into the top bar', async () => {
    const ChildView = defineComponent({
      name: 'ChildView',
      setup() {
        return () =>
          h('div', [
            h(
              PoeticHeader,
              { title: '我的族谱', badge: '15 部' },
              {
                extra: () => h('button', { type: 'button', class: 'test-header-action' }, '新建族谱'),
              },
            ),
            h('p', 'page body'),
          ])
      },
    })

    const wrapper = mount(AdminLayout, {
      global: {
        stubs: {
          RouterView: {
            setup(_, { slots }) {
              return () => slots.default?.({ Component: ChildView })
            },
          },
          GlobalSearch: true,
          DarkModeToggle: true,
          AccountSettingsDialog: true,
          Transition: false,
        },
      },
    })

    await flushPromises()

    const navText = wrapper.get('[data-slot="global-nav"]').text()
    expect(navText).not.toContain('导航')
    expect(navText).not.toContain('传承家族记忆')

    const main = wrapper.get('main')
    expect(main.get('h1').text()).toBe('我的族谱')
    expect(main.text()).toContain('15 部')
    expect(wrapper.get('header').find('.test-header-action').exists()).toBe(true)
    expect(wrapper.find('.poetic-header').exists()).toBe(false)
  })

  it('renders only lobby global navigation items in AdminLayout', async () => {
    const wrapper = mount(AdminLayout, {
      global: {
        stubs: {
          RouterView: true,
          GlobalSearch: true,
          DarkModeToggle: true,
          AccountSettingsDialog: true,
          Transition: false,
        },
      },
    })

    await flushPromises()

    const globalNav = wrapper.get('[data-slot="global-nav"]')
    expect(globalNav.text()).toContain('工作台')
    expect(globalNav.text()).toContain('我的族谱')
    expect(wrapper.find('[data-slot="publication-switcher"]').exists()).toBe(false)
  })
})

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })

  return {
    promise,
    resolve,
    reject,
  }
}
