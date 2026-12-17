import { test, expect, type Page } from '@playwright/test'
import { authenticatedRequest, loginPage, loginViaApi, TEST_PASSWORD, TEST_USERNAME } from '../helpers/auth'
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

async function clickVisiblePersonCard(page: Page) {
  const card = page.locator('.person-card:visible').first()
  await expect(card).toBeVisible({ timeout: 15000 })
  const box = await card.boundingBox()
  if (!box) throw new Error('Visible person card has no bounding box')
  // Canvas mode renders the selected card as a pointer-events-none overlay, so
  // click its screen position through the viewport hit-testing path.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
}

async function openPersonEditor(page: Page) {
  const editor = page.getByRole('dialog', { name: '编辑人物' })
  // The workbench selects the focus person during load. Depending on the
  // route/bootstrap timing, the drawer may already be open or one click may
  // select/open it. Keep the helper aligned with both valid UI states.
  if (!(await editor.isVisible().catch(() => false))) {
    await clickVisiblePersonCard(page)
  }
  if (!(await editor.isVisible().catch(() => false))) {
    await clickVisiblePersonCard(page)
  }
  await expect(editor).toBeVisible({ timeout: 5000 })
  return { editor }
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
    await expect(page.locator('.app-shell')).toBeVisible()

    // The person card should be rendered in the SVG/canvas viewport
    await expect(page.locator('.person-card:visible').first()).toBeVisible({ timeout: 15000 })
  })

  test('should click person card and open editor panel', async ({ page }) => {
    await page.goto(`/publication/${publicationId}`)
    await expect(page.locator('.app-shell')).toBeVisible()
    await openPersonEditor(page)
    await expect(page.getByRole('dialog', { name: '编辑人物' })).toBeVisible()
  })

  test('should edit person name and see change reflected', async ({ page }) => {
    await page.goto(`/publication/${publicationId}`)
    await expect(page.locator('.app-shell')).toBeVisible()
    await openPersonEditor(page)

    // Edit the name in the editor
    const nameInput = page.getByPlaceholder('输入姓名')
    await expect(nameInput).toBeVisible()
    await nameInput.fill('始祖公-已编辑')

    // Close editor and wait for atomic person save to persist
    const firstSave = waitForPublicationSave(page, publicationId)
    await page.getByRole('dialog', { name: '编辑人物' }).getByRole('button', { name: '完成', exact: true }).click()
    await expect(page.getByRole('dialog', { name: '编辑人物' })).not.toBeVisible()
    await firstSave

    // Verify the name is reflected in the person card on canvas
    await expect(page.locator('.person-card__name:visible').filter({ hasText: '始祖公-已编辑' })).toBeVisible({ timeout: 5000 })

    // Restore original name for subsequent tests
    await openPersonEditor(page)
    await page.getByPlaceholder('输入姓名').fill(ROOT_PERSON_NAME)
    const restoreSave = waitForPublicationSave(page, publicationId)
    await page.getByRole('dialog', { name: '编辑人物' }).getByRole('button', { name: '完成', exact: true }).click()
    await restoreSave
  })

  test('should add a spouse and verify spouse appears', async ({ page }) => {
    await page.goto(`/publication/${publicationId}`)
    await expect(page.locator('.app-shell')).toBeVisible()
    // Open editor for the root person
    await openPersonEditor(page)

    // Click "+ 添加配偶" button
    const dialog = page.getByRole('dialog', { name: '编辑人物' })
    const addSpouseBtn = dialog.getByRole('button', { name: /添加配偶/ })
    await expect(addSpouseBtn).toBeVisible()
    await addSpouseBtn.click()

    // Selection moves to the new spouse, and the original person appears as the spouse chip.
    await expect(page.getByPlaceholder('输入姓名')).toHaveValue('待命名配偶', { timeout: 5000 })
    await expect(dialog.getByRole('button', { name: /始祖公/ })).toBeVisible({ timeout: 5000 })

    // Close editor
    const savePromise = waitForPublicationSave(page, publicationId)
    await dialog.getByRole('button', { name: '完成', exact: true }).click()
    await savePromise
  })

  test('should add a child and verify child appears in the list', async ({ page }) => {
    await page.goto(`/publication/${publicationId}`)
    await expect(page.locator('.app-shell')).toBeVisible()
    // Open editor for the root person
    await openPersonEditor(page)

    // Click "+ 添子" button to add a male child
    const addChildBtn = page.getByRole('button', { name: '添子', exact: false })
    await expect(addChildBtn).toBeVisible()
    await addChildBtn.click()

    // Adding a child selects it in the editor so it can be named immediately.
    await expect(page.getByPlaceholder('输入姓名')).toHaveValue('待命名儿子', { timeout: 5000 })

    // Close editor
    const savePromise = waitForPublicationSave(page, publicationId)
    await page.getByRole('dialog', { name: '编辑人物' }).getByRole('button', { name: '完成', exact: true }).click()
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
      await expect(page.locator('.app-shell')).toBeVisible()
      // Open editor
      await openPersonEditor(page)

      // Click "删除此人" button
      const deleteBtn = page.getByRole('dialog', { name: '编辑人物' }).getByRole('button', { name: '删除人物' })
      await expect(deleteBtn).toBeVisible()
      await deleteBtn.click()

      // Confirm dialog should appear
      await expect(page.locator('.confirm-overlay')).toBeVisible({ timeout: 5000 })
      await expect(page.locator('.confirm-dialog')).toBeVisible()

      // Confirm the deletion
      await page.locator('.confirm-dialog button[data-role="confirm"]').click()

      // The editor stays open on the next valid selection after deletion.
      await expect(page.getByPlaceholder('输入姓名')).toHaveValue('保留人物', { timeout: 5000 })
      await expect(page.locator('[data-person-id="p_del"]:visible')).not.toBeVisible()
    } finally {
      await authenticatedRequest(page.request, authToken, `/api/publications/${deletePubId}`, { method: 'DELETE' }).catch(() => {})
    }
  })
})
