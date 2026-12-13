import { test, expect, type APIRequestContext } from '@playwright/test'
import { authenticatedRequest, loginPage, loginViaApi, TEST_PASSWORD } from '../helpers/auth'

const ADMIN_USER = 'root'
const ADMIN_PASS = '123456'
const NEW_USERNAME = 'e2e_admin_test_user'
const NEW_PASSWORD = TEST_PASSWORD
const NEW_NICKNAME = '测试编委'
let authToken = ''

test.describe('Admin User Management', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      try { localStorage.setItem('genealogy_onboarding_done', '1') } catch {}
    })
    authToken = await loginPage(page, ADMIN_USER, ADMIN_PASS)
  })

  /** Helper: clean up the test user via API if it exists */
  async function cleanupTestUser(request: APIRequestContext) {
    const token = await loginViaApi(request, ADMIN_USER, ADMIN_PASS)
    const listResp = await authenticatedRequest(
      request, token, `/api/admin/users?query=${encodeURIComponent(NEW_USERNAME)}&size=100`,
    )
    expect(listResp.ok()).toBeTruthy()
    const listBody = await listResp.json()
    expect(listBody.code).toBe(200)
    const found = listBody.data.items.find((user: { id: number; username: string }) => user.username === NEW_USERNAME)
    if (found) {
      const response = await authenticatedRequest(request, token, `/api/admin/users/${found.id}`, { method: 'DELETE' })
      expect(response.ok()).toBeTruthy()
    }
  }

  test.beforeAll(async ({ request }) => {
    await cleanupTestUser(request)
  })

  test.afterAll(async ({ request }) => {
    await cleanupTestUser(request)
  })

  test('should navigate to admin users page and see user list', async ({ page }) => {
    await page.goto('/dashboard/admin/users')

    // Should see the admin users view
    await expect(page.locator('.admin-users-view-root')).toBeVisible({ timeout: 30_000 })

    // Should see the header with user management title
    await expect(page.getByText('添加编委')).toBeVisible()

    // Should see the data table with at least one row
    await expect(page.locator('.table-card')).toBeVisible({ timeout: 10000 })
    await expect(page.locator('.table-row').first()).toBeVisible()

    // Should see role tabs
    await expect(page.locator('.glass-tab').first()).toBeVisible()
  })

  test('should create a new user and verify it appears in the list', async ({ page }) => {
    await page.goto('/dashboard/admin/users')
    await expect(page.locator('.admin-users-view-root')).toBeVisible()
    await expect(page.locator('.table-card')).toBeVisible({ timeout: 10000 })

    // Click "添加编委" button to open the create form
    await page.locator('button:has-text("添加编委")').click()
    await expect(page.locator('.create-form')).toBeVisible()

    // Fill in the create user form
    const createForm = page.locator('.create-form')
    await createForm.locator('input[placeholder="输入登录账号"]').fill(NEW_USERNAME)
    await createForm.locator('input[placeholder="设置初始密码"]').fill(NEW_PASSWORD)
    await createForm.locator('input[placeholder="选填"]').fill(NEW_NICKNAME)

    // Click "确认创建"
    await createForm.locator('button:has-text("确认创建")').click()

    // The form should close
    await expect(page.locator('.create-form')).not.toBeVisible({ timeout: 5000 })

    // Wait for the table to refresh and verify the new user appears
    await expect(page.locator('.table-row').filter({ hasText: NEW_USERNAME })).toBeVisible({ timeout: 10000 })

    // Verify nickname is also shown
    await expect(page.locator('.table-row').filter({ hasText: NEW_USERNAME }).locator('.unick')).toContainText(NEW_NICKNAME)
  })

  test('should delete a user and verify it is removed', async ({ page }) => {
    // Ensure the test user exists before attempting to delete
    await cleanupTestUser(page.request)
    const created = await authenticatedRequest(page.request, authToken, '/api/admin/users', {
      method: 'POST',
      data: { username: NEW_USERNAME, password: NEW_PASSWORD, nickname: NEW_NICKNAME, role: 'USER' },
    })
    expect(created.ok()).toBeTruthy()

    await page.goto('/dashboard/admin/users')
    await expect(page.locator('.admin-users-view-root')).toBeVisible()
    await expect(page.locator('.table-card')).toBeVisible({ timeout: 10000 })

    // Find the row for our test user
    const userRow = page.locator('.table-row').filter({ hasText: NEW_USERNAME })
    await expect(userRow).toBeVisible({ timeout: 10000 })

    // Click the delete button (icon-btn danger) on that row
    await userRow.locator('button.icon-btn.danger').click()

    // A confirmation dialog should appear
    await expect(page.locator('.confirm-overlay')).toBeVisible({ timeout: 5000 })
    await expect(page.getByText('确认删除编委')).toBeVisible()

    // Click "确认删除"
    await page.locator('.confirm-dialog button[data-role="confirm"]').click()

    // The dialog should close
    await expect(page.locator('.confirm-overlay')).not.toBeVisible({ timeout: 5000 })

    // Verify the user is no longer in the list
    await expect(page.locator('.table-row').filter({ hasText: NEW_USERNAME })).not.toBeVisible({ timeout: 10000 })
  })
})
