import type { Page } from '@playwright/test'

export function shareViewSelectors(page: Page) {
  return {
    heading: (title: string) => page.getByRole('heading', { name: title, exact: true }),
    headerTitle: page.locator('header h1'),
  }
}
