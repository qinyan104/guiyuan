import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { searchApi, routerPush } = vi.hoisted(() => ({
  searchApi: vi.fn(),
  routerPush: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({
    push: routerPush,
  }),
}))

vi.mock('../api/search', () => ({
  searchApi,
}))

import type { SearchResult } from '../api/search'
import GlobalSearch from './GlobalSearch.vue'

describe('GlobalSearch', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    searchApi.mockReset()
    routerPush.mockReset()
  })

  it('routes person hits back to the workbench with a personId query', async () => {
    searchApi.mockResolvedValue({
      publications: [],
      persons: [
        {
          personId: 'p9',
          name: 'Zhao',
          publicationId: 12,
          publicationTitle: 'Clan Book',
        },
      ],
    })

    const wrapper = mount(GlobalSearch)
    await wrapper.get('input').setValue('zhao')
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()

    await wrapper.get('.result-item').trigger('mousedown')

    expect(routerPush).toHaveBeenCalledWith({
      name: 'workbench',
      params: { id: 12 },
      query: { personId: 'p9' },
    })
  })

  it('surfaces search failures instead of reporting an empty result set', async () => {
    searchApi.mockRejectedValue(new Error('服务暂时不可用'))

    const wrapper = mount(GlobalSearch)
    await wrapper.get('input').setValue('zhao')
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()

    expect(wrapper.text()).toContain('服务暂时不可用')
    expect(wrapper.text()).not.toContain('无搜索结果')
  })

  it('ignores an older response when a newer search finishes first', async () => {
    let resolveOld!: (value: SearchResult) => void
    let resolveNew!: (value: SearchResult) => void
    searchApi.mockImplementation(
      (query: string) =>
        new Promise<SearchResult>(resolve => {
          if (query === 'old') resolveOld = resolve
          if (query === 'new') resolveNew = resolve
        }),
    )

    const wrapper = mount(GlobalSearch)
    const input = wrapper.get('input')
    await input.setValue('old')
    await vi.advanceTimersByTimeAsync(300)
    await input.setValue('new')
    await vi.advanceTimersByTimeAsync(300)

    resolveNew({
      publications: [],
      persons: [{ personId: 'new', name: 'New Person', publicationId: 1, publicationTitle: 'Clan' }],
    })
    await flushPromises()
    resolveOld({
      publications: [],
      persons: [{ personId: 'old', name: 'Old Person', publicationId: 1, publicationTitle: 'Clan' }],
    })
    await flushPromises()

    expect(wrapper.text()).toContain('New Person')
    expect(wrapper.text()).not.toContain('Old Person')
  })

  it('ignores a late response after the query is cleared', async () => {
    let resolvePending!: (value: SearchResult) => void
    searchApi.mockImplementation(
      () =>
        new Promise<SearchResult>(resolve => {
          resolvePending = resolve
        }),
    )

    const wrapper = mount(GlobalSearch)
    const input = wrapper.get('input')
    await input.setValue('late')
    await vi.advanceTimersByTimeAsync(300)
    await input.setValue('')

    resolvePending({
      publications: [],
      persons: [{ personId: 'late', name: 'Late Person', publicationId: 1, publicationTitle: 'Clan' }],
    })
    await flushPromises()

    expect(wrapper.text()).not.toContain('Late Person')
    expect(wrapper.find('.search-dropdown').exists()).toBe(false)
  })
})
