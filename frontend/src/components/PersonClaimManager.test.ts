import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as claimApi from '../api/claim'
import PersonClaimManager from './PersonClaimManager.vue'

vi.mock('../api/claim', () => ({
  listClaims: vi.fn(),
  createClaimInvite: vi.fn(),
  approveClaim: vi.fn(),
  revokeClaim: vi.fn(),
}))

describe('PersonClaimManager', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(claimApi.listClaims).mockResolvedValue([
      {
        id: 1,
        publicationId: 7,
        personDbId: 10,
        personName: '张三',
        userId: 3,
        username: 'zhangsan',
        nickname: '三哥',
        status: 'PENDING',
        verifyNote: '我是长房三子',
        createdAt: '2026-11-24T10:00:00',
        updatedAt: '2026-11-24T10:00:00',
      },
    ])
  })

  it('renders pending claim requests and approves them', async () => {
    vi.mocked(claimApi.approveClaim).mockResolvedValue({
      id: 1,
      publicationId: 7,
      personDbId: 10,
      personName: '张三',
      userId: 3,
      username: 'zhangsan',
      nickname: '三哥',
      status: 'ACTIVE',
      verifyNote: '我是长房三子',
      createdAt: '2026-11-24T10:00:00',
      updatedAt: '2026-11-24T10:05:00',
    })

    const wrapper = mount(PersonClaimManager, {
      props: { publicationId: 7 },
    })
    await flushPromises()

    expect(wrapper.text()).toContain('张三')
    expect(wrapper.text()).toContain('我是长房三子')

    await wrapper.get('.claim-item-actions button.claim-btn--primary').trigger('click')
    await flushPromises()
    expect(claimApi.approveClaim).toHaveBeenCalledWith(7, 1)
  })

  it('generates an invite code for a personDbId', async () => {
    vi.mocked(claimApi.createClaimInvite).mockResolvedValue({
      id: 9,
      publicationId: 7,
      personDbId: 10,
      personName: '张三',
      code: 'ABCD2345',
      expiresAt: '2026-12-01T10:00:00',
    })

    const wrapper = mount(PersonClaimManager, {
      props: { publicationId: 7 },
    })
    await flushPromises()

    await wrapper.get('input.claim-input').setValue('10')
    await wrapper.get('.claim-invite-bar button').trigger('click')
    await flushPromises()

    expect(claimApi.createClaimInvite).toHaveBeenCalledWith(7, 10)
    expect(wrapper.text()).toContain('ABCD2345')
  })
})
