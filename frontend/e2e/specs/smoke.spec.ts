import { test, expect, type Page } from '@playwright/test'
import { defaultSettings } from '../../src/data/sampleFamily'
import { authenticatedRequest, loginPage, TEST_PASSWORD, TEST_USERNAME } from '../helpers/auth'
import { gotoPublicationsList } from '../pages/publications.page'
import { settingsSelectors } from '../pages/settings.page'
import { workbenchSelectors } from '../pages/workbench.page'

// 排版设置必须通过前端 validateSettings：直接复用应用默认值，避免 e2e 里再抄一份会漂移的常量。
const DEF_SETTINGS = { ...defaultSettings, showPhoto: false }

async function expectNoLoginRedirect(page: Page) {
  await expect(page).not.toHaveURL(/\/login/)
}

test('key desktop pages load for a saved publication', async ({ page }) => {
  test.setTimeout(60_000)
  await page.addInitScript(() => {
    try {
      localStorage.setItem('genealogy_onboarding_done', '1')
    } catch {
      // ignore storage failures
    }
  })
  const token = await loginPage(page, TEST_USERNAME, TEST_PASSWORD)
  const title = `E2E 冒烟谱 ${Date.now().toString(36)}`
  const createResp = await authenticatedRequest(page.request, token, '/api/publications', {
    method: 'POST',
    data: {
      title,
      subtitle: '关键页面冒烟',
      publication: {
        title,
        subtitle: '关键页面冒烟',
        focusFamilyId: 'f_smoke',
        people: {
          p_smoke_a: { id: 'p_smoke_a', name: '冒烟始祖', gender: 'male', note: '冒烟测试' },
          p_smoke_b: { id: 'p_smoke_b', name: '冒烟子辈', gender: 'male' },
        },
        families: { f_smoke: { id: 'f_smoke', adults: ['p_smoke_a'], children: ['p_smoke_b'] } },
      },
      settings: DEF_SETTINGS,
    },
  })
  expect(createResp.ok(), await createResp.text()).toBe(true)
  const publicationId = (await createResp.json()).data.id as number

  try {
    await page.goto('/dashboard')
    await expect(workbenchSelectors(page).shell.or(page.locator('main'))).toBeVisible()
    await expectNoLoginRedirect(page)

    await gotoPublicationsList(page)
    await expectNoLoginRedirect(page)

    await page.goto(`/publication/${publicationId}`)
    await expect(workbenchSelectors(page).shell).toBeVisible()
    await expect(workbenchSelectors(page).visiblePersonCards.first()).toBeVisible({ timeout: 15_000 })

    await page.goto(`/publication/${publicationId}/stats`)
    await expect(page.locator('main')).toBeVisible()
    await expectNoLoginRedirect(page)

    await page.goto(`/publication/${publicationId}/activity`)
    await expect(page.locator('main')).toBeVisible()
    await expectNoLoginRedirect(page)

    await page.goto(`/publication/${publicationId}/timeline`)
    await expect(page.locator('main')).toBeVisible()
    await expectNoLoginRedirect(page)

    await page.goto(`/book-editor/publication/${publicationId}`)
    await expect(page.getByRole('tab', { name: '文稿预览' })).toBeVisible()
    await expect(page.getByTestId('book-draft-preview')).toBeVisible({ timeout: 15_000 })
    await page.getByRole('tab', { name: '现代谱书' }).click()
    // 谱书正文渲染在 srcdoc iframe 里，标题必须在预览文档内断言。
    const previewFrame = page.frameLocator('[data-testid="modern-preview-frame"]')
    await expect(previewFrame.getByRole('heading', { name: title })).toBeVisible({ timeout: 15_000 })
    await expect(page.getByTestId('print-modern')).toBeVisible()

    await page.goto('/dashboard/settings')
    await expect(settingsSelectors(page).title).toBeVisible()
    await expect(settingsSelectors(page).profileTab).toBeVisible()
  } finally {
    await authenticatedRequest(page.request, token, `/api/publications/${publicationId}`, {
      method: 'DELETE',
    }).catch(() => undefined)
  }
})
