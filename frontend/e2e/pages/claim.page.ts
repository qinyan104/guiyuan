import { expect, type Locator, type Page } from '@playwright/test'

export function claimSelectors(page: Page) {
  const redeemInput = page.getByPlaceholder('输入 8 位人物认领码')
  const confirmSubmitDialog = page.getByRole('alertdialog', { name: '确认提交修改' })
  return {
    redeemToggle: page.getByRole('button', { name: '输入认领码' }),
    redeemInput,
    redeemConfirm: page.getByRole('button', { name: '确认认领' }),
    redeemSuccess: page.getByText(/已成功认领/),
    feedbackAlert: page.getByRole('alert'),
    profileNoteInput: page.locator('#profile-note'),
    submitProfileButton: page.getByRole('button', { name: '提交审核' }),
    confirmSubmitDialog,
    confirmSubmitButton: confirmSubmitDialog.getByRole('button', { name: '确认提交' }),
    profileSubmittedBanner: page.getByText('修改已提交，等待管理员审核。'),
    reviewItemRow: (username: string) => page.getByText(`由 ${username} 提交`),
    approveButton: page.getByRole('button', { name: '通过', exact: true }),
    rejectButton: page.getByRole('button', { name: '拒绝', exact: true }),
    approveConfirmDialog: page.getByRole('alertdialog', { name: '确认通过' }),
    rejectDialog: page.getByRole('dialog', { name: '填写拒绝原因' }),
    rejectReasonInput: page.getByPlaceholder('请说明拒绝理由，将反馈给提交人...'),
  }
}

export async function expandReviewItem(page: Page, username: string): Promise<Locator> {
  const ui = claimSelectors(page)
  const row = ui.reviewItemRow(username)
  await expect(row).toBeVisible()
  await row.click()
  return row
}

export async function redeemClaimCodeViaList(page: Page, code: string): Promise<void> {
  const ui = claimSelectors(page)
  await ui.redeemToggle.click()
  await expect(ui.redeemInput).toBeVisible()
  await ui.redeemInput.fill(code)
  await ui.redeemConfirm.click()
  await expect(ui.redeemSuccess).toBeVisible()
}
