import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

import SettingsView from './SettingsView.vue'
import { getRole, getUsername, isSuperAdmin } from '../api/auth'
import { changeNickname, changePassword, getMyProfile } from '../api/profile'

vi.mock('../api/auth', () => ({
  getRole: vi.fn(() => 'SUPER_ADMIN'),
  getUsername: vi.fn(() => 'root'),
  isSuperAdmin: vi.fn(() => true),
}))

vi.mock('../api/profile', () => ({
  changeNickname: vi.fn(),
  changePassword: vi.fn(),
  getMyAccount: vi.fn(() => Promise.resolve({ username: 'root', nickname: '已保存的昵称' })),
  getMyProfile: vi.fn(() =>
    Promise.resolve({
      person: { name: '馆主', gender: 'unknown', deceased: false },
      publication: { id: 1, title: '测试族谱' },
      hasPendingChanges: false,
      personDbId: 1,
    }),
  ),
  updateMyProfileName: vi.fn(),
  uploadAvatar: vi.fn(),
}))

vi.mock('../api/admin', () => ({
  downloadBackup: vi.fn(),
  adminRestoreDatabase: vi.fn(),
  adminCheckConsistency: vi.fn(),
}))

describe('SettingsView', () => {
  it('loads the saved account nickname when no person has been claimed', async () => {
    vi.mocked(getMyProfile).mockRejectedValueOnce(new Error('not claimed'))
    const wrapper = mount(SettingsView, {
      global: { stubs: { ConfirmDialog: true, RouterLink: { template: '<a><slot /></a>' } } },
    })
    await flushPromises()
    expect(wrapper.get('input[type="text"]').element).toHaveProperty('value', '已保存的昵称')
  })

  it('renders profile and system sections for super admin', async () => {
    const wrapper = mount(SettingsView, {
      global: { stubs: { ConfirmDialog: true, RouterLink: { template: '<a><slot /></a>' } } },
    })

    await flushPromises()

    expect(wrapper.text()).toContain('root')
    expect(wrapper.text()).toContain('超级管理员')
    expect(wrapper.text()).toContain('个人资料')
    expect(wrapper.text()).toContain('登录密码')
    expect(wrapper.text()).toContain('数据库 SQL 导出')
    expect(wrapper.text()).toContain('下载数据库 SQL')
    expect(wrapper.text()).toContain('不含照片；完整备份还需备份上传文件卷')
    expect(wrapper.text()).toContain('数据库还原')
  })

  it('shows 普通成员 and saves account nickname when user has not claimed a person', async () => {
    vi.mocked(getRole).mockReturnValueOnce('USER')
    vi.mocked(getUsername).mockReturnValueOnce('zhangsan')
    vi.mocked(isSuperAdmin).mockReturnValueOnce(false)
    vi.mocked(getMyProfile).mockRejectedValueOnce(new Error('not claimed'))
    vi.mocked(changeNickname).mockResolvedValueOnce(undefined)

    const wrapper = mount(SettingsView, {
      global: { stubs: { ConfirmDialog: true, RouterLink: { template: '<a><slot /></a>' } } },
    })

    await flushPromises()

    expect(wrapper.text()).toContain('普通成员')
    expect(wrapper.text()).toContain('未认领')
    expect(wrapper.text()).toContain('账号昵称')

    const textInput = wrapper.get('input[type="text"]')
    await textInput.setValue('张三')
    await wrapper
      .findAll('button')
      .find(button => button.text().includes('保存昵称'))
      ?.trigger('click')
    await flushPromises()

    expect(changeNickname).toHaveBeenCalledWith('张三')
  })

  it('blocks a password that does not meet the server strength policy', async () => {
    const wrapper = mount(SettingsView, {
      global: { stubs: { ConfirmDialog: true, RouterLink: { template: '<a><slot /></a>' } } },
    })

    await flushPromises()

    const passwordInputs = wrapper.findAll('input[type="password"]')
    await passwordInputs[0].setValue('123456')
    await passwordInputs[1].setValue('weakpass')
    await passwordInputs[2].setValue('weakpass')
    await wrapper
      .findAll('button')
      .find(button => button.text().includes('更新密码'))
      ?.trigger('click')

    expect(changePassword).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('新密码须包含大小写字母和数字')
  })
})
