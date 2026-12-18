import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import PoeticHeader from '../components/PoeticHeader.vue'

const { logoutDeferred, logout, routerPush } = vi.hoisted(() => {
  const state = {
    logoutDeferred: createDeferred<void>(),
  }

  return {
    logoutDeferred: state,
    logout: vi.fn(() => state.logoutDeferred.promise),
    routerPush: vi.fn(),
  }
})

vi.mock('vue-router', () => ({
  useRouter: () => ({
    push: routerPush,
  }),
  useRoute: () => ({
    name: 'dashboard',
    fullPath: '/',
  }),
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
  logoutDeferred.logoutDeferred = createDeferred<void>()
  logout.mockClear()
  routerPush.mockClear()
})

describe('AdminLayout logout flow', () => {
  it('waits for logout completion before navigating to login', async () => {
    const wrapper = mount(AdminLayout, {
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
    await wrapper.find('.menu-item.danger').trigger('click')

    expect(logout).toHaveBeenCalledTimes(1)
    expect(routerPush).not.toHaveBeenCalled()

    logoutDeferred.logoutDeferred.resolve()
    await flushPromises()

    expect(routerPush).toHaveBeenCalledWith({ name: 'login' })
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

    const asideText = wrapper.get('aside').text()
    expect(asideText).not.toContain('导航')
    expect(asideText).not.toContain('传承家族记忆')

    const header = wrapper.get('header')
    expect(header.get('h1').text()).toBe('我的族谱')
    expect(header.text()).toContain('15 部')
    expect(header.find('.test-header-action').exists()).toBe(true)
    expect(wrapper.find('.poetic-header').exists()).toBe(false)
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
