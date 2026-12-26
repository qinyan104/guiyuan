import { enableAutoUnmount, flushPromises, shallowMount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import AppSelect from '../components/AppSelect.vue'
import { buildPublicationBookModel } from '../features/book-editor/bookModel'
import { buildPublicationMarkdown } from '../features/book-editor/bookPublicationExport'
import { PUBLICATION_CONTEXT_KEY, type PublicationData } from '../types/family'

const mocks = vi.hoisted(() => ({
  getPublication: vi.fn(),
  routerPush: vi.fn(),
  createObjectURL: vi.fn<(blob: Blob) => string>(() => 'blob:book-export'),
  revokeObjectURL: vi.fn(),
  downloads: [] as { name: string; href: string }[],
}))

vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { publicationId: '7' } }),
  useRouter: () => ({ push: mocks.routerPush }),
}))
vi.mock('../api/publication', () => ({ getPublication: mocks.getPublication }))
vi.mock('../features/book-editor/bookModel', async importOriginal => {
  const actual = await importOriginal<typeof import('../features/book-editor/bookModel')>()
  return { ...actual, buildPublicationBookModel: vi.fn(actual.buildPublicationBookModel) }
})

import BookEditorView from './BookEditorView.vue'

enableAutoUnmount(afterEach)

function publication(): PublicationData {
  return {
    title: '测试族谱',
    subtitle: '甲房',
    revision: 3,
    focusFamilyId: 'f1',
    people: {
      p1: { id: 'p1', name: '甲', gender: 'male' },
      p2: { id: 'p2', name: '乙', gender: 'male', note: '迁居江南' },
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

async function selectOption(wrapper: VueWrapper, testId: string, value: string) {
  const selectStub = wrapper.findAllComponents(AppSelect).find(comp => comp.attributes('data-testid') === testId)
  if (!selectStub) throw new Error(`AppSelect not found: ${testId}`)
  selectStub.vm.$emit('update:modelValue', value)
  await flushPromises()
}

describe('BookEditorView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.downloads.length = 0
    mocks.getPublication.mockResolvedValue({ publication: publication() })
    vi.stubGlobal('URL', { createObjectURL: mocks.createObjectURL, revokeObjectURL: mocks.revokeObjectURL })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      mocks.downloads.push({ name: this.download, href: this.href })
    })
  })

  afterEach(async () => {
    await new Promise(resolve => window.setTimeout(resolve, 0))
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('loads once and defaults to Markdown preview with accessible tablist and no native select elements', async () => {
    const wrapper = shallowMount(BookEditorView)
    await flushPromises()

    expect(mocks.getPublication).toHaveBeenCalledExactlyOnceWith(7)
    expect(wrapper.get('.markdown-preview').text()).toBe(buildPublicationMarkdown(publication()).trim())
    expect(wrapper.get('[data-testid="tab-markdown"]').attributes('aria-selected')).toBe('true')
    expect(wrapper.findAll('[role="tab"]')).toHaveLength(3)
    expect(wrapper.get('[role="tabpanel"]').attributes('aria-labelledby')).toBe('export-tab-markdown')
    expect(wrapper.find('select').exists()).toBe(false)
    expect(wrapper.find('iframe').exists()).toBe(false)
    expect(wrapper.get('[aria-label="族谱数据统计"]').text()).toContain('2 人 · 1 家庭 · 第三修')
  })

  it('downloads complete Markdown with the correct filename and MIME type', async () => {
    const data = publication()
    data.people.p2.note = '完整附记'.repeat(1600)
    mocks.getPublication.mockResolvedValue({ publication: data })
    const wrapper = shallowMount(BookEditorView)
    await flushPromises()

    expect(wrapper.get('.markdown-preview').text().length).toBeLessThanOrEqual(6000)
    expect(wrapper.text()).toContain('预览前 6000 字')
    await wrapper.get('[data-testid="download-markdown"]').trigger('click')

    const blob = mocks.createObjectURL.mock.calls[0][0]
    expect(mocks.downloads).toEqual([{ name: '测试族谱.md', href: 'blob:book-export' }])
    expect(blob.type).toBe('text/markdown;charset=utf-8')
    expect(await readBlob(blob)).toBe(buildPublicationMarkdown(data))
    expect(wrapper.get('[role="status"]').text()).toContain('Markdown 文件已下载')
    await new Promise(resolve => window.setTimeout(resolve, 0))
    expect(mocks.revokeObjectURL).toHaveBeenCalledWith('blob:book-export')
    expect(document.querySelector('a[download]')).toBeNull()
  })

  it('downloads a Word-compatible document from the Markdown tab', async () => {
    const wrapper = shallowMount(BookEditorView)
    await flushPromises()

    await wrapper.get('[data-testid="download-word"]').trigger('click')

    const blob = mocks.createObjectURL.mock.calls[0][0]
    expect(mocks.downloads).toEqual([{ name: '测试族谱.doc', href: 'blob:book-export' }])
    expect(blob.type).toBe('application/msword;charset=utf-8')
    expect(await readBlob(blob)).toContain('<h2>凡例</h2>')
    expect(await readBlob(blob)).toContain('<h2>世系表</h2>')
    expect(await readBlob(blob)).toContain('<h2>人名索引</h2>')
    expect(wrapper.get('[role="status"]').text()).toContain('Word 文档已下载')

    // 切换 Markdown 页内的「附双栏人名索引」开关，确认 Word 导出同步生效
    await wrapper.get('[data-testid="markdown-word-index"]').trigger('click')
    await wrapper.get('[data-testid="download-word"]').trigger('click')
    const secondBlob = mocks.createObjectURL.mock.calls[1][0]
    expect(await readBlob(secondBlob)).not.toContain('<h2>人名索引</h2>')
  })

  it('shows live modern book preview by default in Typst tab and switches cleanly to .typ source', async () => {
    const wrapper = shallowMount(BookEditorView)
    await flushPromises()
    await wrapper.get('[data-testid="tab-typst"]').trigger('click')

    // 使用项目 AppSelect，不含原生 select
    expect(wrapper.find('select').exists()).toBe(false)

    // 默认直接展示成书实时可视化预览 iframe
    const frame = wrapper.get('[data-testid="typst-preview-frame"]')
    expect(frame.attributes('sandbox')).toBe('allow-same-origin allow-modals')
    expect(frame.attributes('srcdoc')).toContain('宗 谱 典 藏 本')
    expect(frame.attributes('srcdoc')).toContain('测试族谱')
    expect(frame.attributes('srcdoc')).toContain('人名索引')
    expect(frame.attributes('srcdoc')).not.toContain('<script')

    // 支持直接打印现代谱书
    const calls: string[] = []
    Object.defineProperty(frame.element, 'contentWindow', {
      configurable: true,
      value: { focus: vi.fn(() => calls.push('focus')), print: vi.fn(() => calls.push('print')) },
    })
    expect(wrapper.get('[data-testid="print-modern"]').attributes('disabled')).toBeDefined()
    await frame.trigger('load')
    await wrapper.get('[data-testid="print-modern"]').trigger('click')
    expect(calls).toEqual(['focus', 'print'])

    // 切换视觉版式控件并切到 .typ 源码视图核对同步生效
    await wrapper.get('[data-testid="typst-paper-b5"]').trigger('click')
    await wrapper.get('[data-testid="typst-accent-ink"]').trigger('click')
    await wrapper.get('[data-testid="typst-index"]').trigger('click')
    expect(frame.attributes('srcdoc')).toContain('size: B5 portrait')
    expect(frame.attributes('srcdoc')).toContain('--accent: #24231f')
    expect(frame.attributes('srcdoc')).not.toContain('<h2>人名索引</h2>')

    await wrapper.get('[data-testid="typst-view-source"]').trigger('click')
    const preview = wrapper.get('.typst-preview').text()
    expect(preview).toContain('paper: "jis-b5"')
    expect(preview).toContain('#let accent = rgb("#24231f")')
    expect(preview).not.toContain('#9b2c2c')
    expect(preview).not.toContain('= 人名索引')

    await wrapper.get('[data-testid="download-typst"]').trigger('click')
    expect(mocks.downloads[0].name).toBe('测试族谱.typ')
    expect(mocks.createObjectURL.mock.calls[0][0].type).toBe('text/plain;charset=utf-8')
    expect(await readBlob(mocks.createObjectURL.mock.calls[0][0])).toContain('paper: "jis-b5"')
  })

  it('limits only the Typst source preview to 8000 characters', async () => {
    const data = publication()
    data.people.p2.note = '完整长附记'.repeat(2000)
    mocks.getPublication.mockResolvedValue({ publication: data })
    const wrapper = shallowMount(BookEditorView)
    await flushPromises()
    await wrapper.get('[data-testid="tab-typst"]').trigger('click')
    await wrapper.get('[data-testid="typst-view-source"]').trigger('click')

    expect(wrapper.get('.typst-preview').text()).toHaveLength(8000)
    expect(wrapper.text()).toContain('预览前 8000 字')
    await wrapper.get('[data-testid="download-typst"]').trigger('click')
    const source = await readBlob(mocks.createObjectURL.mock.calls[0][0])
    expect(source.length).toBeGreaterThan(8000)
    expect(source).toContain(data.people.p2.note)
  })

  it('copies a quoted compile command using a safe filename and reports success', async () => {
    const data = publication()
    data.title = '甲/房 "谱" $(`echo 1`)'
    mocks.getPublication.mockResolvedValue({ publication: data })
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const wrapper = shallowMount(BookEditorView)
    await flushPromises()
    await wrapper.get('[data-testid="tab-typst"]').trigger('click')
    await wrapper.get('[data-testid="typst-view-source"]').trigger('click')
    await wrapper.get('[data-testid="copy-typst-command"]').trigger('click')
    await flushPromises()

    expect(writeText).toHaveBeenCalledWith('typst compile "甲-房 -谱- -(-echo 1-).typ"')
    expect(wrapper.get('[role="status"]').text()).toBe('编译命令已复制')
  })

  it.each(['missing', 'rejected'])('provides a manual command when the clipboard is %s', async reason => {
    vi.stubGlobal(
      'navigator',
      reason === 'missing' ? {} : { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } },
    )
    const wrapper = shallowMount(BookEditorView)
    await flushPromises()
    await wrapper.get('[data-testid="tab-typst"]').trigger('click')
    await wrapper.get('[data-testid="typst-view-source"]').trigger('click')
    await wrapper.get('[data-testid="copy-typst-command"]').trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-testid="export-error"]').text()).toContain(
      '无法访问剪贴板，请手动复制：typst compile "测试族谱.typ"',
    )
    expect(wrapper.find('[data-testid="download-typst"]').exists()).toBe(true)
  })

  it('updates a sandboxed static srcdoc and downloads the selected Guji style', async () => {
    const wrapper = shallowMount(BookEditorView)
    await flushPromises()
    await wrapper.get('[data-testid="tab-guji"]').trigger('click')
    const frame = wrapper.get('[data-testid="guji-preview-frame"]')

    expect(wrapper.find('select').exists()).toBe(false)
    expect(frame.attributes('title')).toBe('古籍竖排预览')
    expect(frame.attributes('sandbox')).toBe('allow-same-origin allow-modals')
    expect(frame.attributes('srcdoc')).toContain('writing-mode: vertical-rl')
    expect(frame.attributes('srcdoc')).toContain('--rule: #9c251e')
    expect(frame.attributes('srcdoc')).toContain('data-font-style="fangsong"')
    expect(frame.attributes('srcdoc')).toContain('data-punct-style="zhudian"')
    expect(frame.attributes('srcdoc')).toContain('data-inline-jiazhu="on"')
    expect(frame.attributes('srcdoc')).toContain('fish-tail')
    expect(frame.attributes('srcdoc')).not.toContain('<script')
    expect(wrapper.get('[aria-label="族谱数据统计"]').text()).toContain('叶')

    await wrapper.get('[data-testid="guji-style-wusilan"]').trigger('click')
    await wrapper.get('[data-testid="guji-font-kaiti"]').trigger('click')
    await wrapper.get('[data-testid="guji-punct-ink"]').trigger('click')
    await wrapper.get('[data-testid="guji-paper-b5"]').trigger('click')
    await wrapper.get('[data-testid="guji-fish-tail"]').trigger('click')
    await wrapper.get('[data-testid="guji-inline-jiazhu"]').trigger('click')
    const html = frame.attributes('srcdoc')
    expect(html).toContain('--rule: #21201d')
    expect(html).toContain('data-font-style="kaiti"')
    expect(html).toContain('data-punct-style="ink"')
    expect(html).toContain('data-inline-jiazhu="off"')
    expect(html).toContain('size: B5 landscape')
    expect(html).not.toContain('fish-tail--upper')
    await wrapper.get('[data-testid="download-guji"]').trigger('click')

    expect(mocks.downloads[0].name).toBe('测试族谱.html')
    expect(mocks.createObjectURL.mock.calls[0][0].type).toBe('text/html;charset=utf-8')
    expect(await readBlob(mocks.createObjectURL.mock.calls[0][0])).toBe(html)
  })

  it('waits for Guji iframe load, then focuses its window before printing', async () => {
    const wrapper = shallowMount(BookEditorView)
    await flushPromises()
    await wrapper.get('[data-testid="tab-guji"]').trigger('click')
    const frame = wrapper.get('[data-testid="guji-preview-frame"]')
    const calls: string[] = []
    const focus = vi.fn(() => calls.push('focus'))
    const print = vi.fn(() => calls.push('print'))
    Object.defineProperty(frame.element, 'contentWindow', { configurable: true, value: { focus, print } })
    expect(wrapper.get('[data-testid="print-guji"]').attributes('disabled')).toBeDefined()
    await frame.trigger('load')
    await wrapper.get('[data-testid="print-guji"]').trigger('click')

    expect(calls).toEqual(['focus', 'print'])
    expect(wrapper.get('[role="status"]').text()).toContain('已请求打开打印窗口')
    await wrapper.get('[data-testid="guji-paper-b5"]').trigger('click')
    expect(wrapper.get('[data-testid="print-guji"]').attributes('disabled')).toBeDefined()
  })

  it.each(['missing', 'blocked'])('shows a recovery path when iframe printing is %s', async reason => {
    const wrapper = shallowMount(BookEditorView)
    await flushPromises()
    await wrapper.get('[data-testid="tab-guji"]').trigger('click')
    const frame = wrapper.get('[data-testid="guji-preview-frame"]')
    Object.defineProperty(frame.element, 'contentWindow', {
      configurable: true,
      value:
        reason === 'missing'
          ? null
          : {
              focus: vi.fn(),
              print: vi.fn(() => {
                throw new Error('blocked')
              }),
            },
    })
    await frame.trigger('load')
    await wrapper.get('[data-testid="print-guji"]').trigger('click')

    expect(wrapper.get('[data-testid="export-error"]').text()).toContain('无法打开打印窗口。请下载古籍 HTML')
    expect(wrapper.find('[data-testid="download-guji"]').exists()).toBe(true)
    await wrapper.get('[data-testid="download-guji"]').trigger('click')
    expect(mocks.downloads).toHaveLength(1)
    expect(wrapper.find('[data-testid="export-error"]').exists()).toBe(false)
  })

  it('reuses one book model across every tab and option change', async () => {
    const wrapper = shallowMount(BookEditorView)
    await flushPromises()
    expect(buildPublicationBookModel).toHaveBeenCalledOnce()
    await wrapper.get('[data-testid="tab-typst"]').trigger('click')
    await wrapper.get('[data-testid="typst-paper-b5"]').trigger('click')
    await wrapper.get('[data-testid="typst-accent-ink"]').trigger('click')
    await wrapper.get('[data-testid="tab-guji"]').trigger('click')
    await wrapper.get('[data-testid="guji-paper-b5"]').trigger('click')
    await wrapper.get('[data-testid="guji-style-wusilan"]').trigger('click')
    await wrapper.get('[data-testid="tab-markdown"]').trigger('click')

    expect(buildPublicationBookModel).toHaveBeenCalledOnce()
    expect(wrapper.get('.markdown-preview').text()).toContain('## 一世')
  })

  it('supports arrow, Home and End keys with roving tab focus', async () => {
    const wrapper = shallowMount(BookEditorView, { attachTo: document.body })
    await flushPromises()
    await wrapper.get('[data-testid="tab-markdown"]').trigger('keydown', { key: 'ArrowLeft' })
    expect(wrapper.get('[data-testid="tab-guji"]').attributes('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(wrapper.get('[data-testid="tab-guji"]').element)
    await wrapper.get('[data-testid="tab-guji"]').trigger('keydown', { key: 'Home' })
    expect(wrapper.get('[data-testid="tab-markdown"]').attributes('tabindex')).toBe('0')
    await wrapper.get('[data-testid="tab-markdown"]').trigger('keydown', { key: 'End' })
    await wrapper.get('[data-testid="tab-guji"]').trigger('keydown', { key: 'ArrowRight' })
    expect(wrapper.get('[data-testid="tab-markdown"]').attributes('aria-selected')).toBe('true')
  })

  it.each(['conflict', 'cycle'])('shows the same lineage %s error in all three modes', async kind => {
    const data = publication()
    if (kind === 'conflict') {
      data.people.p3 = { id: 'p3', name: '丙', gender: 'male' }
      data.families.f1.children.push('p3')
      data.families.f2 = { id: 'f2', adults: ['p2'], children: ['p3'] }
    } else {
      data.families.f2 = { id: 'f2', adults: ['p2'], children: ['p1'] }
    }
    mocks.getPublication.mockResolvedValue({ publication: data })
    const wrapper = shallowMount(BookEditorView)
    await flushPromises()
    for (const mode of ['markdown', 'typst', 'guji']) {
      await wrapper.get(`[data-testid="tab-${mode}"]`).trigger('click')
      expect(wrapper.get('[data-testid="book-error"]').text()).toContain(
        kind === 'conflict' ? '世系关系冲突：丙 世代不一致' : '世系关系存在循环：甲',
      )
      expect(wrapper.text()).toContain('请在世系工作台核对世代关系后重试')
      expect(wrapper.find('[data-testid="download-markdown"]').exists()).toBe(false)
      expect(wrapper.find('[data-testid="download-typst"]').exists()).toBe(false)
      expect(wrapper.find('iframe').exists()).toBe(false)
    }
    expect(buildPublicationBookModel).toHaveBeenCalledOnce()
  })

  it('keeps the preview available after a browser download failure', async () => {
    mocks.createObjectURL.mockImplementationOnce(() => {
      throw new Error('not supported')
    })
    const wrapper = shallowMount(BookEditorView)
    await flushPromises()
    await wrapper.get('[data-testid="download-markdown"]').trigger('click')

    expect(wrapper.get('[data-testid="export-error"]').text()).toContain('文件下载失败')
    expect(wrapper.find('.markdown-preview').exists()).toBe(true)
  })

  it('shows loading and API failures clearly', async () => {
    let rejectLoad: (reason: Error) => void = () => undefined
    mocks.getPublication.mockReturnValue(
      new Promise((_resolve, reject) => {
        rejectLoad = reject
      }),
    )
    const wrapper = shallowMount(BookEditorView)
    expect(wrapper.get('[role="status"]').text()).toBe('正在加载族谱数据...')
    rejectLoad(new Error('网络不可用'))
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toContain('网络不可用')
    expect(wrapper.find('[role="tablist"]').exists()).toBe(false)
  })

  it('supports Ctrl+wheel, HUD buttons, and per-tab zoom memory on Modern and Guji previews', async () => {
    const wrapper = shallowMount(BookEditorView, { global: { renderStubDefaultSlot: true } })
    await flushPromises()
    expect(wrapper.find('[data-testid="preview-zoom-hud"]').exists()).toBe(false)

    // 切换到古籍竖排：挂载缩放条并响应 iframe 内的 Ctrl + 滚轮缩放
    await wrapper.get('[data-testid="tab-guji"]').trigger('click')
    const gujiFrame = wrapper.get('[data-testid="guji-preview-frame"]')
    const gujiSetProp = vi.fn()
    const listeners = new Map<string, (event: Event) => void>()
    Object.defineProperty(gujiFrame.element, 'contentDocument', {
      configurable: true,
      value: { documentElement: { style: { setProperty: gujiSetProp } } },
    })
    Object.defineProperty(gujiFrame.element, 'contentWindow', {
      configurable: true,
      value: {
        scrollX: 0,
        scrollY: 0,
        innerWidth: 1000,
        innerHeight: 800,
        scrollTo: vi.fn(),
        addEventListener: (type: string, fn: (event: Event) => void) => listeners.set(type, fn),
        removeEventListener: (type: string) => listeners.delete(type),
      },
    })
    await gujiFrame.trigger('load')
    expect(wrapper.get('[data-testid="zoom-reset"]').text()).toBe('100%')

    const preventDefault = vi.fn()
    listeners.get('wheel')?.({ ctrlKey: true, deltaY: -100, preventDefault } as unknown as Event)
    await flushPromises()
    expect(preventDefault).toHaveBeenCalledOnce()
    expect(wrapper.get('[data-testid="zoom-reset"]').text()).toBe('110%')
    expect(gujiSetProp).toHaveBeenLastCalledWith('--leaf-zoom', '1.1')

    await wrapper.get('[data-testid="zoom-in"]').trigger('click')
    expect(wrapper.get('[data-testid="zoom-reset"]').text()).toBe('120%')

    // 切到现代谱书：拥有独立缩放比例，切回源码视图时隐藏缩放条
    await wrapper.get('[data-testid="tab-typst"]').trigger('click')
    expect(wrapper.get('[data-testid="zoom-reset"]').text()).toBe('100%')
    await wrapper.get('[data-testid="zoom-out"]').trigger('click')
    expect(wrapper.get('[data-testid="zoom-reset"]').text()).toBe('90%')
    await wrapper.get('[data-testid="typst-view-source"]').trigger('click')
    expect(wrapper.find('[data-testid="preview-zoom-hud"]').exists()).toBe(false)

    // 切回古籍竖排：保持此前 120% 缩放，点击百分比可一键重置
    await wrapper.get('[data-testid="tab-guji"]').trigger('click')
    expect(wrapper.get('[data-testid="zoom-reset"]').text()).toBe('120%')
    await wrapper.get('[data-testid="zoom-reset"]').trigger('click')
    expect(wrapper.get('[data-testid="zoom-reset"]').text()).toBe('100%')
  })

  it('switches married-out branch mode across Markdown, Modern Book, and Guji previews', async () => {
    const data = publication()
    data.people.p3 = { id: 'p3', name: '林萍儿', gender: 'female' }
    data.people.p4 = { id: 'p4', name: '外婿', gender: 'male' }
    data.people.p5 = { id: 'p5', name: '外孙', gender: 'male' }
    data.families.f1.children.push('p3')
    data.families.f2 = { id: 'f2', adults: ['p4', 'p3'], children: ['p5'], branchMode: 'married-out' }
    mocks.getPublication.mockResolvedValue({ publication: data })

    const wrapper = shallowMount(BookEditorView)
    await flushPromises()

    // 默认 stop-at-daughter：展示当前体例说明并略去外孙
    expect(wrapper.get('[data-testid="married-out-mode-desc"]').text()).toContain('外孙及以下不续立传')
    expect(wrapper.get('[data-testid="omitted-married-out-hint"]').text()).toContain('略去外嫁支后裔 1 人')
    expect(wrapper.get('.markdown-preview').text()).toContain('适外婿公，生子一：长子外孙')
    expect(wrapper.get('.markdown-preview').text()).not.toContain('### 外孙')

    // 切到 appendix：说明更新、出现《外嫁支录》、略去提示消失
    await selectOption(wrapper, 'married-out-mode', 'appendix')
    expect(wrapper.get('[data-testid="married-out-mode-desc"]').text()).toContain('《外嫁支录》')
    expect(wrapper.find('[data-testid="omitted-married-out-hint"]').exists()).toBe(false)
    expect(wrapper.get('.markdown-preview').text()).toContain('## 外嫁支录')
    expect(wrapper.get('.markdown-preview').text()).toContain('#### 外孙')

    // 切到古籍竖排：同步带出外嫁支录书叶
    await wrapper.get('[data-testid="tab-guji"]').trigger('click')
    expect(wrapper.get('[data-testid="guji-preview-frame"]').attributes('srcdoc')).toContain('外嫁支录')
  })

  it('copies complete Markdown content from the preview header bar', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const wrapper = shallowMount(BookEditorView)
    await flushPromises()

    await wrapper.get('[data-testid="copy-markdown"]').trigger('click')
    await flushPromises()

    expect(writeText).toHaveBeenCalledWith(buildPublicationMarkdown(publication()))
    expect(wrapper.get('[role="status"]').text()).toBe('Markdown 全文已复制')
  })

  it('returns to the current publication', async () => {
    const wrapper = shallowMount(BookEditorView)
    await flushPromises()
    await wrapper.get('[data-testid="back-publication"]').trigger('click')

    expect(mocks.routerPush).toHaveBeenCalledWith('/publication/7')
  })

  it('renders a builtin sample without calling the publication API and returns to the sample canvas', async () => {
    const sample = publication()
    sample.title = '唐朝帝王世系图'

    const wrapper = shallowMount(BookEditorView, {
      global: {
        provide: {
          [PUBLICATION_CONTEXT_KEY as symbol]: {
            pub: { publication: sample },
            sampleId: ref('tang'),
          },
        },
      },
    })
    await flushPromises()

    expect(mocks.getPublication).not.toHaveBeenCalled()
    expect(wrapper.get('.markdown-preview').text()).toContain('唐朝帝王世系图')

    await wrapper.get('[data-testid="back-publication"]').trigger('click')

    expect(mocks.routerPush).toHaveBeenCalledWith({ name: 'sample-preview', params: { sampleId: 'tang' } })
  })
})
