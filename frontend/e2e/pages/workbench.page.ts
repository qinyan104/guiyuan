import { expect, type Page } from '@playwright/test'

export function workbenchSelectors(page: Page) {
  const editor = page.getByRole('dialog', { name: '编辑人物' })
  const confirmDialog = page.locator('.confirm-dialog')
  const gedcomDialog = page.getByRole('dialog', { name: '导入 GEDCOM 文件' })
  const gedcomPersonCountLabel = gedcomDialog.getByText('个人物', { exact: true })
  return {
    shell: page.locator('.app-shell'),
    visiblePersonCards: page.locator('.person-card:visible'),
    visiblePersonCardName: (name: string) =>
      page.locator('.person-card__name:visible').filter({ hasText: name }),
    personCardById: (personId: string) => page.locator(`[data-person-id="${personId}"]:visible`),
    editor,
    editorNameInput: page.getByPlaceholder('输入姓名'),
    editorCompleteButton: editor.getByRole('button', { name: '完成', exact: true }),
    editorAddSpouseButton: editor.getByRole('button', { name: /添加配偶/ }),
    editorAddChildButton: editor.getByRole('button', { name: '添子', exact: false }),
    editorDeletePersonButton: editor.getByRole('button', { name: '删除人物' }),
    editorButton: (name: string | RegExp) => editor.getByRole('button', { name }),
    confirmOverlay: page.locator('.confirm-overlay'),
    confirmDialog,
    confirmButton: confirmDialog.locator('button[data-role="confirm"]'),
    saveStatus: page.locator('.topbar__status-text'),
    importMenuTrigger: page.locator('.dropdown-trigger').filter({ hasText: '导入' }),
    importGedcomButton: page.getByRole('button', { name: '导入 GEDCOM', exact: true }),
    gedcomDialog,
    gedcomFileInput: gedcomDialog.locator('input[type="file"]'),
    gedcomMergeRadio: gedcomDialog.locator('input[value="merge"]'),
    gedcomStartButton: gedcomDialog.getByRole('button', { name: '开始导入' }),
    gedcomSuccessText: gedcomDialog.getByText('导入成功', { exact: true }),
    gedcomPersonCountLabel,
    gedcomPersonCount: gedcomPersonCountLabel.locator('xpath=preceding-sibling::span[1]'),
    gedcomViewButton: gedcomDialog.getByRole('button', { name: '查看族谱' }),
  }
}

export async function clickVisiblePersonCard(page: Page) {
  await expect(async () => {
    const cards = page.locator('.person-card:visible')
    if (await cards.count() === 0) {
      throw new Error('No visible person card')
    }
    const box = await cards.first().boundingBox()
    if (!box || box.width < 1 || box.height < 1) {
      throw new Error('Visible person card has no bounding box')
    }
    // Canvas mode renders the selected card as a pointer-events-none overlay, so
    // click its screen position through the viewport hit-testing path.
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  }).toPass({ timeout: 15_000 })
}

export async function openPersonEditor(page: Page) {
  const ui = workbenchSelectors(page)
  if (await ui.editor.isVisible().catch(() => false)) {
    return ui
  }
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await clickVisiblePersonCard(page)
    try {
      await ui.editor.waitFor({ state: 'visible', timeout: 2500 })
      return ui
    } catch {
      // The canvas renderer may swap between SVG preview and canvas after a click;
      // the toolbar edit button opens the currently selected person reliably.
      const editButton = page.getByRole('button', { name: '编辑', exact: true }).first()
      if (await editButton.isVisible().catch(() => false)) {
        await editButton.click()
        try {
          await ui.editor.waitFor({ state: 'visible', timeout: 2500 })
          return ui
        } catch {
          // Try selecting the card again.
        }
      }
    }
  }
  await expect(ui.editor).toBeVisible({ timeout: 5000 })
  return ui
}
