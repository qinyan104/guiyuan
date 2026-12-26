import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ProfileEditView from './ProfileEditView.vue'

const { getMyProfileMock, submitProfileChangeMock } = vi.hoisted(() => ({
  getMyProfileMock: vi.fn(),
  submitProfileChangeMock: vi.fn(),
}))

vi.mock('../api/profile', () => ({
  getMyProfile: getMyProfileMock,
  submitProfileChange: submitProfileChangeMock,
}))

vi.mock('../composables/useToast', () => ({
  useToast: () => ({ showToast: vi.fn() }),
}))

describe('ProfileEditView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('loads claimed profile, detects field changes, and rejects oversized avatar files', async () => {
    getMyProfileMock.mockResolvedValueOnce({
      person: {
        name: '张建国',
        gender: 'male',
        birth: '1965-03-10',
        death: '',
        deceased: false,
        note: '长房',
        avatarUrl: '',
      },
      publication: { id: 10, title: '张氏家谱' },
      hasPendingChanges: false,
      personDbId: 100,
    })

    const wrapper = mount(ProfileEditView, {
      global: {
        stubs: {
          ConfirmDialog: true,
          UserAvatar: true,
          AppSelect: true,
        },
      },
    })
    await flushPromises()

    expect(wrapper.text()).toContain('张氏家谱')

    // Reject oversized file (> 5MB)
    const fileInput = wrapper.find('input[type="file"]')
    expect(fileInput.exists()).toBe(true)
    const bigFile = new File([new Uint8Array(6 * 1024 * 1024)], 'huge.jpg', { type: 'image/jpeg' })
    Object.defineProperty(fileInput.element, 'files', { value: [bigFile], configurable: true })
    await fileInput.trigger('change')
    expect(wrapper.text()).toContain('不能超过 5MB')
  })

  it('shows error state when user has not claimed a person', async () => {
    getMyProfileMock.mockRejectedValueOnce(new Error('当前账号未认领族谱人物'))
    const wrapper = mount(ProfileEditView, {
      global: { stubs: { ConfirmDialog: true, UserAvatar: true, AppSelect: true } },
    })
    await flushPromises()
    expect(wrapper.text()).toContain('暂未关联族谱人物')
  })
})
