import { test, expect } from '@playwright/test'
import { authenticatedRequest, ensureTestUser, loginPage, loginViaApi } from '../helpers/auth'
import { settingsSelectors } from '../pages/settings.page'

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
    const ui = settingsSelectors(page)

    await expect(ui.title).toBeVisible()
    await expect(ui.description).toBeVisible()

    await expect(ui.profileTab).toBeVisible()
    await expect(ui.securityTab).toBeVisible()
  })

  test('should save an account nickname when no person is linked', async ({ page }) => {
    await page.goto('/dashboard/settings')
    const ui = settingsSelectors(page)
    await expect(ui.title).toBeVisible()

    await expect(ui.nameInput).toBeVisible()
    await expect(ui.nameInput).not.toHaveValue('')
    const originalName = await ui.nameInput.inputValue()
    const nextName = originalName === NEW_NAME ? `${NEW_NAME}更新` : NEW_NAME
    await ui.nameInput.fill(nextName)

    await ui.saveNameButton.click()
    await expect(ui.nameSavedText).toBeVisible()
    await page.reload()
    await expect(ui.nameInput).toHaveValue(nextName)
    await ui.nameInput.fill(originalName)
    await ui.saveNameButton.click()
    await expect(ui.nameSavedText).toBeVisible()
  })

  test('should change password and verify login with new password', async ({ page }) => {
    await loginPage(page, PROFILE_USER, PROFILE_PASS)
    let passwordChanged = false

    try {
      await page.goto('/dashboard/settings')
      const ui = settingsSelectors(page)
      await expect(ui.title).toBeVisible()

      await ui.securityTab.click()
      await expect(ui.oldPasswordInput).toBeVisible()

      // Fill in password change form
      await ui.oldPasswordInput.fill(PROFILE_PASS)
      await ui.newPasswordInput.fill(NEW_PASSWORD)
      await ui.confirmPasswordInput.fill(NEW_PASSWORD)

      // Click "更新密码" button
      await ui.updatePasswordButton.click()

      // Should see success message "密码已更新"
      await expect(ui.passwordUpdatedText).toBeVisible({ timeout: 5000 })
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
    const ui = settingsSelectors(page)
    await expect(ui.title).toBeVisible()

    await ui.securityTab.click()

    // Fill mismatched passwords
    await ui.oldPasswordInput.fill(ADMIN_PASS)
    await ui.newPasswordInput.fill('E2e_Mismatch_1')
    await ui.confirmPasswordInput.fill('E2e_Mismatch_2')

    await ui.updatePasswordButton.click()

    // Should see error message about mismatch
    await expect(ui.passwordMismatchText).toBeVisible({ timeout: 5000 })
  })
})
