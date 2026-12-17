import type { Locator, Page } from '@playwright/test'

export function adminUsersSelectors(page: Page) {
  const table = page.locator('[data-slot="table"]')
  const rows = table.locator('tbody tr')
  const createDialog = page.getByRole('dialog', { name: '新增成员账号' })
  const createForm = createDialog.locator('.create-form')
  const confirmDeleteDialog = page.getByRole('alertdialog', { name: '确认删除成员' })
  return {
    heading: page.getByRole('heading', { name: '用户管理', exact: true }),
    addUserButton: page.getByRole('button', { name: '新增成员' }),
    roleTabs: page.locator('.glass-tab'),
    table,
    rows,
    userRow: (username: string) => rows.filter({ hasText: username }),
    createDialog,
    createForm,
    usernameInput: createForm.locator('input[placeholder="输入登录账号"]'),
    passwordInput: createForm.locator('input[placeholder="设置初始密码"]'),
    nicknameInput: createForm.locator('input[placeholder="选填"]'),
    submitCreateButton: createForm.locator('button:has-text("确认创建")'),
    deleteMemberButton: (row: Locator) => row.getByRole('button', { name: '删除成员', exact: true }),
    confirmDeleteDialog,
    confirmDeleteButton: confirmDeleteDialog.locator('button[data-role="confirm"]'),
  }
}
