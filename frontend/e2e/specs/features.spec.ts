import { test, expect } from '@playwright/test'
import { authenticatedRequest, loginPage, TEST_PASSWORD, TEST_USERNAME } from '../helpers/auth'
import { dashboardSelectors } from '../pages/dashboard.page'
import { gotoPublicationsList } from '../pages/publications.page'
import { shareViewSelectors } from '../pages/share-view.page'

const PUB_TITLE = 'E2E 搜索测试谱'
const BLANK_PUB = { people: {}, families: {}, focusFamilyId: '' }
const DEF_SETTINGS = { paper: 'A3', layoutMode: 'modern', cardWidth: 160, generationGap: 100, siblingGap: 40, partnerGap: 20, fontScale: 1, zoom: 1, showCard: true, showDeath: true, showAge: true, showNote: true, showPhoto: true, paddingX: 40, paddingY: 40 }
let authToken = ''

test.describe('Search & Share', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      try { localStorage.setItem('genealogy_onboarding_done', '1') } catch {}
    })
    authToken = await loginPage(page, TEST_USERNAME, TEST_PASSWORD)
  })

  test('should find publication via global search', async ({ page }) => {
    // Create a publication via API
    const resp = await authenticatedRequest(page.request, authToken, '/api/publications', {
      method: 'POST',
      data: { title: PUB_TITLE, subtitle: '搜索测试', publication: { ...BLANK_PUB, title: PUB_TITLE }, settings: DEF_SETTINGS },
    })
    const { id } = (await resp.json()).data

    try {
      // Open global command palette via Ctrl+K
      const ui = dashboardSelectors(page)
      await page.keyboard.press('Control+k')
      await expect(ui.searchDropdown).toBeVisible({ timeout: 5000 })
      await expect(ui.searchInput).toBeVisible()
      await ui.searchInput.fill(PUB_TITLE)

      // Should find the publication in command palette results
      await expect(ui.searchResults.filter({ hasText: PUB_TITLE }).first()).toBeVisible({ timeout: 8000 })
    } finally {
      await authenticatedRequest(page.request, authToken, `/api/publications/${id}`, { method: 'DELETE' }).catch(() => {})
    }
  })

  test('should create a share link and access shared publication', async ({ page }) => {
    // Create a publication via API for sharing
    const resp = await authenticatedRequest(page.request, authToken, '/api/publications', {
      method: 'POST',
      data: { title: 'E2E 分享测试谱', subtitle: '分享测试', publication: { ...BLANK_PUB, title: 'E2E 分享测试谱' }, settings: DEF_SETTINGS },
    })
    const { id } = (await resp.json()).data

    try {
      // Navigate to publications list
      const ui = await gotoPublicationsList(page)
      const pubCard = ui.card('E2E 分享测试谱')
      await expect(pubCard).toBeVisible()

      // Open share dialog for the publication
      await ui.shareButton(pubCard).click()
      await expect(ui.shareDialog).toBeVisible()
      await expect(ui.shareDialogHeading).toBeVisible()

      // Create a share link
      await ui.shareCreateButton.click()
      await ui.shareConfirmCreateButton.click()

      // The new token card appears with the share URL
      await expect(ui.shareNewTokenNotice).toBeVisible({ timeout: 10000 })
      const shareUrl = (await ui.shareUrlCode.textContent())?.trim() || ''
      expect(shareUrl).toContain('/share/')

      // Close the share dialog
      await ui.shareCloseButton.click()
      await expect(ui.shareDialog).not.toBeVisible()

      // Open the share URL in a new incognito-like context (no auth cookies)
      const cleanContext = await page.context().browser()!.newContext({ storageState: undefined })
      const sharePage = await cleanContext.newPage()
      await sharePage.goto(shareUrl)

      // The share view should load the publication
      const shareUi = shareViewSelectors(sharePage)
      await expect(shareUi.heading('E2E 分享测试谱')).toBeVisible({ timeout: 15000 })
      await expect(shareUi.headerTitle).toContainText('E2E 分享测试谱')

      await cleanContext.close()
    } finally {
      await authenticatedRequest(page.request, authToken, `/api/publications/${id}`, { method: 'DELETE' }).catch(() => {})
    }
  })
})
