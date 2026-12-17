import type { Page } from '@playwright/test'

export function dashboardSelectors(page: Page) {
  return {
    workspaceNav: page.getByRole('navigation', { name: '主工作区导航' }),
    userProfilePill: page.locator('.user-profile-pill'),
    userPopover: page.locator('.user-popover'),
    logoutMenuItem: page.locator('.menu-item.danger'),
    searchInput: page.locator('.search-input'),
    searchDropdown: page.locator('.search-dropdown'),
    searchResults: page.locator('.search-dropdown .result-item'),
  }
}
