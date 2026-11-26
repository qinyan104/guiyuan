import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises, enableAutoUnmount } from '@vue/test-utils'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import CommandKPalette from './CommandKPalette.vue'
import { THEME_PRESETS } from '../stores/ui'
import { setAccessToken, clearSession } from '../api/tokenStore'
import type { PublicationSummary } from '../api/publication'

enableAutoUnmount(afterEach)

const mockSetTheme = vi.fn()
vi.mock('../stores/ui', async importOriginal => ({
  ...(await importOriginal<typeof import('../stores/ui')>()),
  useUiStore: () => ({
    currentTheme: 'slate',
    setTheme: mockSetTheme,
  }),
}))

// 唯一被 mock 的数据源：真实的 listPublications API 契约（PublicationSummary[]）。
const mockListPublications = vi.fn<() => Promise<PublicationSummary[]>>()
vi.mock('../api/publication', () => ({
  listPublications: (...args: unknown[]) => mockListPublications(...(args as [])),
}))

const samplePublication: PublicationSummary = {
  id: 10,
  revision: 1,
  title: '陈氏宗谱',
  subtitle: '卷一',
  accessRole: 'owner',
  createdAt: '2026-05-01T00:00:00Z',
  updatedAt: '2026-05-10T12:00:00Z',
  info: { hallName: '崇本堂', ancestralOrigin: '颍川' },
}

// 与生产 router/index.ts 对齐的最小路由表：同名路由 + 相同 meta.public 语义。
function createTestRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', name: 'login', component: { template: '<div />' }, meta: { public: true } },
      { path: '/', name: 'landing', component: { template: '<div />' }, meta: { public: true } },
      {
        path: '/dashboard',
        component: { template: '<div />' },
        children: [
          { path: '', name: 'dashboard', component: { template: '<div />' } },
          { path: 'publications', name: 'publications', component: { template: '<div />' } },
          { path: 'settings', name: 'settings', component: { template: '<div />' } },
        ],
      },
      {
        path: '/book-editor/publication/:publicationId',
        name: 'book-editor-publication',
        component: { template: '<div />' },
      },
      {
        path: '/publication/:id',
        component: { template: '<div />' },
        children: [{ path: '', name: 'workbench', component: { template: '<div />' } }],
      },
    ],
  })
}

function findItem(text: string): HTMLElement | undefined {
  return [...document.querySelectorAll<HTMLElement>('.command-item')].find(el => el.textContent?.includes(text))
}

async function openPalette() {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))
  await flushPromises()
}

describe('CommandKPalette', () => {
  let router: Router

  beforeEach(async () => {
    mockSetTheme.mockReset()
    mockListPublications.mockReset()
    clearSession()
    router = createTestRouter()
    router.push('/dashboard')
    await router.isReady()
  })

  afterEach(() => {
    clearSession()
  })

  function mountComponent() {
    return mount(CommandKPalette, { attachTo: document.body, global: { plugins: [router] } })
  }

  it('fetches real publications via listPublications when opened and navigates with router.resolve', async () => {
    setAccessToken('test-token')
    mockListPublications.mockResolvedValue([samplePublication])
    mountComponent()

    await openPalette()

    expect(mockListPublications).toHaveBeenCalledTimes(1)
    const item = findItem('陈氏宗谱')
    expect(item).toBeDefined()
    expect(item?.textContent).toContain('崇本堂')

    item?.click()
    await flushPromises()

    const resolved = router.resolve({ name: 'workbench', params: { id: 10 } })
    expect(router.currentRoute.value.fullPath).toBe(resolved.fullPath)
    expect(router.currentRoute.value.name).toBe('workbench')
    expect(router.currentRoute.value.params.id).toBe('10')
  })

  it.each(THEME_PRESETS)('switches $id using the shared theme preset', async ({ id, name }) => {
    mockListPublications.mockResolvedValue([])
    mountComponent()
    await openPalette()

    const item = findItem(`切换为：${name}`)
    expect(item).toBeDefined()
    item?.click()
    await flushPromises()
    expect(mockSetTheme).toHaveBeenCalledWith(id)
  })

  it('opens palette when Ctrl+K is pressed', async () => {
    setAccessToken('test-token')
    mockListPublications.mockResolvedValue([samplePublication])
    mountComponent()

    await openPalette()

    const input = document.querySelector('.command-input') as HTMLInputElement
    expect(input).not.toBeNull()
    expect(input.placeholder).toContain('输入指令、搜索宗谱、切换主题')
    expect(document.body.textContent).toContain('新建宗谱存档')
    expect(document.body.textContent).toContain('陈氏宗谱')
  })

  it('filters commands when query is typed', async () => {
    setAccessToken('test-token')
    mockListPublications.mockResolvedValue([samplePublication])
    mountComponent()
    await openPalette()

    const input = document.querySelector('.command-input') as HTMLInputElement
    input.value = '出版数据'
    input.dispatchEvent(new Event('input'))
    await flushPromises()

    expect(document.body.textContent).toContain('族谱出版数据')
    expect(document.body.textContent).not.toContain('陈氏宗谱')
  })

  it('guides publication selection instead of defaulting to ID 1 when no publication is in context', async () => {
    setAccessToken('test-token')
    mockListPublications.mockResolvedValue([samplePublication])
    mountComponent()
    await openPalette()

    const item = findItem('族谱出版数据')
    expect(item).toBeDefined()
    expect(item?.textContent).toContain('先选择一部族谱')

    item?.click()
    await flushPromises()

    // 不得跳转，更不得臆造默认 ID=1
    expect(router.currentRoute.value.fullPath).toBe('/dashboard')
    // 引导：面板保持打开，等待用户从列表中选择族谱
    expect(document.querySelector('.command-modal-overlay')).not.toBeNull()
  })

  it('navigates to the real book-editor route for the current publication context', async () => {
    setAccessToken('test-token')
    mockListPublications.mockResolvedValue([samplePublication])
    router.push('/publication/10')
    await router.isReady()
    mountComponent()
    await openPalette()

    const item = findItem('族谱出版数据')
    expect(item?.textContent).toContain('提取族谱元数据')
    item?.click()
    await flushPromises()

    const resolved = router.resolve({ name: 'book-editor-publication', params: { publicationId: 10 } })
    expect(router.currentRoute.value.fullPath).toBe(resolved.fullPath)
    expect(resolved.fullPath).toBe('/book-editor/publication/10')
  })

  it('shows an empty state when the user has no publications', async () => {
    setAccessToken('test-token')
    mockListPublications.mockResolvedValue([])
    mountComponent()
    await openPalette()

    expect(document.body.textContent).toContain('暂无族谱，先创建一部吧')
    expect(findItem('新建宗谱存档')).toBeDefined()
  })

  it('shows an error state and retries loading publications', async () => {
    setAccessToken('test-token')
    mockListPublications.mockRejectedValueOnce(new Error('network'))
    mountComponent()
    await openPalette()

    expect(document.body.textContent).toContain('族谱加载失败')

    mockListPublications.mockResolvedValueOnce([samplePublication])
    const retry = [...document.querySelectorAll<HTMLElement>('button')].find(el => el.textContent?.includes('重试'))
    expect(retry).toBeDefined()
    retry?.click()
    await flushPromises()

    expect(mockListPublications).toHaveBeenCalledTimes(2)
    expect(findItem('陈氏宗谱')).toBeDefined()
  })

  it('hides protected commands and skips fetching on public pages', async () => {
    router.push('/login')
    await router.isReady()
    mountComponent()
    await openPalette()

    expect(mockListPublications).not.toHaveBeenCalled()
    expect(document.body.textContent).not.toContain('新建宗谱存档')
    expect(document.body.textContent).not.toContain('系统与账号设置')
    expect(findItem(`切换为：${THEME_PRESETS[0].name}`)).toBeDefined()
  })

  it('clears publications and protected commands after logout', async () => {
    setAccessToken('test-token')
    mockListPublications.mockResolvedValue([samplePublication])
    mountComponent()
    await openPalette()
    expect(findItem('陈氏宗谱')).toBeDefined()

    clearSession()
    await openPalette()

    expect(document.body.textContent).not.toContain('陈氏宗谱')
    expect(document.body.textContent).not.toContain('新建宗谱存档')
    expect(findItem(`切换为：${THEME_PRESETS[0].name}`)).toBeDefined()
  })

  it('executes command action on click', async () => {
    setAccessToken('test-token')
    mockListPublications.mockResolvedValue([])
    mountComponent()
    await openPalette()

    const item = findItem('新建宗谱存档')
    expect(item).toBeDefined()
    item?.click()
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe(router.resolve({ name: 'publications' }).fullPath)
  })

  it('supports keyboard navigation and Enter execution', async () => {
    setAccessToken('test-token')
    mockListPublications.mockResolvedValue([])
    mountComponent()
    await openPalette()

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    await flushPromises()

    // 首条命令是「新建宗谱存档」
    expect(router.currentRoute.value.fullPath).toBe(router.resolve({ name: 'publications' }).fullPath)
    expect(document.querySelector('.command-modal-overlay')).toBeNull()
  })

  it('closes on Escape and toggles with Ctrl+K', async () => {
    mockListPublications.mockResolvedValue([])
    mountComponent()
    await openPalette()
    expect(document.querySelector('.command-modal-overlay')).not.toBeNull()

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(document.querySelector('.command-modal-overlay')).toBeNull()

    await openPalette()
    expect(document.querySelector('.command-modal-overlay')).not.toBeNull()
  })
})
