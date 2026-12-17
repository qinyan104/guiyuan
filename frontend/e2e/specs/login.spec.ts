import { test, expect } from '@playwright/test'
import { TEST_PASSWORD, TEST_USERNAME } from '../helpers/auth'
import { dashboardSelectors } from '../pages/dashboard.page'
import { loginSelectors } from '../pages/login.page'

// Dismiss the onboarding guide overlay that blocks clicks
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try { localStorage.setItem('genealogy_onboarding_done', '1') } catch {}
  })
})

test.describe('Login Flow', () => {
  test('should show login page and log in with valid credentials', async ({ page }) => {
    await page.goto('/login')

    // Should see login form
    const ui = loginSelectors(page)
    await expect(ui.form).toBeVisible()
    await expect(ui.heading).toBeVisible()

    // Fill credentials and submit
    await ui.usernameInput.fill(TEST_USERNAME)
    await ui.passwordInput.fill(TEST_PASSWORD)
    await ui.submitButton.click()

    // Should redirect to dashboard after login
    await page.waitForURL(/\/$|\/dashboard/)
    await expect(dashboardSelectors(page).workspaceNav).toBeVisible()
  })

  test('should reject invalid credentials', async ({ page }) => {
    await page.goto('/login')
    const ui = loginSelectors(page)
    await expect(ui.form).toBeVisible()

    await ui.usernameInput.fill('wrong_user')
    await ui.passwordInput.fill('wrong_pass')
    await ui.submitButton.click()

    // Should see error message
    await expect(ui.errorBanner).toBeVisible()
    // Should still be on login page
    await expect(page).toHaveURL(/\/login/)
  })

  test('should allow logout from user dropdown', async ({ page }) => {
    // Login first
    await page.goto('/login')
    const loginUi = loginSelectors(page)
    await loginUi.usernameInput.fill(TEST_USERNAME)
    await loginUi.passwordInput.fill(TEST_PASSWORD)
    await loginUi.submitButton.click()
    await page.waitForURL(/\/$|\/dashboard/)

    // Click user dropdown to open
    const dashboardUi = dashboardSelectors(page)
    await dashboardUi.userProfilePill.click()
    await expect(dashboardUi.userPopover).toBeVisible()

    // Click logout
    await dashboardUi.logoutMenuItem.click()

    // Should redirect to login page
    await page.waitForURL(/\/login/)
    await expect(loginUi.form).toBeVisible()
  })

  test('should redirect to login when accessing protected page unauthenticated', async ({ page }) => {
    // Clear any existing auth state — both localStorage and cookies
    await page.goto('/login')
    await page.evaluate(() => localStorage.clear())
    await page.context().clearCookies()

    // Try accessing protected page
    await page.goto('/dashboard/publications')
    await page.waitForURL(/\/login/)
    await expect(loginSelectors(page).form).toBeVisible()
  })
})
