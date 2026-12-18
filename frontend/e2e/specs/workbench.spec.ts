import { test, expect, type Page } from '@playwright/test'
import { authenticatedRequest, loginPage, loginViaApi, TEST_PASSWORD, TEST_USERNAME } from '../helpers/auth'
import { openPersonEditor, workbenchSelectors } from '../pages/workbench.page'

const PUB_TITLE = 'E2E 工作台测试谱'
const DEF_SETTINGS = { paper: 'A3', layoutMode: 'modern', cardWidth: 160, generationGap: 100, siblingGap: 40, partnerGap: 20, fontScale: 1, zoom: 1, showCard: true, showDeath: true, showAge: true, showNote: true, showPhoto: true, paddingX: 40, paddingY: 40 }

// A publication with one root person and one family
const PERSON_ID = 'p_root'
const FAMILY_ID = 'f_root'
const ROOT_PERSON_NAME = '始祖公'

const PUB_WITH_PERSON = {
  title: PUB_TITLE,
  subtitle: '工作台测试版',
  focusFamilyId: FAMILY_ID,
  people: {
    [PERSON_ID]: { id: PERSON_ID, name: ROOT_PERSON_NAME, gender: 'male' },
  },
  families: {
    [FAMILY_ID]: { id: FAMILY_ID, adults: [PERSON_ID], children: [] },
  },
}

function isPublicationSaveUrl(url: string, publicationId: number): boolean {
  const base = `/api/publications/${publicationId}`
  return url.endsWith(base) || url.endsWith(`${base}/patch`) || url.includes(`${base}/people/`)
}

function waitForPublicationSave(page: Page, publicationId: number) {
  return page.waitForResponse(
    response => isPublicationSaveUrl(response.url(), publicationId)
      && response.request().method() === 'PUT'
      && response.ok(),
  )
}

test.describe('Workbench / Person Editing', () => {
  let publicationId: number
  let authToken = ''

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      try { localStorage.setItem('genealogy_onboarding_done', '1') } catch {}
    })
    authToken = await loginPage(page, TEST_USERNAME, TEST_PASSWORD)
  })

  test.beforeAll(async ({ request }) => {
    // Create a test publication with a root person
    const token = await loginViaApi(request, TEST_USERNAME, TEST_PASSWORD)
    const resp = await authenticatedRequest(request, token, '/api/publications', {
      method: 'POST',
      data: {
        title: PUB_TITLE,
        subtitle: '工作台测试版',
        publication: PUB_WITH_PERSON,
        settings: DEF_SETTINGS,
      },
    })
    const body = await resp.json()
    publicationId = body.data.id
  })

  test.afterAll(async ({ request }) => {
    // Cleanup: delete the test publication
    if (publicationId) {
      const token = await loginViaApi(request, TEST_USERNAME, TEST_PASSWORD)
      await authenticatedRequest(request, token, `/api/publications/${publicationId}`, { method: 'DELETE' }).catch(() => {})
    }
  })

  test('should open workbench and see person card on canvas', async ({ page }) => {
    await page.goto(`/publication/${publicationId}`)
    const ui = workbenchSelectors(page)
    await expect(ui.shell).toBeVisible()

    // The person card should be rendered in the SVG/canvas viewport
    await expect(ui.visiblePersonCards.first()).toBeVisible({ timeout: 15000 })
  })

  test('should click person card and open editor panel', async ({ page }) => {
    await page.goto(`/publication/${publicationId}`)
    const ui = workbenchSelectors(page)
    await expect(ui.shell).toBeVisible()
    const opened = await openPersonEditor(page)
    await expect(opened.editor).toBeVisible()
  })

  test('should edit person name and see change reflected', async ({ page }) => {
    await page.goto(`/publication/${publicationId}`)
    const ui = workbenchSelectors(page)
    await expect(ui.shell).toBeVisible()
    const opened = await openPersonEditor(page)

    // Edit the name in the editor
    await expect(opened.editorNameInput).toBeVisible()
    await opened.editorNameInput.fill('始祖公-已编辑')

    // Close editor and wait for atomic person save to persist
    const firstSave = waitForPublicationSave(page, publicationId)
    await opened.editorCompleteButton.click()
    await expect(opened.editor).not.toBeVisible()
    await firstSave

    // Verify the name is reflected in the person card on canvas
    await expect(ui.visiblePersonCardName('始祖公-已编辑')).toBeVisible({ timeout: 5000 })

    // Restore original name for subsequent tests
    const reopened = await openPersonEditor(page)
    await reopened.editorNameInput.fill(ROOT_PERSON_NAME)
    const restoreSave = waitForPublicationSave(page, publicationId)
    await reopened.editorCompleteButton.click()
    await restoreSave
  })

  test('should add a spouse and verify spouse appears', async ({ page }) => {
    await page.goto(`/publication/${publicationId}`)
    const ui = workbenchSelectors(page)
    await expect(ui.shell).toBeVisible()
    // Open editor for the root person
    const opened = await openPersonEditor(page)

    // Click "+ 添加配偶" button
    await expect(opened.editorAddSpouseButton).toBeVisible()
    await opened.editorAddSpouseButton.click()

    // Selection moves to the new spouse, and the original person appears as the spouse chip.
    await expect(opened.editorNameInput).toHaveValue('待命名配偶', { timeout: 5000 })
    await expect(opened.editorButton(/始祖公/)).toBeVisible({ timeout: 5000 })

    // Close editor
    const savePromise = waitForPublicationSave(page, publicationId)
    await opened.editorCompleteButton.click()
    await savePromise
  })

  test('should add a child and verify child appears in the list', async ({ page }) => {
    await page.goto(`/publication/${publicationId}`)
    const ui = workbenchSelectors(page)
    await expect(ui.shell).toBeVisible()
    // Open editor for the root person
    const opened = await openPersonEditor(page)

    // Click "+ 添子" button to add a male child
    await expect(opened.editorAddChildButton).toBeVisible()
    await opened.editorAddChildButton.click()

    // Adding a child selects it in the editor so it can be named immediately.
    await expect(opened.editorNameInput).toHaveValue('待命名儿子', { timeout: 5000 })

    // Close editor
    const savePromise = waitForPublicationSave(page, publicationId)
    await opened.editorCompleteButton.click()
    await savePromise
  })

  test('should delete a person with confirmation dialog', async ({ page }) => {
    // Create a separate publication for deletion test to avoid side effects
    const resp = await authenticatedRequest(page.request, authToken, '/api/publications', {
      method: 'POST',
      data: {
        title: 'E2E 删除测试谱',
        subtitle: '删除测试',
        publication: {
          title: 'E2E 删除测试谱',
          subtitle: '删除测试',
          focusFamilyId: 'f_del',
          people: {
            p_del: { id: 'p_del', name: '待删人物', gender: 'male' },
            p_keep: { id: 'p_keep', name: '保留人物', gender: 'female' },
          },
          families: {
            f_del: { id: 'f_del', adults: ['p_del', 'p_keep'], children: [] },
          },
        },
        settings: DEF_SETTINGS,
      },
    })
    const body = await resp.json()
    const deletePubId = body.data.id

    try {
      await page.goto(`/publication/${deletePubId}`)
      const ui = workbenchSelectors(page)
      await expect(ui.shell).toBeVisible()
      // Open editor
      const opened = await openPersonEditor(page)

      // Click "删除此人" button
      await expect(opened.editorDeletePersonButton).toBeVisible()
      await opened.editorDeletePersonButton.click()

      // Confirm dialog should appear
      await expect(opened.confirmOverlay).toBeVisible({ timeout: 5000 })
      await expect(opened.confirmDialog).toBeVisible()

      // Confirm the deletion
      await opened.confirmButton.click()

      // The editor stays open on the next valid selection after deletion.
      await expect(opened.editorNameInput).toHaveValue('保留人物', { timeout: 5000 })
      await expect(opened.personCardById('p_del')).not.toBeVisible()
    } finally {
      await authenticatedRequest(page.request, authToken, `/api/publications/${deletePubId}`, { method: 'DELETE' }).catch(() => {})
    }
  })
})
