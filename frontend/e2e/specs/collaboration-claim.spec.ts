import { test, expect } from '@playwright/test'
import {
  authenticatedRequest,
  ensureUserAccount,
  loginPage,
  loginViaApi,
} from '../helpers/auth'
import { claimSelectors, expandReviewItem, redeemClaimCodeViaList } from '../pages/claim.page'
import { gotoPublicationsList } from '../pages/publications.page'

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

async function loadPublicationPayload(
  request: Parameters<typeof authenticatedRequest>[0],
  token: string,
  publicationId: number,
): Promise<PublicationPayload> {
  const resp = await authenticatedRequest(request, token, `/api/publications/${publicationId}`)
  expect(resp.ok(), await resp.text()).toBe(true)
  return (await resp.json()).data as PublicationPayload
}

async function savePublicationPayload(
  request: Parameters<typeof authenticatedRequest>[0],
  token: string,
  publicationId: number,
  payload: PublicationPayload,
) {
  return authenticatedRequest(request, token, `/api/publications/${publicationId}`, {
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
}

test('claim invite, redeem, profile review approve/reject, and role boundaries', async ({ page }) => {
  test.setTimeout(90_000)
  const suffix = Date.now().toString(36)
  const viewerUsername = `e2e_claim_v_${suffix}`
  const editorUsername = `e2e_claim_e_${suffix}`
  const accountPassword = `E2eClaim${suffix}Aa1`
  const title = `E2E 认领审阅谱 ${suffix}`

  const ownerToken = await loginPage(page, 'root', '123456')
  const viewerId = await ensureUserAccount(page.request, viewerUsername, accountPassword, '认领族人')
  const editorId = await ensureUserAccount(page.request, editorUsername, accountPassword, '协编族人')

  let publicationId = 0
  try {
    const createResp = await authenticatedRequest(page.request, ownerToken, '/api/publications', {
      method: 'POST',
      data: {
        title,
        subtitle: '认领审阅闭环测试',
        publication: {
          title,
          subtitle: '认领审阅闭环测试',
          focusFamilyId: 'f1',
          people: {
            p_owner: { id: 'p_owner', name: '认领始祖', gender: 'male', note: '初始注记' },
            p_other: { id: 'p_other', name: '旁支族人', gender: 'male' },
          },
          families: { f1: { id: 'f1', adults: ['p_owner'], children: ['p_other'] } },
        },
        settings: DEF_SETTINGS,
      },
    })
    expect(createResp.ok(), await createResp.text()).toBe(true)
    publicationId = (await createResp.json()).data.id as number
    const initial = await loadPublicationPayload(page.request, ownerToken, publicationId)
    const personDbId = initial.publication.people.p_owner.dbId as number
    expect(typeof personDbId).toBe('number')

    const inviteResp = await authenticatedRequest(
      page.request,
      ownerToken,
      `/api/publications/${publicationId}/claims/invites`,
      { method: 'POST', data: { personDbId } },
    )
    expect(inviteResp.ok(), await inviteResp.text()).toBe(true)
    const invite = (await inviteResp.json()).data as { code: string; personName: string }
    expect(invite.personName).toBe('认领始祖')

    // Viewer logs in, redeems the invite code through the publications page UI.
    const viewerToken = await loginPage(page, viewerUsername, accountPassword)
    const listUi = await gotoPublicationsList(page)
    await redeemClaimCodeViaList(page, invite.code)
    await expect(listUi.title(title)).toBeVisible()

    const viewerPublicationsResp = await authenticatedRequest(page.request, viewerToken, '/api/publications')
    const viewerPublications = (await viewerPublicationsResp.json()).data as Array<{ id: number; accessRole: string }>
    expect(viewerPublications.find(item => item.id === publicationId)?.accessRole).toBe('VIEWER')
    const viewerWriteResp = await authenticatedRequest(
      page.request,
      viewerToken,
      `/api/publications/${publicationId}/branches/split`,
      { method: 'POST', data: { rootPersonId: 'p_owner' } },
    )
    expect(viewerWriteResp.status()).toBe(403)
    const viewerAccessResp = await authenticatedRequest(
      page.request,
      viewerToken,
      `/api/publications/${publicationId}/access`,
    )
    expect(viewerAccessResp.status()).toBe(403)

    // Viewer submits a profile change through the profile edit page.
    await page.goto('/dashboard/profile/edit')
    const claimUi = claimSelectors(page)
    await expect(claimUi.profileNoteInput).toBeVisible()
    await claimUi.profileNoteInput.fill('本人第一次修订')
    await claimUi.submitProfileButton.click()
    await expect(claimUi.confirmSubmitDialog).toBeVisible()
    await claimUi.confirmSubmitButton.click()
    await expect(claimUi.profileSubmittedBanner).toBeVisible()
    const profileResp = await authenticatedRequest(page.request, viewerToken, '/api/profile/me')
    expect((await profileResp.json()).data.hasPendingChanges).toBe(true)

    // Owner approves the pending review in the review center UI.
    await loginPage(page, 'root', '123456')
    await page.goto(`/dashboard/admin/publications/${publicationId}/reviews`)
    await expect(page.getByRole('heading', { name: '审批中心' })).toBeVisible()
    await expandReviewItem(page, viewerUsername)
    const approveDialog = page.getByRole('alertdialog', { name: '确认通过' })
    await page.getByRole('button', { name: '通过', exact: true }).click()
    await expect(approveDialog).toBeVisible()
    const approveResponse = page.waitForResponse(
      response => response.url().includes(`/publications/${publicationId}/reviews/`) && response.url().endsWith('/approve') && response.ok(),
    )
    await approveDialog.getByRole('button', { name: '确认通过' }).click()
    await approveResponse
    const approved = await loadPublicationPayload(page.request, ownerToken, publicationId)
    expect(approved.publication.people.p_owner.note).toBe('本人第一次修订')

    // Viewer submits a second change via the API; owner rejects it in the UI.
    const secondSubmit = await authenticatedRequest(page.request, viewerToken, '/api/profile/me', {
      method: 'PUT',
      data: { changes: { note: '第二次修订' } },
    })
    expect(secondSubmit.ok(), await secondSubmit.text()).toBe(true)
    await page.reload()
    await expandReviewItem(page, viewerUsername)
    await page.getByRole('button', { name: '拒绝', exact: true }).click()
    const rejectDialog = page.getByRole('dialog', { name: '填写拒绝原因' })
    await expect(rejectDialog).toBeVisible()
    await rejectDialog.getByPlaceholder('请说明拒绝理由，将反馈给提交人...').fill('资料与族谱记载不符')
    const rejectResponse = page.waitForResponse(
      response => response.url().includes(`/publications/${publicationId}/reviews/`) && response.url().endsWith('/reject') && response.ok(),
    )
    await rejectDialog.getByRole('button', { name: '确认拒绝' }).click()
    await rejectResponse
    const rejectedReviewsResp = await authenticatedRequest(
      page.request,
      ownerToken,
      `/api/publications/${publicationId}/reviews?status=rejected`,
    )
    const rejectedReviews = (await rejectedReviewsResp.json()).data as Array<{ rejectReason: string; newValue: string }>
    expect(rejectedReviews.some(item => item.rejectReason === '资料与族谱记载不符' && item.newValue === '第二次修订')).toBe(true)
    const afterReject = await loadPublicationPayload(page.request, ownerToken, publicationId)
    expect(afterReject.publication.people.p_owner.note).toBe('本人第一次修订')

    // Role boundaries: editor can edit but cannot manage access; owner can list access.
    const addEditorResp = await authenticatedRequest(
      page.request,
      ownerToken,
      `/api/publications/${publicationId}/access`,
      { method: 'POST', data: { userId: editorId, role: 'EDITOR' } },
    )
    expect(addEditorResp.ok(), await addEditorResp.text()).toBe(true)
    const editorToken = await loginViaApi(page.request, editorUsername, accountPassword)
    const editorPublicationsResp = await authenticatedRequest(page.request, editorToken, '/api/publications')
    const editorPublications = (await editorPublicationsResp.json()).data as Array<{ id: number; accessRole: string }>
    expect(editorPublications.find(item => item.id === publicationId)?.accessRole).toBe('EDITOR')
    const editorAccessResp = await authenticatedRequest(
      page.request,
      editorToken,
      `/api/publications/${publicationId}/access`,
    )
    expect(editorAccessResp.status()).toBe(403)

    const editorPayload = await loadPublicationPayload(page.request, editorToken, publicationId)
    editorPayload.publication.people.p_other.note = '协编者补记'
    const editorSave = await savePublicationPayload(page.request, editorToken, publicationId, editorPayload)
    expect(editorSave.ok(), await editorSave.text()).toBe(true)
    const viewerPayload = await loadPublicationPayload(page.request, viewerToken, publicationId)
    viewerPayload.publication.people.p_other.note = '只读用户不应写入'
    const viewerSave = await savePublicationPayload(page.request, viewerToken, publicationId, viewerPayload)
    expect(viewerSave.status()).toBe(403)

    const ownerAccessResp = await authenticatedRequest(
      page.request,
      ownerToken,
      `/api/publications/${publicationId}/access`,
    )
    expect(ownerAccessResp.ok()).toBe(true)
    const accessRecords = (await ownerAccessResp.json()).data as Array<{ userId: number; role: string }>
    expect(accessRecords.some(record => record.userId === editorId && record.role === 'EDITOR')).toBe(true)
  } finally {
    const rootToken = await loginViaApi(page.request, 'root', '123456').catch(() => '')
    if (rootToken) {
      if (publicationId) {
        await authenticatedRequest(page.request, rootToken, `/api/publications/${publicationId}`, {
          method: 'DELETE',
        }).catch(() => undefined)
      }
      for (const userId of [viewerId, editorId]) {
        if (userId) {
          await authenticatedRequest(page.request, rootToken, `/api/admin/users/${userId}`, {
            method: 'DELETE',
          }).catch(() => undefined)
        }
      }
    }
  }
})
