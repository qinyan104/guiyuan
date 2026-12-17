import { test, expect, type Page } from '@playwright/test'
import { loginPage, TEST_PASSWORD, TEST_USERNAME } from '../helpers/auth'

const PUB_TITLE = 'E2E 测试族谱'
const PUB_SUBTITLE = '丙午年自动化测试版'
const PUB_EDITED_TITLE = 'E2E 测试族谱 - 已编辑'

async function gotoPublicationsList(page: Page) {
  await page.goto('/dashboard/publications')
  await expect(page.getByRole('heading', { name: '我的族谱', exact: true })).toBeVisible()
  await expect(page.getByText('正在加载族谱列表...')).toBeHidden({ timeout: 10000 })
}

test.describe('Publication CRUD', () => {
  test.describe.configure({ mode: 'serial' })
  test.beforeEach(async ({ page }) => {
    // Dismiss the onboarding overlay.
    await page.addInitScript(() => {
      try { localStorage.setItem('genealogy_onboarding_done', '1') } catch {}
    })

    await loginPage(page, TEST_USERNAME, TEST_PASSWORD)
  })

  test('should create a new publication and redirect to workbench', async ({ page }) => {
    await gotoPublicationsList(page)

    // Click "新建族谱" button
    await page.locator('header button.base-btn--primary').click()
    const createDialog = page.getByRole('dialog', { name: '新建族谱' })
    await expect(createDialog).toBeVisible()
    await expect(createDialog.getByRole('heading', { name: '新建族谱' })).toBeVisible()

    // Fill in title and subtitle
    await createDialog.locator('input[placeholder="例: 陇西李氏世系图"]').fill(PUB_TITLE)
    await createDialog.locator('input[placeholder="例: 丙午年重修版"]').fill(PUB_SUBTITLE)

    // Click "立即创建"
    await createDialog.getByRole('button', { name: '立即创建', exact: true }).click()

    // Should redirect to workbench
    await page.waitForURL(/\/publication\/\d+$/)
    await expect(page.locator('.app-shell')).toBeVisible()
  })

  test('should show created publication in the list', async ({ page }) => {
    // First, ensure we have a publication to see
    await gotoPublicationsList(page)

    // Check if our test publication exists, create it if not
    const existing = page.locator('.archive-title')
    const count = await existing.count()
    let found = false
    for (let i = 0; i < count; i++) {
      const text = await existing.nth(i).textContent()
      if (text?.includes(PUB_TITLE)) {
        found = true
        break
      }
    }

    if (!found) {
      // Create publication
      await page.locator('header button.base-btn--primary').click()
      await page.locator('input[placeholder="例: 陇西李氏世系图"]').fill(PUB_TITLE)
      await page.locator('input[placeholder="例: 丙午年重修版"]').fill(PUB_SUBTITLE)
      await page.getByRole('button', { name: '立即创建', exact: true }).click()
      await page.waitForURL(/\/publication\/\d+$/)

      // Navigate back to publications list via sidebar
      await gotoPublicationsList(page)
    }

    // Should see the publication in the list
    const titleCard = page.locator('.archive-title').filter({ hasText: PUB_TITLE })
    await expect(titleCard).toBeVisible()
  })

  test('should edit publication metadata', async ({ page }) => {
    await gotoPublicationsList(page)

    // Create publication if needed
    const existingBefore = page.locator('.archive-title').filter({ hasText: PUB_TITLE })
    if (await existingBefore.count() === 0) {
      await page.locator('header button.base-btn--primary').click()
      await page.locator('input[placeholder="例: 陇西李氏世系图"]').fill(PUB_TITLE)
      await page.locator('input[placeholder="例: 丙午年重修版"]').fill(PUB_SUBTITLE)
      await page.getByRole('button', { name: '立即创建', exact: true }).click()
      await page.waitForURL(/\/publication\/\d+$/)
      await gotoPublicationsList(page)
    }

    // Click the edit button (pencil icon) on the archive card
    const pubCard = page.locator('.archive-card').filter({ hasText: PUB_TITLE })
    await pubCard.locator('button[title="编辑属性"]').click()
    const editDialog = page.getByRole('dialog', { name: '编辑族谱信息' })
    await expect(editDialog).toBeVisible()
    await expect(editDialog.getByRole('heading', { name: '编辑族谱信息' })).toBeVisible()

    // Edit the title
    const titleInput = editDialog.locator('#edit-pub-title')
    await titleInput.fill(PUB_EDITED_TITLE)

    // Save
    await editDialog.getByRole('button', { name: '保存修改', exact: true }).click()

    // Dialog should close and list refreshes
    await expect(editDialog).not.toBeVisible()
    await expect(page.locator('.archive-title').filter({ hasText: PUB_EDITED_TITLE })).toBeVisible()
  })

  test('should open workbench for a publication', async ({ page }) => {
    await gotoPublicationsList(page)
    await expect(page.locator('.archive-card').first()).toBeVisible()

    // Find the publication card and click it
    const pubCard = page.locator('.archive-card').filter({ hasText: PUB_EDITED_TITLE })
    const exists = await pubCard.count()

    // Use whichever title exists
    const targetCard = exists > 0
      ? pubCard
      : page.locator('.archive-card').filter({ hasText: PUB_TITLE })

    if (await targetCard.count() === 0) {
      test.skip('No test publication found — create one manually first')
      return
    }

    // Click the card body (not the action buttons) to open workbench
    await targetCard.click()
    await page.waitForURL(/\/publication\/\d+$/)
    await expect(page.locator('.app-shell')).toBeVisible()
  })

  test('should delete a publication', async ({ page }) => {
    await gotoPublicationsList(page)
    await expect(page.locator('.archive-card').first()).toBeVisible()

    // Find the publication card
    const pubCard = page.locator('.archive-card').filter({ hasText: PUB_EDITED_TITLE })
    const exists = await pubCard.count()

    const targetCard = exists > 0
      ? pubCard
      : page.locator('.archive-card').filter({ hasText: PUB_TITLE })

    if (await targetCard.count() === 0) {
      test.skip('No test publication found to delete')
      return
    }

    // Click delete button
    await targetCard.locator('button[title="删除族谱"]').click()
    const deleteDialog = page.getByRole('alertdialog', { name: '确认删除族谱' })
    await expect(deleteDialog).toBeVisible()

    // Confirm deletion
    await deleteDialog.locator('button[data-role="confirm"]').click()

    // Wait for card to disappear
    await expect(targetCard).not.toBeVisible()
  })
})
