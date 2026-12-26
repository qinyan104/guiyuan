import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'
import { sanitizeBookFileName, useBookExportActions } from './useBookExportActions'
import { stubObjectUrl } from '../../test-utils/objectUrl'

describe('useBookExportActions', () => {
  let objectUrl: ReturnType<typeof stubObjectUrl> | null = null

  afterEach(() => {
    objectUrl?.restore()
    objectUrl = null
    vi.restoreAllMocks()
  })

  it('sanitizes unsafe file name characters and falls back to default name', () => {
    expect(sanitizeBookFileName('张氏:族谱/卷*一?')).toBe('张氏-族谱-卷-一-')
    expect(sanitizeBookFileName('   ')).toBe('族谱')
  })

  it('downloads text file and schedules object URL revocation', () => {
    vi.useFakeTimers()
    objectUrl = stubObjectUrl(() => 'blob:book-download')
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const actions = useBookExportActions(computed(() => '张氏家谱'))

    actions.downloadTextFile('md', '# 张氏家谱', 'text/markdown', '下载成功')

    expect(objectUrl.createObjectURL).toHaveBeenCalledTimes(1)
    expect(clickSpy).toHaveBeenCalledTimes(1)
    expect(actions.message.value).toBe('下载成功')
    expect(actions.actionError.value).toBe('')
    vi.runAllTimers()
    expect(objectUrl.revokeObjectURL).toHaveBeenCalledWith('blob:book-download')
    vi.useRealTimers()
  })

  it('copies text via clipboard and falls back gracefully when unavailable', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })
    const actions = useBookExportActions(computed(() => '张氏家谱'))

    await actions.copyTextContent('内容', '复制成功', '复制失败')
    expect(writeText).toHaveBeenCalledWith('内容')
    expect(actions.message.value).toBe('复制成功')

    writeText.mockRejectedValueOnce(new Error('denied'))
    await actions.copyTextContent('内容', '复制成功', '请手动复制')
    expect(actions.actionError.value).toBe('请手动复制')
  })

  it('prints preview frame and handles unavailable print window', () => {
    const actions = useBookExportActions(computed(() => '张氏家谱'))
    const focus = vi.fn()
    const print = vi.fn()
    const fakeFrame = { contentWindow: { focus, print } } as unknown as HTMLIFrameElement

    actions.printPreviewFrame(fakeFrame, '打印失败')
    expect(focus).toHaveBeenCalledTimes(1)
    expect(print).toHaveBeenCalledTimes(1)
    expect(actions.message.value).toContain('打印窗口')

    actions.printPreviewFrame(null, '无法打印')
    expect(actions.actionError.value).toBe('无法打印')
  })
})
