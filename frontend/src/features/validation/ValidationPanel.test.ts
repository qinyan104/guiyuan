import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ValidationPanel from './ValidationPanel.vue'

const { validatePublicationMock } = vi.hoisted(() => ({
  validatePublicationMock: vi.fn(),
}))

vi.mock('./validationApi', () => ({
  validatePublication: validatePublicationMock,
}))

describe('ValidationPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('loads findings, filters by severity, emits locate-person, and clears findings when pubId becomes null', async () => {
    validatePublicationMock.mockResolvedValueOnce([
      {
        severity: 'ERROR',
        ruleId: 'AGE_GAP',
        personId: 'p1',
        familyId: 'f1',
        message: '张建国出生年份早于父亲',
      },
      {
        severity: 'WARNING',
        ruleId: 'NAME_QUALITY',
        personId: 'p2',
        familyId: null,
        message: '王芳缺少出生日期',
      },
    ])

    const wrapper = mount(ValidationPanel, {
      props: { pubId: 10 },
    })
    await flushPromises()

    expect(wrapper.text()).toContain('张建国出生年份早于父亲')
    expect(wrapper.text()).toContain('王芳缺少出生日期')

    // Filter to ERROR only
    const errorTab = wrapper.findAll('button').find(b => b.text().includes('错误'))
    expect(errorTab).toBeDefined()
    await errorTab?.trigger('click')
    expect(wrapper.text()).toContain('张建国出生年份早于父亲')
    expect(wrapper.text()).not.toContain('王芳缺少出生日期')

    // Click finding to emit locate-person
    const locateBtn = wrapper.findAll('button').find(b => b.text().includes('定位'))
    await locateBtn?.trigger('click')
    expect(wrapper.emitted('locate-person')?.[0]).toEqual(['p1'])

    // Clearing pubId clears stale findings immediately
    await wrapper.setProps({ pubId: null })
    await flushPromises()
    expect(wrapper.text()).not.toContain('张建国出生年份早于父亲')
  })

  it('ignores stale validation responses when pubId switches rapidly', async () => {
    let resolveFirst!: (val: unknown[]) => void
    const firstPromise = new Promise<unknown[]>(resolve => {
      resolveFirst = resolve
    })
    validatePublicationMock
      .mockReturnValueOnce(firstPromise)
      .mockResolvedValueOnce([
        { severity: 'INFO', ruleId: 'INFO_NEW', personId: 'p9', familyId: null, message: '新族谱提示' },
      ])

    const wrapper = mount(ValidationPanel, { props: { pubId: 1 } })
    await wrapper.setProps({ pubId: 2 })
    await flushPromises()
    expect(wrapper.text()).toContain('新族谱提示')

    // Late response from pub 1 must be discarded
    resolveFirst([{ severity: 'ERROR', ruleId: 'OLD_ERR', personId: 'p1', familyId: null, message: '旧族谱错误' }])
    await flushPromises()
    expect(wrapper.text()).toContain('新族谱提示')
    expect(wrapper.text()).not.toContain('旧族谱错误')
  })
})
