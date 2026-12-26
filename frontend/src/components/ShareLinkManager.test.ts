import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import ShareLinkManager from './ShareLinkManager.vue'
import { listShareLinks, revokeShareLink } from '../api/shareManage'

vi.mock('../api/shareManage', () => ({
  createShareLink: vi.fn(),
  listShareLinks: vi.fn(),
  revokeShareLink: vi.fn(),
}))

describe('ShareLinkManager', () => {
  beforeEach(() => {
    vi.mocked(listShareLinks).mockReset()
    vi.mocked(revokeShareLink).mockReset()

    vi.mocked(listShareLinks).mockResolvedValue([
      {
        id: 8,
        status: 'ACTIVE',
        allowExport: false,
        expiresAt: null,
        createdAt: '2026-05-10T12:00:00Z',
        revokedAt: null,
        expired: false,
      },
    ])
    vi.mocked(revokeShareLink).mockResolvedValue()
  })

  it('requires explicit confirmation before revoking a share link', async () => {
    const wrapper = mount(ShareLinkManager, {
      props: { publicationId: 7 },
      attachTo: document.body,
    })

    await flushPromises()

    await wrapper.get('.base-btn--danger').trigger('click')
    await flushPromises()

    expect(revokeShareLink).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('确定要撤销此分享链接吗')

    await (document.body.querySelector('button[data-role="confirm"]') as HTMLElement).click()
    await flushPromises()

    expect(revokeShareLink).toHaveBeenCalledWith(7, 8)
  })

  it('explains the default redaction scope and export switch before creating a link', async () => {
    const wrapper = mount(ShareLinkManager, {
      props: { publicationId: 7 },
      attachTo: document.body,
    })

    await flushPromises()

    const createTrigger = wrapper.findAll('button').find(button => button.text().includes('创建链接'))
    expect(createTrigger).toBeDefined()
    await createTrigger!.trigger('click')
    await flushPromises()

    const hint = wrapper.get('[data-slot="share-scope-hint"]').text()
    expect(hint).toContain('在世者姓名打码')
    expect(hint).toContain('性别、宗族、字辈不显示')
    expect(hint).toContain('只是关闭导出功能，访客仍然可以查看族谱画布')
  })
})
