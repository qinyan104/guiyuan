import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import AppSelect from '../components/AppSelect.vue'
import { buildPublicationMarkdown } from '../features/book-editor/bookPublicationExport'
import { stubObjectUrl, type ObjectUrlStub } from '../test-utils/objectUrl'
import type { PublicationData } from '../types/family'

const mocks = vi.hoisted(() => ({
  getPublication: vi.fn(),
  getPublicationBookConfig: vi.fn(),
  savePublicationBookConfig: vi.fn(),
  routerPush: vi.fn(),
  downloads: [] as { name: string; href: string }[],
}))

const mockRoute = reactive({ params: { publicationId: '7' } })

vi.mock('vue-router', () => ({
  useRoute: () => mockRoute,
  useRouter: () => ({ push: mocks.routerPush }),
}))
vi.mock('../api/publication', () => ({ getPublication: mocks.getPublication }))
vi.mock('../api/bookConfig', () => ({
  getPublicationBookConfig: mocks.getPublicationBookConfig,
  savePublicationBookConfig: mocks.savePublicationBookConfig,
}))

import BookEditorView from './BookEditorView.vue'

enableAutoUnmount(afterEach)

function createPublication(): PublicationData {
  return {
    title: '张氏宗谱',
    subtitle: '长房支系',
    revision: 3,
    focusFamilyId: 'f1',
    people: {
      p1: { id: 'p1', name: '张大明', gender: 'male' },
      p2: { id: 'p2', name: '张建国', gender: 'male', note: '迁居江南' },
    },
    families: { f1: { id: 'f1', adults: ['p1'], children: ['p2'] } },
    info: { hallName: '敦本堂', familyMotto: '慎终追远' },
  }
}

function readBlob(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsText(blob)
  })
}

describe('BookEditorView', () => {
  let urlStub: ObjectUrlStub

  beforeEach(() => {
    vi.clearAllMocks()
    mockRoute.params.publicationId = '7'
    mocks.downloads.length = 0
    mocks.getPublication.mockResolvedValue({ publication: createPublication() })
    mocks.getPublicationBookConfig.mockResolvedValue({
      config: {
        version: 1,
        marriedOutMode: 'stop-at-daughter',
        textRules: {
          stylePreset: 'classic',
          maleSuffix: 'gong',
          femaleSuffix: 'shi-single',
          dateFormat: 'chinese',
          includeTitleName: true,
          includeClan: true,
          includeLifeClauses: true,
          includeMarriages: true,
          includeNotes: true,
          privacyMode: 'none',
          clauseOrder: ['parent', 'identity', 'life', 'marriage'],
        },
        sections: [
          { id: 'cover', enabled: true },
          { id: 'preface', enabled: true },
          { id: 'editorial', enabled: true },
          { id: 'toc', enabled: true },
          { id: 'lineage', enabled: true },
          { id: 'biographies', enabled: true },
          { id: 'marriedOut', enabled: true },
          { id: 'others', enabled: true },
          { id: 'index', enabled: true },
        ],
        personOverrides: {},
        frontMatterOverrides: {},
      },
      hasSavedConfig: false,
      updatedAt: null,
    })
    mocks.savePublicationBookConfig.mockResolvedValue({ updatedAt: '2026-12-29T10:00:00' })
    urlStub = stubObjectUrl(() => 'blob:book-export')
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      mocks.downloads.push({ name: this.download, href: this.href })
    })
  })

  afterEach(async () => {
    await new Promise(resolve => window.setTimeout(resolve, 0))
    urlStub.restore()
    vi.restoreAllMocks()
  })

  it('defaults to modern book preview and removes Word and Typst source exports', async () => {
    const wrapper = mount(BookEditorView, {
      global: { stubs: { DarkModeToggle: true } },
    })
    await flushPromises()

    expect(mocks.getPublication).toHaveBeenCalledTimes(1)
    expect(mocks.getPublication).toHaveBeenCalledWith(7)
    expect(wrapper.get('[data-testid="tab-draft"]').attributes('aria-selected')).toBe('true')
    expect(wrapper.findAll('[role="tab"]')).toHaveLength(3)
    expect(wrapper.find('[data-testid="book-draft-preview"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="download-word"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="download-typst"]').exists()).toBe(false)
    expect(wrapper.get('[aria-label="族谱数据统计"]').text()).toContain('2 人 · 1 家庭 · 第三修')
  })

  it('renders formatted draft preview and downloads complete Markdown', async () => {
    const data = createPublication()
    mocks.getPublication.mockResolvedValue({ publication: data })
    const wrapper = mount(BookEditorView, {
      global: { stubs: { DarkModeToggle: true } },
    })
    await flushPromises()

    await wrapper.get('[data-testid="tab-draft"]').trigger('click')
    await flushPromises()

    const preview = wrapper.get('[data-testid="book-draft-preview"]')
    expect(preview.text()).toContain('张氏宗谱')
    expect(preview.text()).toContain('敦本堂')
    expect(preview.text()).toContain('张大明')
    expect(preview.text()).toContain('迁居江南')

    await wrapper.get('[data-testid="download-markdown"]').trigger('click')
    const blob = urlStub.createObjectURL.mock.calls[0][0] as Blob
    expect(mocks.downloads).toEqual([{ name: '张氏宗谱.md', href: 'blob:book-export' }])
    expect(blob.type).toBe('text/markdown;charset=utf-8')
    expect(await readBlob(blob)).toBe(buildPublicationMarkdown(data))
  })

  it('switches to guji preview and downloads offline HTML', async () => {
    const wrapper = mount(BookEditorView, {
      global: { stubs: { DarkModeToggle: true } },
    })
    await flushPromises()

    await wrapper.get('[data-testid="tab-guji"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="guji-preview-frame"]').exists()).toBe(true)

    await wrapper.get('[data-testid="download-guji"]').trigger('click')
    expect(mocks.downloads).toEqual([{ name: '张氏宗谱-古籍竖排.html', href: 'blob:book-export' }])

    await wrapper.get('[data-testid="tab-modern"]').trigger('click')
    await flushPromises()
    await wrapper.get('[data-testid="download-modern"]').trigger('click')
    expect(mocks.downloads).toEqual([
      { name: '张氏宗谱-古籍竖排.html', href: 'blob:book-export' },
      { name: '张氏宗谱-现代谱书.html', href: 'blob:book-export' },
    ])
  })

  it('reloads publication data when publicationId changes and updates married-out mode', async () => {
    const wrapper = mount(BookEditorView, {
      global: { stubs: { DarkModeToggle: true } },
    })
    await flushPromises()
    expect(mocks.getPublication).toHaveBeenCalledTimes(1)

    const selectComp = wrapper.findComponent(AppSelect)
    selectComp.vm.$emit('update:modelValue', 'appendix')
    await flushPromises()
    expect(wrapper.get('[data-testid="married-out-mode-desc"]').text()).toContain('外嫁支录')

    mockRoute.params.publicationId = '8'
    await flushPromises()
    expect(mocks.getPublication).toHaveBeenCalledWith(8)
  })
})
