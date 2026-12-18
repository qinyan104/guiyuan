import { test, expect, type Page } from '@playwright/test'
import { authenticatedRequest, loginPage, TEST_PASSWORD, TEST_USERNAME } from '../helpers/auth'
import { gotoPublicationsList } from '../pages/publications.page'
import { settingsSelectors } from '../pages/settings.page'
import { workbenchSelectors } from '../pages/workbench.page'

const DEF_SETTINGS = {
  paper: 'A3',
  layoutMode: 'modern',
  cardWidth: 160,
  generationGap: 100,
  siblingGap: 40,
  partnerGap: 20,
  fontScale: 1,
  zoom: 1,
  showCard: true,
  showDeath: true,
  showAge: true,
  showNote: true,
  showPhoto: false,
  paddingX: 40,
  paddingY: 40,
}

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
    await expect(page.getByRole('heading', { name: title })).toBeVisible({ timeout: 15_000 })
    await expect(page.getByTestId('download-word')).toBeVisible()
    await expect(page.getByTestId('download-markdown')).toBeVisible()

    await page.goto('/dashboard/settings')
    await expect(settingsSelectors(page).title).toBeVisible()
    await expect(settingsSelectors(page).profileTab).toBeVisible()
  } finally {
    await authenticatedRequest(page.request, token, `/api/publications/${publicationId}`, {
      method: 'DELETE',
    }).catch(() => undefined)
  }
})
