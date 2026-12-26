import { test, expect, type Page } from '@playwright/test'
import { loginPage, TEST_PASSWORD, TEST_USERNAME } from '../helpers/auth'
import { gotoPublicationsList, publicationsSelectors } from '../pages/publications.page'
import { workbenchSelectors } from '../pages/workbench.page'

const PUB_TITLE = 'E2E 测试族谱'
const PUB_SUBTITLE = '丙午年自动化测试版'
const PUB_EDITED_TITLE = 'E2E 测试族谱 - 已编辑'

async function createPublication(page: Page) {
  const ui = await gotoPublicationsList(page)
  await ui.createButton.click()
  await ui.createTitleInput.fill(PUB_TITLE)
  await ui.createSubtitleInput.fill(PUB_SUBTITLE)
  await ui.createSubmitButton.click()
  await page.waitForURL(/\/publication\/\d+$/)
  return ui
}

test.describe('Publication CRUD', () => {
  test.describe.configure({ mode: 'serial' })
  test.beforeEach(async ({ page }) => {
    // Dismiss the onboarding overlay.
    await page.addInitScript(() => {
      try { localStorage.setItem('genealogy_onboarding_done', '1') } catch {}
    })

    await loginPage(page, TEST_USERNAME, TEST_PASSWORD)
  })

  test('should create a new publication and redirect to workbench', async ({ page }) => {
    const ui = await gotoPublicationsList(page)

    // Click "新建族谱" button
    await ui.createButton.click()
    await expect(ui.createDialog).toBeVisible()
    await expect(ui.createDialogHeading).toBeVisible()

    // Fill in title and subtitle
    await ui.createTitleInput.fill(PUB_TITLE)
    await ui.createSubtitleInput.fill(PUB_SUBTITLE)

    // Click "立即创建"
    await ui.createSubmitButton.click()

    // Should redirect to workbench
    await page.waitForURL(/\/publication\/\d+$/)
    await expect(workbenchSelectors(page).shell).toBeVisible()
  })

  test('should show created publication in the list', async ({ page }) => {
    // First, ensure we have a publication to see
    let ui = await gotoPublicationsList(page)

    // Check if our test publication exists, create it if not
    if (await ui.title(PUB_TITLE).count() === 0) {
      await createPublication(page)
      ui = await gotoPublicationsList(page)
    }

    // Should see the publication in the list
    await expect(ui.title(PUB_TITLE)).toBeVisible()
  })

  test('should edit publication metadata', async ({ page }) => {
    let ui = await gotoPublicationsList(page)

    // Create publication if needed
    if (await ui.title(PUB_TITLE).count() === 0) {
      await createPublication(page)
      ui = await gotoPublicationsList(page)
    }

    // Open the card's more-actions dropdown menu and click 编辑属性
    const pubCard = ui.card(PUB_TITLE)
    await ui.moreTrigger(pubCard).click()
    await ui.menuItem('编辑属性').click()
    await expect(ui.editDialog).toBeVisible()
    await expect(ui.editDialogHeading).toBeVisible()

    // Edit the title
    await ui.editTitleInput.fill(PUB_EDITED_TITLE)

    // Save
    await ui.editSubmitButton.click()

    // Dialog should close and list refreshes
    await expect(ui.editDialog).not.toBeVisible()
    await expect(ui.title(PUB_EDITED_TITLE)).toBeVisible()
  })

  test('should open workbench for a publication', async ({ page }) => {
    const ui = await gotoPublicationsList(page)
    await expect(ui.archiveCards.first()).toBeVisible()

    // Find the publication card
    const editedCard = ui.card(PUB_EDITED_TITLE)
    const targetCard = (await editedCard.count()) > 0 ? editedCard : ui.card(PUB_TITLE)

    if (await targetCard.count() === 0) {
      test.skip(true, 'No test publication found — create one manually first')
      return
    }

    // Click the card body (not the action buttons) to open workbench
    await targetCard.click()
    await page.waitForURL(/\/publication\/\d+$/)
    await expect(workbenchSelectors(page).shell).toBeVisible()
  })

  test('should delete a publication', async ({ page }) => {
    const ui = await gotoPublicationsList(page)
    await expect(ui.archiveCards.first()).toBeVisible()

    // Find the publication card
    const editedCard = ui.card(PUB_EDITED_TITLE)
    const targetCard = (await editedCard.count()) > 0 ? editedCard : ui.card(PUB_TITLE)

    if (await targetCard.count() === 0) {
      test.skip(true, 'No test publication found to delete')
      return
    }

    // Open the card's more-actions dropdown menu and click 删除族谱
    const beforeCount = await ui.archiveCards.filter({ hasText: (await editedCard.count()) > 0 ? PUB_EDITED_TITLE : PUB_TITLE }).count()
    await ui.moreTrigger(targetCard).click()
    await ui.menuItem('删除族谱').click()
    await expect(ui.deleteDialog).toBeVisible()

    // Confirm deletion
    await ui.deleteConfirmButton.click()

    // Wait for card count to decrease
    await expect(
      ui.archiveCards.filter({ hasText: (await editedCard.count()) > 0 ? PUB_EDITED_TITLE : PUB_TITLE }),
    ).toHaveCount(beforeCount - 1)
  })
})
