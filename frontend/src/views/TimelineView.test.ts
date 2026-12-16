import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

import { PUBLICATION_CONTEXT_KEY } from '../types/family'
import TimelineView from './TimelineView.vue'

const { routerPush } = vi.hoisted(() => ({
  routerPush: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({
    push: routerPush,
  }),
  useRoute: () => ({
    params: { id: 15 },
  }),
}))

function mountView(people: Record<string, unknown>, families: Record<string, unknown> = {}, sampleId?: string) {
  return mount(TimelineView, {
    props: { publicationId: 15 },
    global: {
      provide: {
        [PUBLICATION_CONTEXT_KEY as symbol]: {
          pub: {
            publication: {
              title: '陈氏宗谱',
              subtitle: '南浦支系',
              people,
              families,
              focusFamilyId: 'f1',
            },
          },
          ...(sampleId ? { sampleId: ref(sampleId) } : {}),
        },
      },
      stubs: { Teleport: true },
    },
  })
}

describe('TimelineView', () => {
  it('shows a narrative hero even with empty data', () => {
    const wrapper = mountView({
      p1: { id: 'p1', name: '陈一', gender: 'male' },
    })

    expect(wrapper.get('[data-testid="timeline-view"]').classes()).toContain('timeline-root')
    expect(wrapper.text()).toContain('陈氏宗谱')
    expect(wrapper.text()).toContain('补充人物生卒年份')
  })

  it('filters generations and restores all events through the generation picker', async () => {
    const wrapper = mountView(
      {
        p1: { id: 'p1', name: '陈一', gender: 'male', birth: '1801年' },
        p2: { id: 'p2', name: '陈二', gender: 'female', birth: '1830年' },
      },
      { f1: { id: 'f1', adults: ['p1'], children: ['p2'] } },
    )

    const generationPicker = wrapper.get('button[aria-label="筛选世代"]')
    await generationPicker.trigger('click')
    await wrapper
      .findAll('.app-select__option')
      .find(option => option.text() === '第 2 世')
      ?.trigger('click')
    expect(wrapper.findAll('.event')).toHaveLength(1)
    expect(wrapper.text()).toContain('陈二')

    await generationPicker.trigger('click')
    await wrapper
      .findAll('.app-select__option')
      .find(option => option.text() === '全部世代')
      ?.trigger('click')
    expect(wrapper.findAll('.event')).toHaveLength(2)
  })

  it('routes event clicks back to the workbench with a personId query', async () => {
    const wrapper = mountView({
      p1: { id: 'p1', name: '陈一', gender: 'female', birth: '1901年' },
    })

    await wrapper.get('.event').trigger('click')

    expect(routerPush).toHaveBeenCalledWith({
      name: 'workbench',
      params: { id: 15 },
      query: { personId: 'p1' },
    })
  })

  it('routes sample event clicks back to the sample canvas instead of the workbench', async () => {
    const wrapper = mountView(
      {
        p1: { id: 'p1', name: '李世民', gender: 'male', birth: '0598年', death: '0649年', deceased: true },
      },
      {},
      'tang',
    )

    await wrapper.get('.event').trigger('click')

    expect(routerPush).toHaveBeenCalledWith({
      name: 'sample-preview',
      params: { sampleId: 'tang' },
      query: { personId: 'p1' },
    })
  })
})
