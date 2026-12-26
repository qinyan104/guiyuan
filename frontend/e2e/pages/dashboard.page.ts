import type { Page } from '@playwright/test'

export function dashboardSelectors(page: Page) {
  return {
    workspaceNav: page.getByRole('navigation', { name: '主工作区' }),
    userProfilePill: page.locator('.user-profile-pill'),
    userPopover: page.locator('.user-popover'),
    logoutMenuItem: page.locator('.menu-item.danger'),
    searchInput: page.locator('.command-input'),
    searchDropdown: page.getByRole('dialog', { name: '全局指令面板' }),
    searchResults: page.locator('.command-item'),
  }
}
