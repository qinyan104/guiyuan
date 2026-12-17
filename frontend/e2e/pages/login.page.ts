import type { Page } from '@playwright/test'

export function loginSelectors(page: Page) {
  const form = page.locator('form.auth-form')
  return {
    form,
    heading: page.getByText('欢迎回来'),
    usernameInput: form.locator('input[type="text"]'),
    passwordInput: form.locator('input[type="password"]'),
    submitButton: form.locator('button[type="submit"]'),
    errorBanner: page.locator('.error-banner'),
  }
}
