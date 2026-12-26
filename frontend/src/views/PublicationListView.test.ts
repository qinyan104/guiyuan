import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'

import PublicationListView from './PublicationListView.vue'
import { deletePublication, listPublications, createPublication, updatePublicationMetadata } from '../api/publication'
import { redeemClaimInvite } from '../api/claim'
import { useLexiconStore } from '../stores/lexicon'

const push = vi.fn()
const routeQuery: Record<string, string> = {}

vi.mock('vue-router', () => ({
  useRouter: () => ({
    push,
  }),
  useRoute: () => ({
    query: routeQuery,
  }),
}))

vi.mock('../api/publication', () => ({
  listPublications: vi.fn(),
  createPublication: vi.fn(),
  deletePublication: vi.fn(),
  updatePublicationMetadata: vi.fn(),
}))

vi.mock('../api/claim', () => ({
  redeemClaimInvite: vi.fn(),
}))

enableAutoUnmount(afterEach)

function mountView() {
  return mount(PublicationListView, {
    attachTo: document.body,
    global: {
      stubs: {
        Teleport: {
          template: '<div><slot /></div>',
        },
        ShareLinkManager: true,
        CollaboratorManager: true,
      },
    },
  })
}

function menuItemByText(label: string): HTMLElement | undefined {
  return [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(el =>
    el.textContent?.includes(label),
  )
}

async function openCardMenu(wrapper: ReturnType<typeof mountView>) {
  const card = wrapper.findAll('.archive-card')[0]
  await card.find('[data-slot="card-more-trigger"]').trigger('click')
  await flushPromises()
}

describe('PublicationListView', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    for (const key of Object.keys(routeQuery)) delete routeQuery[key]
    push.mockReset()
    vi.mocked(listPublications).mockReset()
    vi.mocked(deletePublication).mockReset()
    vi.mocked(createPublication).mockReset()
    vi.mocked(updatePublicationMetadata).mockReset()
    vi.mocked(redeemClaimInvite).mockReset()

    vi.mocked(listPublications).mockResolvedValue([
      {
        id: 7,
        revision: 1,
        title: '陈氏宗谱',
        subtitle: '测试卷',
        accessRole: 'OWNER',
        createdAt: '2026-05-10T12:00:00Z',
        updatedAt: '2026-05-15T12:00:00Z',
        lastUpdatedBy: 'alice',
        lastActivityAction: 'UPDATE_PUB',
        info: { hallName: '崇本堂', ancestralOrigin: '颍川' },
      },
      {
        id: 8,
        revision: 5,
        title: '李氏世家',
        subtitle: '陇西堂谱',
        accessRole: 'EDITOR',
        createdAt: '2026-05-11T12:00:00Z',
        updatedAt: '2026-05-12T12:00:00Z',
        lastUpdatedBy: 'bob',
        lastActivityAction: 'UPDATE_PUB',
        info: { hallName: '陇西堂', ancestralOrigin: '陇西' },
      },
    ])
    vi.mocked(deletePublication).mockResolvedValue()
    vi.mocked(createPublication).mockResolvedValue(99)
  })

  it('tells the user that importing requires a publication and links to creation', async () => {
    routeQuery.intent = 'import'
    vi.mocked(listPublications).mockResolvedValue([])

    const wrapper = mountView()
    await flushPromises()

    const hint = wrapper.get('[data-slot="import-hint"]')
    expect(hint.text()).toContain('导入需要在族谱画布内进行')
    expect(hint.text()).toContain('JSON 或 GEDCOM')

    await hint.get('button').trigger('click')
    await flushPromises()

    expect(wrapper.findAll('[role="dialog"]').some(dialog => dialog.find('#create-pub-title').exists())).toBe(true)
  })

  it('renders publication title, subtitle and tags', async () => {
    const wrapper = mountView()
    await flushPromises()

    expect(wrapper.text()).toContain('陈氏宗谱')
    expect(wrapper.text()).toContain('测试卷')
    expect(wrapper.text()).toContain('崇本堂')
    expect(wrapper.text()).toContain('颍川')
    expect(wrapper.text()).toContain('所有者')
    expect(wrapper.text()).toContain('编辑者')
  })

  it('filters publications by search query', async () => {
    const wrapper = mountView()
    await flushPromises()

    const searchInput = wrapper.find('.search-input')
    await searchInput.setValue('陇西')
    await flushPromises()

    expect(wrapper.text()).toContain('李氏世家')
    expect(wrapper.text()).not.toContain('陈氏宗谱')

    // Search query with no match
    await searchInput.setValue('不存在的堂号')
    await flushPromises()

    expect(wrapper.findAll('.archive-card')).toHaveLength(0)
    expect(wrapper.text()).toContain('未找到与 “不存在的堂号” 相关的族谱')

    // Clear search
    await wrapper.find('.clear-search-btn').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('陈氏宗谱')
    expect(wrapper.text()).toContain('李氏世家')
  })

  it('sorts publications correctly', async () => {
    const wrapper = mountView()
    await flushPromises()

    // Open AppSelect and pick "谱名拼音"
    await wrapper.find('.sort-select-wrapper .app-select__trigger').trigger('click')
    const options = wrapper.findAll('.app-select__option')
    const titleOption = options.find(opt => opt.text().includes('谱名拼音'))
    expect(titleOption).toBeDefined()
    await titleOption?.trigger('click')
    await flushPromises()

    const titles = wrapper.findAll('.archive-title').map(el => el.text())
    expect(titles).toEqual(['陈氏宗谱', '李氏世家'])

    // Open AppSelect and pick "修缮次数"
    await wrapper.find('.sort-select-wrapper .app-select__trigger').trigger('click')
    const optionsAfter = wrapper.findAll('.app-select__option')
    const revOption = optionsAfter.find(opt => opt.text().includes('修缮次数'))
    expect(revOption).toBeDefined()
    await revOption?.trigger('click')
    await flushPromises()

    const revTitles = wrapper.findAll('.archive-title').map(el => el.text())
    expect(revTitles).toEqual(['李氏世家', '陈氏宗谱'])
  })

  it('supports quick action shortcuts to book editor, stats, and activity', async () => {
    const wrapper = mountView()
    await flushPromises()

    await openCardMenu(wrapper)
    const bookBtn = menuItemByText('导出出版数据')
    expect(bookBtn).toBeDefined()
    bookBtn?.click()
    await flushPromises()
    expect(push).toHaveBeenCalledWith({ name: 'book-editor-publication', params: { publicationId: 7 } })

    await openCardMenu(wrapper)
    const actBtn = menuItemByText('编修历程')
    expect(actBtn).toBeDefined()
    actBtn?.click()
    await flushPromises()
    expect(push).toHaveBeenCalledWith({ name: 'publication-activity', params: { id: 7 } })

    await openCardMenu(wrapper)
    const statsBtn = menuItemByText('世系统计')
    expect(statsBtn).toBeDefined()
    statsBtn?.click()
    await flushPromises()
    expect(push).toHaveBeenCalledWith({ name: 'publication-stats', params: { id: 7 } })
  })

  it('supports sample template preview and clone', async () => {
    const wrapper = mountView()
    await flushPromises()

    const templateTab = wrapper.findAll('[role="tab"]').find(tab => tab.text().includes('官方范本'))
    expect(templateTab).toBeDefined()
    await templateTab!.trigger('click')
    await flushPromises()

    const previewBtn = wrapper.find('.template-sub-btn.preview-btn')
    expect(previewBtn.exists()).toBe(true)
    await previewBtn.trigger('click')
    expect(push).toHaveBeenCalledWith(expect.objectContaining({ name: 'sample-preview' }))

    const cloneBtn = wrapper.find('.template-sub-btn.clone-btn')
    expect(cloneBtn.exists()).toBe(true)
    await cloneBtn.trigger('click')
    await flushPromises()
    expect(createPublication).toHaveBeenCalled()
  })

  it('shows metadata save errors inside the open edit dialog', async () => {
    vi.mocked(updatePublicationMetadata).mockRejectedValueOnce(new Error('保存服务不可用'))

    const wrapper = mountView()
    await flushPromises()
    await openCardMenu(wrapper)
    menuItemByText('编辑属性')?.click()
    await flushPromises()

    const dialog = wrapper.findAll('[role="dialog"]').find(item => item.find('#edit-pub-title').exists())!
    await dialog.find('[data-slot="dialog-footer"] button.base-btn--primary').trigger('click')
    await flushPromises()

    expect(dialog.find('[role="alert"]').text()).toContain('保存失败: 保存服务不可用')
    expect(dialog.exists()).toBe(true)
    await dialog.get('[aria-label="关闭通知"]').trigger('click')
    expect(dialog.find('[role="alert"]').exists()).toBe(false)
  })

  it('shows redeem errors inside the open claim dialog', async () => {
    vi.mocked(redeemClaimInvite).mockRejectedValueOnce(new Error('认领码无效'))

    const wrapper = mountView()
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(button => button.text().includes('输入认领码'))!
      .trigger('click')
    await wrapper.get('#pub-redeem-code').setValue('12345678')
    await wrapper
      .findAll('[role="dialog"]')
      .at(-1)!
      .find('[data-slot="dialog-footer"] button.base-btn--primary')
      .trigger('click')
    await flushPromises()

    const dialog = wrapper.findAll('[role="dialog"]').find(item => item.find('#pub-redeem-code').exists())!
    expect(dialog.find('[role="alert"]').text()).toContain('认领码兑换失败: 认领码无效')
    expect(dialog.exists()).toBe(true)
  })

  it('shows creation errors and keeps the dialog available for retry', async () => {
    vi.mocked(createPublication).mockRejectedValueOnce(new Error('服务暂时不可用')).mockResolvedValueOnce(99)

    const wrapper = mountView()
    await flushPromises()

    const createTrigger = wrapper.findAll('button').find(button => button.text().includes('新建族谱'))
    expect(createTrigger).toBeDefined()
    await createTrigger!.trigger('click')
    await flushPromises()
    const dialog = () => wrapper.findAll('[role="dialog"]').find(item => item.find('#create-pub-title').exists())!
    await wrapper.get('#create-pub-title').setValue('王氏宗谱')
    await wrapper.get('#create-pub-subtitle').setValue('续修卷')
    const submitButton = () => dialog().find('[data-slot="dialog-footer"] button.base-btn--primary')
    await submitButton().trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('创建失败: 服务暂时不可用')
    expect(dialog().exists()).toBe(true)
    expect(wrapper.get('#create-pub-title').element).toHaveProperty('value', '王氏宗谱')
    expect(wrapper.get('#create-pub-subtitle').element).toHaveProperty('value', '续修卷')
    expect(submitButton().text()).toContain('立即创建')

    await submitButton().trigger('click')
    await flushPromises()

    expect(createPublication).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(push).toHaveBeenCalledWith({ name: 'workbench', params: { id: 99 } })
  })

  it('renders unified standard publication list copy consistently', async () => {
    const lexiconStore = useLexiconStore()
    const wrapper = mountView()
    await flushPromises()

    expect(wrapper.text()).toContain('新建族谱')
    expect(wrapper.text()).toContain('我的族谱')
    expect(wrapper.text()).toContain('官方范本')

    // Legacy setLexicon calls remain on unified standard copy
    lexiconStore.setLexicon('archive')
    await flushPromises()
    await nextTick()

    expect(wrapper.text()).toContain('新建族谱')
    expect(wrapper.text()).toContain('我的族谱')
    expect(wrapper.text()).toContain('官方范本')
  })

  it('requires explicit confirmation before deleting a publication', async () => {
    const wrapper = mountView()
    await flushPromises()

    await openCardMenu(wrapper)
    const deleteItem = menuItemByText('删除族谱')
    expect(deleteItem).toBeDefined()
    deleteItem?.click()
    await flushPromises()

    expect(deletePublication).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('确认删除族谱')
    expect(wrapper.text()).toContain('陈氏宗谱')

    await wrapper.get('button[data-role="confirm"]').trigger('click')
    await flushPromises()
    expect(deletePublication).toHaveBeenCalledWith(7)
  })

  it('shows visual loading indicator on the card and top progress bar when opening a publication', async () => {
    const wrapper = mountView()
    await flushPromises()

    const firstCard = wrapper.find('.archive-card')
    expect(firstCard.exists()).toBe(true)
    expect(wrapper.find('.view-top-progress').exists()).toBe(false)
    expect(firstCard.find('.card-loading-bar').exists()).toBe(false)

    // Click "进入编撰" button on the first card
    const enterBtn = firstCard.find('.action-btn--primary')
    await enterBtn.trigger('click')

    expect(push).toHaveBeenCalledWith({ name: 'workbench', params: { id: 7 } })
    expect(firstCard.classes()).toContain('archive-card--opening')
    expect(firstCard.find('.card-loading-bar').exists()).toBe(true)
    expect(wrapper.find('.view-top-progress').exists()).toBe(true)
    expect(firstCard.find('.action-btn--primary').text()).toContain('载入中...')
  })
})
