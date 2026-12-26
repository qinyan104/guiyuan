import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ShareLinkManager from './ShareLinkManager.vue'

const { listShareLinksMock, createShareLinkMock, revokeShareLinkMock } = vi.hoisted(() => ({
  listShareLinksMock: vi.fn(),
  createShareLinkMock: vi.fn(),
  revokeShareLinkMock: vi.fn(),
}))

vi.mock('../api/shareManage', () => ({
  listShareLinks: listShareLinksMock,
  createShareLink: createShareLinkMock,
  revokeShareLink: revokeShareLinkMock,
}))

describe('ShareLinkManager', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('loads links, creates new link, handles clipboard failure gracefully, and reloads on publicationId change', async () => {
    listShareLinksMock
      .mockResolvedValueOnce([
        {
          id: 1,
          token: 'tok-1',
          status: 'ACTIVE',
          expired: false,
          allowExport: false,
          createdAt: '2026-12-01T10:00:00',
          expiresAt: '2027-01-01T10:00:00',
        },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])

    createShareLinkMock.mockResolvedValueOnce({ token: 'new-token-xyz' })
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockRejectedValue(new Error('insecure context')) },
      configurable: true,
    })

    const wrapper = mount(ShareLinkManager, {
      props: { publicationId: 10 },
    })
    await flushPromises()

    expect(listShareLinksMock).toHaveBeenCalledWith(10)
    expect(wrapper.text()).toContain('有效')

    // Open create form & submit
    const createToggle = wrapper.findAll('button').find(b => b.text().includes('创建') || b.text().includes('新建'))
    await createToggle?.trigger('click')
    const submitBtn = wrapper.findAll('button').find(b => b.text().includes('确认创建'))
    await submitBtn?.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('/share/new-token-xyz')

    // Copy fails gracefully with user-visible error message (no unhandled rejection)
    const copyBtn = wrapper.findAll('button').find(b => b.text().includes('复制'))
    await copyBtn?.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('自动复制失败')

    // Switching publicationId dismisses previous token and reloads
    await wrapper.setProps({ publicationId: 20 })
    await flushPromises()
    expect(listShareLinksMock).toHaveBeenCalledWith(20)
    expect(wrapper.text()).not.toContain('new-token-xyz')
  })
})
