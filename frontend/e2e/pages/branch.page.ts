import { expect, type Locator, type Page } from '@playwright/test'
import { openPersonEditor, workbenchSelectors } from './workbench.page'

export function branchSyncSelectors(page: Page) {
  const section = page.locator('h4', { hasText: '支谱归宗同步' }).locator('xpath=ancestor::section[1]')
  const reviewTab = section.getByRole('tab', { name: '验收申请' })
  const submitTab = section.getByRole('tab', { name: '提交修订' })
  const masterSelect = section.getByRole('button', { name: '选择要验收的总谱' })
  return {
    section,
    submitTab,
    reviewTab,
    summaryInput: section.locator('textarea'),
    submitButton: section.getByRole('button', { name: '提交归宗同步' }),
    mountSourceNotice: section.getByText(/当前支谱挂载在总谱/),
    masterSelect,
    masterOption: (title: string) => page.getByRole('option', { name: title, exact: true }),
    requestItem: (summary: string) => section.locator('li').filter({ hasText: summary }).first(),
    acceptButton: (item: Locator) => item.getByRole('button', { name: '采纳并写回' }),
    forceButton: (item: Locator) => item.getByRole('button', { name: '强制覆盖' }),
    rejectButton: (item: Locator) => item.getByRole('button', { name: '驳回' }),
  }
}

export async function openBranchSyncPanel(page: Page, publicationId: number) {
  await page.goto(`/publication/${publicationId}`)
  const ui = workbenchSelectors(page)
  await expect(ui.shell).toBeVisible()
  await openPersonEditor(page)
  const panel = branchSyncSelectors(page)
  await expect(panel.section).toBeVisible()
  return panel
}

export async function openReviewRequests(page: Page, publicationId: number, masterTitle: string) {
  const panel = await openBranchSyncPanel(page, publicationId)
  await panel.reviewTab.click()
  await panel.masterSelect.click()
  await panel.masterOption(masterTitle).click()
  return panel
}
