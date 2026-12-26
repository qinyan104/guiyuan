import { readFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import { authenticatedRequest, ensureUserAccount, loginPage, loginViaApi } from '../helpers/auth'
import { settingsSelectors } from '../pages/settings.page'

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

async function createMarkerPublication(
  request: Parameters<typeof authenticatedRequest>[0],
  token: string,
  title: string,
): Promise<number> {
  const createResp = await authenticatedRequest(request, token, '/api/publications', {
    method: 'POST',
    data: {
      title,
      subtitle: '备份还原演练',
      publication: {
        title,
        subtitle: '备份还原演练',
        focusFamilyId: 'f_mark',
        people: { p_mark: { id: 'p_mark', name: '备份标记公', gender: 'male', note: 'backup-marker' } },
        families: { f_mark: { id: 'f_mark', adults: ['p_mark'], children: [] } },
      },
      settings: DEF_SETTINGS,
    },
  })
  expect(createResp.ok(), await createResp.text()).toBe(true)
  return (await createResp.json()).data.id as number
}

test('downloads a real MySQL backup, restores over drifted data, and keeps logins and genealogy intact', async ({
  page,
}, testInfo) => {
  const suffix = Date.now().toString(36)
  const rootToken = await loginPage(page, 'root', '123456')
  const markerUsername = `e2e_backup_${suffix}`
  const markerPassword = `E2eBackup${suffix}Aa1`
  const changedPassword = `E2eChanged${suffix}Aa2`
  const markerTitle = `E2E 备份演练谱 ${suffix}`
  const postBackupTitle = `E2E 备份后新增谱 ${suffix}`

  const markerUserId = await ensureUserAccount(page.request, markerUsername, markerPassword, '备份演练用户')
  const markerPubId = await createMarkerPublication(page.request, rootToken, markerTitle)
  await loginViaApi(page.request, markerUsername, markerPassword)
  // The API login above refreshed the shared browser-context cookie as the marker user.
  // Sign back in as root in the browser so the settings page keeps the super-admin session.
  await loginPage(page, 'root', '123456')

  let postBackupPubId = 0
  try {
    await page.goto('/dashboard/settings')
    const settings = settingsSelectors(page)
    await expect(settings.title).toBeVisible()
    await page.getByRole('tab', { name: '数据维护' }).click()

    const downloadPromise = page.waitForEvent('download', { timeout: 30_000 })
    await page.getByRole('button', { name: '下载数据库 SQL' }).click()
    const download = await downloadPromise
    const sqlPath = testInfo.outputPath('genealogy-backup.sql')
    await download.saveAs(sqlPath)
    const sql = readFileSync(sqlPath, 'utf8')
    expect(download.suggestedFilename()).toMatch(/^genealogy_backup_\d{8}_\d{6}\.sql$/)
    expect(sql).toContain('CREATE TABLE')
    expect(sql).toContain(markerTitle)
    expect(sql).toContain(markerUsername)

    // Drift the live data after the backup: remove the marker publication,
    // add a new one, and rotate the marker user's password.
    const deleteResp = await authenticatedRequest(page.request, rootToken, `/api/publications/${markerPubId}`, {
      method: 'DELETE',
    })
    expect(deleteResp.ok()).toBe(true)
    postBackupPubId = await createMarkerPublication(page.request, rootToken, postBackupTitle)
    const passwordResp = await authenticatedRequest(
      page.request,
      rootToken,
      `/api/admin/users/${markerUserId}/password`,
      { method: 'PUT', data: { newPassword: changedPassword } },
    )
    expect(passwordResp.ok()).toBe(true)
    await loginViaApi(page.request, markerUsername, changedPassword)

    // Restore through the real settings UI (backend runs `mysql` against MySQL).
    const fileInput = page.locator('input[type="file"][accept=".sql"]')
    await fileInput.setInputFiles(sqlPath)
    await page.getByRole('button', { name: '还原数据库' }).click()
    const confirmDialog = page.getByRole('alertdialog', { name: '确认还原数据库' })
    await expect(confirmDialog).toBeVisible()
    const restoreResponse = page.waitForResponse(
      response => response.url().includes('/api/admin/restore') && response.request().method() === 'POST',
    )
    await confirmDialog.getByRole('button', { name: '确认还原' }).click()
    const restored = await restoreResponse
    // handleRestore reloads the page immediately, so only read the stored status.
    expect(restored.status()).toBe(200)
    await page.waitForLoadState('domcontentloaded').catch(() => undefined)

    // Accounts and genealogy data are back at the backup point.
    const freshRootToken = await loginViaApi(page.request, 'root', '123456')
    await loginViaApi(page.request, markerUsername, markerPassword)
    const staleUsernameLogin = await page.request.post('/api/auth/login', {
      data: { username: markerUsername, password: changedPassword },
    })
    expect(staleUsernameLogin.ok()).toBe(false)

    const listResp = await authenticatedRequest(page.request, freshRootToken, '/api/publications')
    expect(listResp.ok()).toBe(true)
    const titles = ((await listResp.json()).data as Array<{ id: number; title: string }>).map(pub => pub.title)
    expect(titles).toContain(markerTitle)
    expect(titles).not.toContain(postBackupTitle)
    postBackupPubId = 0

    const publicationResp = await authenticatedRequest(
      page.request,
      freshRootToken,
      `/api/publications/${markerPubId}`,
    )
    expect(publicationResp.ok()).toBe(true)
    const publication = (await publicationResp.json()).data.publication
    expect(publication.people.p_mark?.name).toBe('备份标记公')
  } finally {
    const rootForCleanup = await loginViaApi(page.request, 'root', '123456').catch(() => '')
    if (rootForCleanup) {
      if (markerPubId) {
        await authenticatedRequest(page.request, rootForCleanup, `/api/publications/${markerPubId}`, {
          method: 'DELETE',
        }).catch(() => undefined)
      }
      if (postBackupPubId) {
        await authenticatedRequest(page.request, rootForCleanup, `/api/publications/${postBackupPubId}`, {
          method: 'DELETE',
        }).catch(() => undefined)
      }
      if (markerUserId) {
        await authenticatedRequest(page.request, rootForCleanup, `/api/admin/users/${markerUserId}`, {
          method: 'DELETE',
        }).catch(() => undefined)
      }
    }
  }
})
