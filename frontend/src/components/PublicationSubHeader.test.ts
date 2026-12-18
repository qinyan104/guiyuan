import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import PublicationSubHeader from './PublicationSubHeader.vue'

const { routerPush } = vi.hoisted(() => ({ routerPush: vi.fn() }))

vi.mock('vue-router', () => ({
  useRouter: () => ({
    push: routerPush,
  }),
}))

function mountHeader(props: {
  sampleId?: string
  publicationId?: number
  title?: string
  activeTab: 'canvas' | 'timeline' | 'stats' | 'activity' | 'book'
}) {
  return mount(PublicationSubHeader, {
    props,
    global: { stubs: { DarkModeToggle: true } },
  })
}

function findTab(wrapper: ReturnType<typeof mountHeader>, label: string) {
  const button = wrapper.findAll('button').find(item => item.text() === label)
  if (!button) {
    throw new Error(`未找到标签：${label}`)
  }
  return button
}

describe('PublicationSubHeader', () => {
  beforeEach(() => {
    routerPush.mockReset()
  })

  it('replaces collaboration activity with book layout when previewing a sample', () => {
    const wrapper = mountHeader({ sampleId: 'tang', title: '唐朝帝王世系图', activeTab: 'canvas' })

    expect(wrapper.text()).toContain('画布')
    expect(wrapper.text()).toContain('谱书排版')
    expect(wrapper.text()).not.toContain('协作动态')
  })

  it('switches sample pages with the sampleId param', async () => {
    const wrapper = mountHeader({ sampleId: 'tang', title: '唐朝帝王世系图', activeTab: 'canvas' })

    await findTab(wrapper, '族谱统计').trigger('click')

    expect(routerPush).toHaveBeenCalledWith({ name: 'sample-stats', params: { sampleId: 'tang' } })
  })

  it('keeps server publication routes for a real publication', async () => {
    const wrapper = mountHeader({ publicationId: 7, title: '陈氏宗谱', activeTab: 'stats' })

    await findTab(wrapper, '大事年表').trigger('click')

    expect(routerPush).toHaveBeenCalledWith({ name: 'publication-timeline', params: { id: 7 } })
  })

  it('does not navigate when the active tab is clicked again', async () => {
    const wrapper = mountHeader({ sampleId: 'ming', title: '明朝帝王世系图', activeTab: 'stats' })

    await findTab(wrapper, '族谱统计').trigger('click')

    expect(routerPush).not.toHaveBeenCalled()
  })
})
