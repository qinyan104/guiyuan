import { readFileSync, writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { defaultSettings } from '../../src/data/sampleFamily'
import { DRAFT_PACKAGE_VERSION } from '../../src/types/family'
import { publicationsSelectors } from '../pages/publications.page'
import { settingsSelectors } from '../pages/settings.page'
import { openPersonEditor, workbenchSelectors } from '../pages/workbench.page'

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const TINY_PNG_DATA_URL = `data:image/png;base64,${TINY_PNG_BASE64}`

interface ErrorRecorder {
  pageErrors: string[]
  consoleErrors: string[]
  failedResponses: string[]
  assertClean: () => void
}

function attachStrictErrorGuards(page: Page): ErrorRecorder {
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  const failedResponses: string[] = []

  page.on('pageerror', err => {
    pageErrors.push(err.stack || err.message || String(err))
  })

  page.on('console', msg => {
    if (msg.type() === 'error') {
      const text = msg.text()
      // Chromium logs a non-runtime notice because frontend/index.html ships frame-ancestors in <meta> CSP.
      if (text.includes("The Content Security Policy directive 'frame-ancestors' is ignored when delivered via a <meta> element.")) {
        return
      }
      consoleErrors.push(text)
    }
  })

  page.on('response', response => {
    if (response.status() >= 400) {
      failedResponses.push(`${response.status()} ${response.request().method()} ${response.url()}`)
    }
  })

  return {
    pageErrors,
    consoleErrors,
    failedResponses,
    assertClean() {
      expect(pageErrors, `Unexpected uncaught pageerror(s):\n${pageErrors.join('\n')}`).toEqual([])
      expect(consoleErrors, `Unexpected console.error(s):\n${consoleErrors.join('\n')}`).toEqual([])
      expect(failedResponses, `Unexpected HTTP >= 400 response(s):\n${failedResponses.join('\n')}`).toEqual([])
    },
  }
}

test.describe('Desktop Offline Mode E2E', () => {
  let guards: ErrorRecorder

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      try {
        localStorage.setItem('genealogy_onboarding_done', '1')
      } catch {
        // Ignore storage errors in restricted contexts.
      }
    })
    guards = attachStrictErrorGuards(page)
  })

  test.afterEach(() => {
    guards.assertClean()
  })

  test('auto-enters publications list without login and hides online-only controls', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveURL(/\/dashboard\/publications$/)

    const ui = publicationsSelectors(page)
    await expect(ui.heading).toBeVisible()
    await expect(ui.loadingText).toBeHidden()
    await expect(ui.archiveCards.first()).toBeVisible()

    // Online-only navigation items and action buttons must not appear in Desktop Offline Mode.
    await expect(page.getByText('输入认领码')).toHaveCount(0)
    await expect(page.getByText('协作者管理')).toHaveCount(0)
    await expect(page.getByRole('button', { name: '用户管理' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: '操作日志' })).toHaveCount(0)
    await expect(page.getByText('分享链接')).toHaveCount(0)

    // Open the card action menu to verify share link entry is hidden there too.
    await ui.moreTrigger(ui.archiveCards.first()).click()
    await expect(page.getByRole('menuitem', { name: /分享链接/ })).toHaveCount(0)
    await page.keyboard.press('Escape')

    // Open the account menu to verify logout is hidden in Desktop Offline Mode.
    await page.getByRole('button', { name: '账户菜单' }).click()
    await expect(page.getByRole('menuitem', { name: /安全退出/ })).toHaveCount(0)
    await page.keyboard.press('Escape')
  })

  test('creates publication, edits person, adds spouse and child, and runs undo/redo', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveURL(/\/dashboard\/publications$/)

    const pubUi = publicationsSelectors(page)
    await expect(pubUi.heading).toBeVisible()
    await expect(pubUi.loadingText).toBeHidden()

    await pubUi.createButton.click()
    await expect(pubUi.createDialog).toBeVisible()
    await pubUi.createTitleInput.fill('林氏家谱离线测试')
    await pubUi.createSubtitleInput.fill('现代离线校验版')
    await pubUi.createSubmitButton.click()

    await expect(page).toHaveURL(/\/publication\/\d+$/)
    const wb = workbenchSelectors(page)
    await expect(wb.shell).toBeVisible()
    await expect(wb.visiblePersonCards.first()).toBeVisible({ timeout: 15_000 })

    // Collaborator button must remain hidden on the workbench header in desktop mode.
    await expect(page.getByRole('button', { name: /协作者/ })).toHaveCount(0)

    // 1. Edit root person name
    const editor = await openPersonEditor(page)
    await editor.editorNameInput.fill('林明远')
    await editor.editorCompleteButton.click()
    await expect(editor.editor).toBeHidden()
    await expect(wb.visiblePersonCardName('林明远')).toBeVisible()

    // 2. Add spouse and rename
    const editorForSpouse = await openPersonEditor(page)
    await expect(editorForSpouse.editorAddSpouseButton).toBeVisible()
    await editorForSpouse.editorAddSpouseButton.click()
    await expect(editorForSpouse.editorNameInput).toHaveValue('待命名配偶')
    await editorForSpouse.editorNameInput.fill('周慧兰')
    await editorForSpouse.editorCompleteButton.click()
    await expect(editorForSpouse.editor).toBeHidden()
    await expect(wb.visiblePersonCardName('周慧兰')).toBeVisible()

    // 3. Add child and rename
    const editorForChild = await openPersonEditor(page)
    await expect(editorForChild.editorAddChildButton).toBeVisible()
    await editorForChild.editorAddChildButton.click()
    await expect(editorForChild.editorNameInput).toHaveValue('待命名儿子')
    await editorForChild.editorNameInput.fill('林致远')
    await editorForChild.editorCompleteButton.click()
    await expect(editorForChild.editor).toBeHidden()
    await expect(wb.visiblePersonCardName('林致远')).toBeVisible()

    // 4. Undo & Redo via canvas toolbar
    const undoBtn = page.getByRole('button', { name: '撤销', exact: true }).first()
    const redoBtn = page.getByRole('button', { name: '重做', exact: true }).first()
    await expect(undoBtn).toBeEnabled()
    await undoBtn.click()
    await expect(wb.visiblePersonCardName('林致远')).toHaveCount(0)

    await expect(redoBtn).toBeEnabled()
    await redoBtn.click()
    await expect(wb.visiblePersonCardName('林致远')).toBeVisible()
  })

  test('imports JSON draft with embedded Base64 PNG avatar cleanly', async ({ page }, testInfo) => {
    await page.goto('/')
    await expect(page).toHaveURL(/\/dashboard\/publications$/)

    const pubUi = publicationsSelectors(page)
    await expect(pubUi.archiveCards.first()).toBeVisible()
    await pubUi.archiveCards.first().click()
    await expect(page).toHaveURL(/\/publication\/\d+$/)

    const wb = workbenchSelectors(page)
    await expect(wb.shell).toBeVisible()
    await expect(wb.visiblePersonCards.first()).toBeVisible({ timeout: 15_000 })

    const draftPath = testInfo.outputPath('desktop-avatar-draft.json')
    const draftPayload = {
      version: DRAFT_PACKAGE_VERSION,
      savedAt: '2026-01-15T08:00:00.000Z',
      publication: {
        title: '陈氏离线导入谱',
        subtitle: '含 Base64 头像验证',
        focusFamilyId: 'f_chen_1',
        people: {
          p_chen_1: {
            id: 'p_chen_1',
            name: '陈建国',
            gender: 'male',
            birth: '1952',
            birthYear: 1952,
            avatarUrl: TINY_PNG_DATA_URL,
            note: '含内嵌 PNG 头像的离线导入测试人物',
          },
          p_chen_2: {
            id: 'p_chen_2',
            name: '吴秀英',
            gender: 'female',
            birth: '1954',
            birthYear: 1954,
          },
        },
        families: {
          f_chen_1: {
            id: 'f_chen_1',
            adults: ['p_chen_1', 'p_chen_2'],
            children: [],
          },
        },
      },
      settings: {
        ...defaultSettings,
        showPhoto: true,
      },
    }
    writeFileSync(draftPath, JSON.stringify(draftPayload, null, 2), 'utf8')

    page.on('dialog', dialog => dialog.accept())

    await wb.importMenuTrigger.click()
    const fileChooserPromise = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: '导入 JSON', exact: true }).click()
    const fileChooser = await fileChooserPromise
    await fileChooser.setFiles(draftPath)

    await expect(wb.visiblePersonCardName('陈建国')).toBeVisible({ timeout: 15_000 })
    // In canvas mode only the selected person renders a DOM overlay; the summary pill reflects the spouse.
    await expect(page.getByText(/配偶 吴秀英/)).toBeVisible()
  })

  test('uploads gallery PNG photo, adds person tag, and deletes photo', async ({ page }, testInfo) => {
    await page.goto('/')
    await expect(page).toHaveURL(/\/dashboard\/publications$/)

    const pubUi = publicationsSelectors(page)
    await expect(pubUi.archiveCards.first()).toBeVisible()
    await pubUi.archiveCards.first().click()
    await expect(page).toHaveURL(/\/publication\/\d+$/)
    await expect(workbenchSelectors(page).shell).toBeVisible()

    // Switch to Family Gallery tab
    await page.getByRole('button', { name: '家族相册' }).click()
    await expect(page).toHaveURL(/\/publication\/\d+\/gallery$/)
    await expect(page.getByText('家族相册还是空的')).toBeVisible()

    // Upload a real 1x1 PNG photo
    const pngPath = testInfo.outputPath('family-gathering.png')
    writeFileSync(pngPath, Buffer.from(TINY_PNG_BASE64, 'base64'))

    await page.getByRole('button', { name: '上传第一张照片' }).click()
    const uploadDialog = page.getByRole('dialog', { name: '上传家族影像' })
    await expect(uploadDialog).toBeVisible()
    await uploadDialog.locator('input[type="file"][accept="image/*"]').setInputFiles(pngPath)
    await uploadDialog.getByPlaceholder('如：1988 年春节全家福').fill('2024 春节家庭合影')
    await uploadDialog.getByPlaceholder('如 1988').fill('2024')
    await uploadDialog.getByPlaceholder('如：老宅院内').fill('杭州老宅')
    await uploadDialog.getByRole('button', { name: '确认上传', exact: true }).click()
    await expect(uploadDialog).toBeHidden()

    const photoCard = page.locator('article.tone-photo-card', { hasText: '2024 春节家庭合影' })
    await expect(photoCard).toBeVisible()
    await expect(photoCard.locator('img')).toHaveAttribute('src', /^blob:/)

    // Open lightbox and add a person tag
    await photoCard.click()
    const lightbox = page.locator('[role="dialog"]').filter({ hasText: '记忆档案' })
    await expect(lightbox).toBeVisible()

    await lightbox.getByRole('button', { name: '在图上标注族人' }).click()
    const lightboxImg = lightbox.locator('img').first()
    await expect(lightboxImg).toBeVisible()
    const box = await lightboxImg.boundingBox()
    expect(box).not.toBeNull()
    await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2)

    await expect(lightbox.getByText('选择该位置对应的家族成员')).toBeVisible()
    await lightbox.getByRole('button', { name: '确认标注', exact: true }).click()
    await expect(lightbox.getByText('出镜族人（1）')).toBeVisible()

    // Delete the photo
    await lightbox.locator('button[title="删除照片"]').click()
    const deleteDialog = page.getByRole('alertdialog', { name: '删除这张照片？' })
    await expect(deleteDialog).toBeVisible()
    await deleteDialog.getByRole('button', { name: '删除', exact: true }).click()
    await expect(deleteDialog).toBeHidden()
    await expect(lightbox).toBeHidden()
    await expect(page.getByText('家族相册还是空的')).toBeVisible()
  })

  test('navigates Timeline, Stats, Book Editor, and Ctrl+K Command Palette', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveURL(/\/dashboard\/publications$/)

    const pubUi = publicationsSelectors(page)
    await expect(pubUi.archiveCards.first()).toBeVisible()
    await pubUi.archiveCards.first().click()
    await expect(page).toHaveURL(/\/publication\/\d+$/)
    await expect(workbenchSelectors(page).shell).toBeVisible()

    // Timeline
    await page.getByRole('button', { name: '大事年表' }).click()
    await expect(page).toHaveURL(/\/publication\/\d+\/timeline$/)
    await expect(page.locator('main')).toBeVisible()

    // Stats
    await page.getByRole('button', { name: '世系统计' }).click()
    await expect(page).toHaveURL(/\/publication\/\d+\/stats$/)
    await expect(page.getByText('总人数')).toBeVisible()

    // Book Editor
    await page.getByRole('button', { name: '出版导出' }).click()
    await expect(page).toHaveURL(/\/book-editor\/publication\/\d+$/)
    await expect(page.getByRole('tab', { name: '现代谱书' })).toBeVisible()
    await expect(page.getByRole('tab', { name: '古籍竖排' })).toBeVisible()
    await expect(page.getByRole('tab', { name: '文稿预览' })).toBeVisible()

    // Ctrl+K Command Palette search
    await page.keyboard.press('Control+k')
    const palette = page.getByRole('dialog', { name: '全局指令面板' })
    await expect(palette).toBeVisible()
    const searchInput = palette.locator('input.command-input')
    await searchInput.fill('张氏')
    await expect(palette.getByText('张氏家谱')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(palette).toBeHidden()
  })

  test('opens Dashboard and Settings, downloads full backup, and restores it', async ({ page }, testInfo) => {
    await page.goto('/dashboard')
    await expect(page).toHaveURL(/\/dashboard$/)
    await expect(page.locator('main')).toBeVisible()

    await page.goto('/dashboard/settings')
    const settings = settingsSelectors(page)
    await expect(settings.title).toBeVisible()
    await expect(page.getByRole('tab', { name: '本地备份与还原' })).toBeVisible()

    // Download full backup (database + photos)
    const downloadPromise = page.waitForEvent('download', { timeout: 30_000 })
    await page.getByRole('button', { name: '下载完整备份' }).click()
    const download = await downloadPromise
    const backupPath = testInfo.outputPath('desktop-offline-backup.gybackup')
    await download.saveAs(backupPath)

    expect(download.suggestedFilename()).toMatch(/\.gybackup$/)
    const backup = JSON.parse(readFileSync(backupPath, 'utf8')) as { format?: string; sql?: string }
    expect(backup.format).toBe('guiyuan-desktop-backup')
    expect(backup.sql).toContain('BEGIN TRANSACTION;')
    expect(backup.sql).toContain('COMMIT;')

    // Upload full backup for restore
    const fileInput = page.locator('input[type="file"][accept*="gybackup"]')
    await fileInput.setInputFiles(backupPath)
    await page.getByRole('button', { name: '还原备份' }).click()

    const confirmDialog = page.getByRole('alertdialog', { name: '确认还原备份' })
    await expect(confirmDialog).toBeVisible()

    const navigationPromise = page.waitForEvent('load', { timeout: 15_000 }).catch(() => undefined)
    await confirmDialog.getByRole('button', { name: '确认还原' }).click()
    await navigationPromise
    await expect(settings.title).toBeVisible()
  })
})
