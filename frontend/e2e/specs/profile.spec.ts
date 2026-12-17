import { test, expect } from '@playwright/test'
import { authenticatedRequest, ensureTestUser, loginPage, loginViaApi } from '../helpers/auth'

const ADMIN_USER = 'root'
const ADMIN_PASS = '123456'
const NEW_NAME = 'E2E 测试姓名'
const PROFILE_USER = 'e2e_profile'
const PROFILE_PASS = 'E2e_Profile_123'
const NEW_PASSWORD = 'E2e_Profile_456'

test.describe('Profile / Settings', () => {
  test.beforeAll(async ({ request }) => {
    await ensureTestUser(request, PROFILE_USER, PROFILE_PASS)
  })

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      try { localStorage.setItem('genealogy_onboarding_done', '1') } catch {}
    })
    await loginPage(page, ADMIN_USER, ADMIN_PASS)
  })

  test('should navigate to settings page', async ({ page }) => {
    await page.goto('/dashboard/settings')

    await expect(page.getByText('账户设置')).toBeVisible()
    await expect(page.getByText('管理个人资料、登录密码与系统数据维护。')).toBeVisible()

    await expect(page.getByRole('tab', { name: '个人资料' })).toBeVisible()
    await expect(page.getByRole('tab', { name: '登录密码' })).toBeVisible()
  })

  test('should save an account nickname when no person is linked', async ({ page }) => {
    await page.goto('/dashboard/settings')
    await expect(page.getByText('账户设置')).toBeVisible()

    const nameInput = page.locator('#settings-profile-name')
    await expect(nameInput).toBeVisible()

    await expect(nameInput).not.toHaveValue('')
    const originalName = await nameInput.inputValue()
    const nextName = originalName === NEW_NAME ? `${NEW_NAME}更新` : NEW_NAME
    await nameInput.fill(nextName)

    const nameBlock = nameInput.locator('xpath=ancestor::div[contains(@class,"flex-col")][1]')
    await nameBlock.getByRole('button', { name: /保存(昵称|姓名)/ }).click()

    await expect(nameBlock.getByText('已保存')).toBeVisible()
    await page.reload()
    await expect(nameInput).toHaveValue(nextName)
    await nameInput.fill(originalName)
    await nameBlock.getByRole('button', { name: /保存(昵称|姓名)/ }).click()
    await expect(nameBlock.getByText('已保存')).toBeVisible()
  })

  test('should change password and verify login with new password', async ({ page }) => {
    await loginPage(page, PROFILE_USER, PROFILE_PASS)
    let passwordChanged = false

    try {
      await page.goto('/dashboard/settings')
      await expect(page.getByText('账户设置')).toBeVisible()

      await page.getByRole('tab', { name: '登录密码' }).click()
      const oldPasswordInput = page.locator('#settings-old-pwd')
      await expect(oldPasswordInput).toBeVisible()

      // Fill in password change form
      await oldPasswordInput.fill(PROFILE_PASS)
      await page.locator('#settings-new-pwd').fill(NEW_PASSWORD)
      await page.locator('#settings-confirm-pwd').fill(NEW_PASSWORD)

      // Click "更新密码" button
      await page.getByRole('button', { name: '更新密码' }).click()

      // Should see success message "密码已更新"
      await expect(page.getByText('密码已更新')).toBeVisible({ timeout: 5000 })
      passwordChanged = true

      // Verify the newly issued password can authenticate without disturbing
      // the browser session needed to restore this disposable test account.
      const refreshedToken = await loginViaApi(page.request, PROFILE_USER, NEW_PASSWORD)
      expect(refreshedToken).toBeTruthy()
    } finally {
      if (passwordChanged) {
        // Password changes revoke old access tokens, so cleanup needs a fresh login.
        const restoreToken = await loginViaApi(page.request, PROFILE_USER, NEW_PASSWORD)
        const restoreResponse = await authenticatedRequest(page.request, restoreToken, '/api/user/password', {
          method: 'PUT',
          data: { oldPassword: NEW_PASSWORD, newPassword: PROFILE_PASS },
        })
        expect(restoreResponse.ok()).toBeTruthy()
      }
    }
  })

  test('should show error when password fields do not match', async ({ page }) => {
    await page.goto('/dashboard/settings')
    await expect(page.getByText('账户设置')).toBeVisible()

    await page.getByRole('tab', { name: '登录密码' }).click()

    // Fill mismatched passwords
    await page.locator('#settings-old-pwd').fill(ADMIN_PASS)
    await page.locator('#settings-new-pwd').fill('E2e_Mismatch_1')
    await page.locator('#settings-confirm-pwd').fill('E2e_Mismatch_2')

    await page.getByRole('button', { name: '更新密码' }).click()

    // Should see error message about mismatch
    await expect(page.getByText('两次输入不一致')).toBeVisible({ timeout: 5000 })
  })
})
