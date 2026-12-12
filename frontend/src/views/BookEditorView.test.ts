import { enableAutoUnmount, flushPromises, shallowMount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildPublicationBookModel } from '../features/book-editor/bookModel'
import { buildPublicationMarkdown } from '../features/book-editor/bookPublicationExport'
import type { PublicationData } from '../types/family'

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
    // Let the deferred object-URL cleanup finish before restoring browser globals.
    await new Promise(resolve => window.setTimeout(resolve, 0))
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('loads once and defaults to the unchanged Markdown preview with an accessible tablist', async () => {
    const wrapper = shallowMount(BookEditorView)
    await flushPromises()

    expect(mocks.getPublication).toHaveBeenCalledExactlyOnceWith(7)
    expect(wrapper.get('.markdown-preview').text()).toBe(buildPublicationMarkdown(publication()).trim())
    expect(wrapper.get('[data-testid="tab-markdown"]').attributes('aria-selected')).toBe('true')
    expect(wrapper.findAll('[role="tab"]')).toHaveLength(3)
    expect(wrapper.get('[role="tabpanel"]').attributes('aria-labelledby')).toBe('export-tab-markdown')
    expect(wrapper.find('.typst-preview').exists()).toBe(false)
    expect(wrapper.find('iframe').exists()).toBe(false)
    expect(wrapper.get('[aria-label="族谱数据统计"]').text()).toContain('2人物1家庭关系3修订版本')
  })

  it('downloads the complete Markdown with the correct filename and MIME type', async () => {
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

  it('switches Typst options and downloads the resulting source', async () => {
    const wrapper = shallowMount(BookEditorView)
    await flushPromises()
    await wrapper.get('[data-testid="tab-typst"]').trigger('click')

    expect(wrapper.get('.typst-preview').text()).toContain('#set document(title: "测试族谱")')
    expect(wrapper.get('.typst-preview').text()).toContain('= 人名索引')
    await wrapper.get('[data-testid="typst-paper"]').setValue('b5')
    await wrapper.get('[data-testid="typst-accent"]').setValue('ink')
    await wrapper.get('[data-testid="typst-index"]').setValue(false)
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

  it('limits only the Typst preview to 8000 characters', async () => {
    const data = publication()
    data.people.p2.note = '完整长附记'.repeat(2000)
    mocks.getPublication.mockResolvedValue({ publication: data })
    const wrapper = shallowMount(BookEditorView)
    await flushPromises()
    await wrapper.get('[data-testid="tab-typst"]').trigger('click')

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

    expect(frame.attributes('title')).toBe('古籍竖排预览')
    expect(frame.attributes('sandbox')).toBe('allow-same-origin allow-modals')
    expect(frame.attributes('style')).toBeUndefined()
    expect(frame.attributes('srcdoc')).toContain('writing-mode: vertical-rl')
    expect(frame.attributes('srcdoc')).toContain('--rule: #9e2a22')
    expect(frame.attributes('srcdoc')).toContain('<svg')
    expect(frame.attributes('srcdoc')).not.toContain('<script')
    await wrapper.get('[data-testid="guji-style"]').setValue('wusilan')
    await wrapper.get('[data-testid="guji-paper"]').setValue('b5')
    await wrapper.get('[data-testid="guji-fish-tail"]').setValue(false)
    const html = frame.attributes('srcdoc')
    expect(html).toContain('--rule: #221f1c')
    expect(html).toContain('size: B5 landscape')
    expect(html).not.toContain('<svg')
    await wrapper.get('[data-testid="download-guji"]').trigger('click')

    expect(mocks.downloads[0].name).toBe('测试族谱.html')
    expect(mocks.createObjectURL.mock.calls[0][0].type).toBe('text/html;charset=utf-8')
    expect(await readBlob(mocks.createObjectURL.mock.calls[0][0])).toBe(html)
  })

  it('waits for iframe load, then focuses its window before printing', async () => {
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
    expect(wrapper.get('[role="status"]').text()).toContain('如未弹出，请下载古籍 HTML')
    await wrapper.get('[data-testid="guji-paper"]').setValue('b5')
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
    await wrapper.get('[data-testid="typst-paper"]').setValue('b5')
    await wrapper.get('[data-testid="typst-accent"]').setValue('ink')
    await wrapper.get('[data-testid="tab-guji"]').trigger('click')
    await wrapper.get('[data-testid="guji-paper"]').setValue('b5')
    await wrapper.get('[data-testid="guji-style"]').setValue('wusilan')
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

  it('returns to the current publication', async () => {
    const wrapper = shallowMount(BookEditorView)
    await flushPromises()
    await wrapper.get('[data-testid="back-publication"]').trigger('click')

    expect(mocks.routerPush).toHaveBeenCalledWith('/publication/7')
  })
})
