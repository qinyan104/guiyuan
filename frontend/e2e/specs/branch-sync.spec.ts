import { test, expect, type APIRequestContext } from '@playwright/test'
import { authenticatedRequest, loginPage, loginViaApi, TEST_PASSWORD, TEST_USERNAME } from '../helpers/auth'
import { openBranchSyncPanel, openReviewRequests } from '../pages/branch.page'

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

let authToken = ''

type PublicationPayload = {
  id: number
  revision: number
  title: string
  subtitle: string
  publication: {
    title: string
    subtitle: string
    focusFamilyId: string
    people: Record<string, Record<string, unknown>>
    families: Record<string, unknown>
    info?: unknown
  }
  settings: Record<string, unknown>
}

async function createMasterWithBranch(
  request: APIRequestContext,
  token: string,
  title: string,
): Promise<{ masterId: number; branchId: number; branchTitle: string }> {
  const publication = {
    title,
    subtitle: '分支归宗测试版',
    focusFamilyId: 'f_root',
    people: {
      p_root: { id: 'p_root', name: '分支始祖公', gender: 'male', birth: '1900', note: '初始备注' },
      p_child: { id: 'p_child', name: '分支子辈', gender: 'male' },
    },
    families: {
      f_root: { id: 'f_root', adults: ['p_root'], children: ['p_child'] },
    },
  }
  const createResp = await authenticatedRequest(request, token, '/api/publications', {
    method: 'POST',
    data: { title, subtitle: publication.subtitle, publication, settings: DEF_SETTINGS },
  })
  expect(createResp.ok()).toBe(true)
  const masterId = (await createResp.json()).data.id as number

  const branchTitle = `${title}·长房支谱`
  const splitResp = await authenticatedRequest(
    request,
    token,
    `/api/publications/${masterId}/branches/split`,
    { method: 'POST', data: { rootPersonId: 'p_root', branchTitle } },
  )
  expect(splitResp.ok()).toBe(true)
  const branchId = (await splitResp.json()).data.branchPublicationId as number
  return { masterId, branchId, branchTitle }
}

async function mutatePerson(
  request: APIRequestContext,
  token: string,
  publicationId: number,
  personId: string,
  patch: Record<string, unknown>,
): Promise<void> {
  const loadResp = await authenticatedRequest(request, token, `/api/publications/${publicationId}`)
  expect(loadResp.ok()).toBe(true)
  const payload = (await loadResp.json()).data as PublicationPayload
  Object.assign(payload.publication.people[personId], patch)
  const saveResp = await authenticatedRequest(request, token, `/api/publications/${publicationId}`, {
    method: 'PUT',
    data: {
      revision: payload.revision,
      title: payload.title,
      subtitle: payload.subtitle,
      publication: payload.publication,
      settings: payload.settings,
      info: payload.publication.info ?? null,
    },
  })
  expect(saveResp.ok(), await saveResp.text()).toBe(true)
}

async function submitSyncViaApi(
  request: APIRequestContext,
  token: string,
  branchId: number,
  masterId: number,
  summary: string,
): Promise<number> {
  const resp = await authenticatedRequest(request, token, `/api/publications/${branchId}/sync-requests`, {
    method: 'POST',
    data: { masterPublicationId: masterId, mountPersonId: 'p_root', summary },
  })
  expect(resp.ok(), await resp.text()).toBe(true)
  return (await resp.json()).data.id as number
}

async function readPersonNote(
  request: APIRequestContext,
  token: string,
  publicationId: number,
  personId: string,
): Promise<Record<string, unknown>> {
  const resp = await authenticatedRequest(request, token, `/api/publications/${publicationId}`)
  expect(resp.ok()).toBe(true)
  const data = (await resp.json()).data as PublicationPayload
  return data.publication.people[personId]
}

async function cleanupPublication(request: APIRequestContext, token: string, ids: number[]) {
  for (const id of ids) {
    if (!id) continue
    await authenticatedRequest(request, token, `/api/publications/${id}`, { method: 'DELETE' }).catch(() => undefined)
  }
}

test.describe('Branch split and sync reconciliation', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      try {
        localStorage.setItem('genealogy_onboarding_done', '1')
      } catch {
        // ignore storage failures
      }
    })
    authToken = await loginPage(page, TEST_USERNAME, TEST_PASSWORD)
  })

  test('submits a branch revision from the panel and auto-merges it into the master', async ({ page }) => {
    test.setTimeout(60_000)
    const title = `E2E 分支自动合并谱 ${Date.now()}`
    const { masterId, branchId } = await createMasterWithBranch(page.request, authToken, title)
    try {
      await mutatePerson(page.request, authToken, masterId, 'p_root', { note: '总谱后来补充的备注' })
      await mutatePerson(page.request, authToken, branchId, 'p_root', { birth: '1901-02-03' })

      const branchPanel = await openBranchSyncPanel(page, branchId)
      await expect(branchPanel.mountSourceNotice).toBeVisible()
      await branchPanel.summaryInput.fill('校订始祖生年')
      const submitResponse = page.waitForResponse(
        response =>
          response.url().includes(`/api/publications/${branchId}/sync-requests`) &&
          response.request().method() === 'POST' &&
          response.ok(),
      )
      await branchPanel.submitButton.click()
      await submitResponse
      await expect(page.getByText('已提交同步申请，等待族谱所有者审核。')).toBeVisible()

      const masterPanel = await openReviewRequests(page, masterId, title)
      const item = masterPanel.requestItem('校订始祖生年')
      await expect(item).toBeVisible()
      page.once('dialog', dialog => dialog.accept())
      const acceptResponse = page.waitForResponse(
        response =>
          response.url().includes(`/api/publications/${masterId}/sync-requests/`) &&
          response.url().endsWith('/accept') &&
          response.ok(),
      )
      await masterPanel.acceptButton(item).click()
      await acceptResponse
      await expect(page.getByText('已采纳并写回总谱，请刷新页面查看最新数据。')).toBeVisible()

      const merged = await readPersonNote(page.request, authToken, masterId, 'p_root')
      expect(merged.note).toBe('总谱后来补充的备注')
      expect(merged.birth).toBe('1901-02-03')
    } finally {
      await cleanupPublication(page.request, authToken, [masterId, branchId])
    }
  })

  test('blocks a conflicting accept, then force overwrites the master and audits it', async ({ page }) => {
    test.setTimeout(60_000)
    const title = `E2E 分支冲突处理谱 ${Date.now()}`
    const { masterId, branchId } = await createMasterWithBranch(page.request, authToken, title)
    try {
      await mutatePerson(page.request, authToken, masterId, 'p_root', { note: '总谱改的备注' })
      await mutatePerson(page.request, authToken, branchId, 'p_root', { note: '支谱改的备注' })
      const reqId = await submitSyncViaApi(page.request, authToken, branchId, masterId, '支谱校订备注')

      const masterPanel = await openReviewRequests(page, masterId, title)
      const item = masterPanel.requestItem('支谱校订备注')
      await expect(item).toBeVisible()

      page.once('dialog', dialog => dialog.accept())
      const conflictResponse = page.waitForResponse(
        response =>
          response.url().includes(`/api/publications/${masterId}/sync-requests/${reqId}/accept`) &&
          response.status() === 409,
      )
      await masterPanel.acceptButton(item).click()
      await conflictResponse
      await expect(page.getByRole('alert').filter({ hasText: '同时修改' })).toBeVisible()
      expect((await readPersonNote(page.request, authToken, masterId, 'p_root')).note).toBe('总谱改的备注')

      page.once('dialog', dialog => dialog.accept())
      const forceResponse = page.waitForResponse(
        response =>
          response.url().includes(`/api/publications/${masterId}/sync-requests/${reqId}/accept?force=true`) &&
          response.ok(),
      )
      await masterPanel.forceButton(item).click()
      await forceResponse
      await expect(page.getByText('已强制以支谱覆盖总谱，请刷新页面查看最新数据。')).toBeVisible()
      expect((await readPersonNote(page.request, authToken, masterId, 'p_root')).note).toBe('支谱改的备注')

      const requestsResp = await authenticatedRequest(
        page.request,
        authToken,
        `/api/publications/${masterId}/sync-requests`,
      )
      const requests = (await requestsResp.json()).data as Array<{ id: number; status: string }>
      expect(requests.find(request => request.id === reqId)?.status).toBe('ACCEPTED')

      const rootToken = await loginViaApi(page.request, 'root', '123456')
      const logsResp = await authenticatedRequest(page.request, rootToken, '/api/admin/logs?page=0&size=50')
      const logs = (await logsResp.json()).data as Array<{ action: string; detail: string }>
      expect(
        logs.some(log => log.action === 'BRANCH_FORCE_OVERWRITE' && log.detail.includes(`#${reqId}`)),
      ).toBe(true)
    } finally {
      await cleanupPublication(page.request, authToken, [masterId, branchId])
    }
  })
})
