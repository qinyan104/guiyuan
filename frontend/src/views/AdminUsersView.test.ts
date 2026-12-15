import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import AdminUsersView from './AdminUsersView.vue'
import { adminChangeRole, adminDeleteUser, adminListUsers } from '../api/admin'

vi.mock('../api/auth', () => ({
  isSuperAdmin: vi.fn(() => true),
}))

vi.mock('../api/admin', () => ({
  adminListUsers: vi.fn(),
  adminCreateUser: vi.fn(),
  adminDeleteUser: vi.fn(),
  adminResetPassword: vi.fn(),
  adminChangeRole: vi.fn(),
}))

describe('AdminUsersView', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    vi.mocked(adminListUsers).mockReset()
    vi.mocked(adminDeleteUser).mockReset()
    vi.mocked(adminChangeRole).mockReset()

    vi.mocked(adminListUsers).mockResolvedValue({
      items: [
        {
          id: 7,
          username: 'alice',
          nickname: 'Alice',
          role: 'USER',
          createdAt: '2026-05-10T12:00:00Z',
        },
      ],
      page: 0,
      size: 50,
      total: 1,
      totalPages: 1,
    })
    vi.mocked(adminDeleteUser).mockResolvedValue()
    vi.mocked(adminChangeRole).mockResolvedValue()
  })

  it('requires confirmation before deleting a user', async () => {
    const wrapper = mount(AdminUsersView, {
      attachTo: document.body,
    })

    await flushPromises()
    await wrapper.get('.icon-btn.danger').trigger('click')
    await flushPromises()

    expect(adminDeleteUser).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('确认删除成员')

    const confirmButton = document.body.querySelector('button[data-role="confirm"]') as HTMLButtonElement
    confirmButton.click()
    await flushPromises()

    expect(adminDeleteUser).toHaveBeenCalledWith(7)
  })

  it('requires confirmation before changing a user role', async () => {
    const wrapper = mount(AdminUsersView, {
      attachTo: document.body,
    })

    await flushPromises()

    await wrapper.get('.role-select .app-select__trigger').trigger('click')
    await flushPromises()

    const adminOption = [...document.body.querySelectorAll('.app-select__option')].find(
      option => option.textContent?.trim() === '管理员',
    ) as HTMLElement | undefined
    expect(adminOption).not.toBeNull()
    adminOption?.click()
    await flushPromises()

    expect(adminChangeRole).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('确认调整系统角色')

    const confirmButton = document.body.querySelector('button[data-role="confirm"]') as HTMLButtonElement
    confirmButton.click()
    await flushPromises()

    expect(adminChangeRole).toHaveBeenCalledWith(7, 'ADMIN')
  })

  it('clears selection and avoids fake zero counts on inactive tabs when switching role filter', async () => {
    const wrapper = mount(AdminUsersView, {
      attachTo: document.body,
    })

    await flushPromises()
    const rowCheckbox = wrapper.get('tbody input[type="checkbox"]')
    await rowCheckbox.trigger('change')
    expect(wrapper.text()).toContain('已选择 1 人')

    const adminTab = wrapper
      .findAll('.glass-tab')
      .find(btn => btn.text().includes('管理员') && !btn.text().includes('超级'))
    await adminTab?.trigger('click')
    await flushPromises()

    expect(wrapper.text()).not.toContain('已选择 1 人')
    const allTab = wrapper.findAll('.glass-tab').find(btn => btn.text().includes('全部账号'))
    expect(allTab?.text().trim()).toBe('全部账号')
  })
})
