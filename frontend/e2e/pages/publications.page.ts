import { expect, type Locator, type Page } from '@playwright/test'

export function publicationsSelectors(page: Page) {
  const archiveCards = page.locator('.archive-card')
  const archiveTitles = page.locator('.archive-title')
  const createDialog = page.getByRole('dialog', { name: '新建族谱' })
  const editDialog = page.getByRole('dialog', { name: '编辑族谱信息' })
  const deleteDialog = page.getByRole('alertdialog', { name: '确认删除族谱' })
  const shareDialog = page.getByRole('dialog', { name: '分享链接管理' })
  return {
    heading: page.getByRole('heading', { name: '我的族谱', exact: true }),
    loadingText: page.getByText('正在加载族谱列表...'),
    createButton: page.locator('header button.base-btn--primary'),
    createDialog,
    createDialogHeading: createDialog.getByRole('heading', { name: '新建族谱' }),
    createTitleInput: createDialog.locator('input[placeholder="例: 陇西李氏世系图"]'),
    createSubtitleInput: createDialog.locator('input[placeholder="例: 丙午年重修版"]'),
    createSubmitButton: createDialog.getByRole('button', { name: '立即创建', exact: true }),
    archiveCards,
    archiveTitles,
    card: (title: string) => archiveCards.filter({ hasText: title }).first(),
    title: (title: string) => archiveTitles.filter({ hasText: title }).first(),
    moreTrigger: (card: Locator) => card.locator('[data-slot="card-more-trigger"]'),
    menuItem: (label: string) => page.getByRole('menuitem', { name: label }),
    editButton: (card: Locator) => card.locator('button[title="编辑属性"]'),
    deleteButton: (card: Locator) => card.locator('button[title="删除族谱"]'),
    shareButton: (card: Locator) => card.locator('button[title="分享链接"]'),
    editDialog,
    editDialogHeading: editDialog.getByRole('heading', { name: '编辑族谱信息' }),
    editTitleInput: editDialog.locator('#edit-pub-title'),
    editSubmitButton: editDialog.getByRole('button', { name: '保存修改', exact: true }),
    deleteDialog,
    deleteConfirmButton: deleteDialog.locator('button[data-role="confirm"]'),
    shareDialog,
    shareDialogHeading: shareDialog.getByText('分享链接管理'),
    shareCreateButton: shareDialog.getByRole('button', { name: '创建链接' }),
    shareConfirmCreateButton: shareDialog.getByRole('button', { name: '确认创建' }),
    shareNewTokenNotice: shareDialog.getByText('此链接仅完整显示一次，请立即复制保存。'),
    shareUrlCode: shareDialog.locator('code'),
    shareCloseButton: shareDialog.getByRole('button', { name: '关闭', exact: true }),
  }
}

export async function gotoPublicationsList(page: Page) {
  const ui = publicationsSelectors(page)
  await page.goto('/dashboard/publications')
  await expect(ui.heading).toBeVisible()
  await expect(ui.loadingText).toBeHidden({ timeout: 10_000 })
  return ui
}
