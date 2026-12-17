import { test, expect } from '@playwright/test'
import { authenticatedRequest, loginPage, TEST_PASSWORD, TEST_USERNAME } from '../helpers/auth'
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
      // Global search is in the top action bar
      const searchInput = page.locator('.search-input')
      await expect(searchInput).toBeVisible()
      await searchInput.fill(PUB_TITLE)

      // Wait for debounced search results (300ms debounce + network)
      await expect(page.locator('.search-dropdown')).toBeVisible({ timeout: 8000 })

      // Should find the publication in results
      await expect(page.locator('.search-dropdown .result-item').filter({ hasText: PUB_TITLE })).toBeVisible()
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
      await page.goto('/dashboard/publications')
      await expect(page.getByRole('heading', { name: '我的族谱', exact: true })).toBeVisible()

      // Open share dialog for the publication
      const pubCard = page.locator('.archive-card').filter({ hasText: 'E2E 分享测试谱' })
      await expect(pubCard).toBeVisible()
      await pubCard.locator('button[title="分享链接"]').click()
      const shareDialog = page.getByRole('dialog', { name: '分享链接管理' })
      await expect(shareDialog).toBeVisible()
      await expect(shareDialog.getByText('分享链接管理')).toBeVisible()

      // Create a share link
      await shareDialog.getByRole('button', { name: '创建链接' }).click()
      await shareDialog.getByRole('button', { name: '确认创建' }).click()

      // The new token card appears with the share URL
      await expect(shareDialog.getByText('此链接仅完整显示一次，请立即复制保存。')).toBeVisible({ timeout: 10000 })
      const shareUrl = (await shareDialog.locator('code').textContent())?.trim() || ''
      expect(shareUrl).toContain('/share/')

      // Close the share dialog
      await shareDialog.getByRole('button', { name: '关闭', exact: true }).click()
      await expect(shareDialog).not.toBeVisible()

      // Open the share URL in a new incognito-like context (no auth cookies)
      const cleanContext = await page.context().browser()!.newContext({ storageState: undefined })
      const sharePage = await cleanContext.newPage()
      await sharePage.goto(shareUrl)

      // The share view should load the publication
      await expect(sharePage.getByRole('heading', { name: 'E2E 分享测试谱', exact: true })).toBeVisible({ timeout: 15000 })
      await expect(sharePage.locator('header h1')).toContainText('E2E 分享测试谱')

      await cleanContext.close()
    } finally {
      await authenticatedRequest(page.request, authToken, `/api/publications/${id}`, { method: 'DELETE' }).catch(() => {})
    }
  })
})
