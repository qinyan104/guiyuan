import { describe, expect, it, vi } from 'vitest'
import http from './http'
import {
  acceptBranchSyncRequest,
  listBranchSyncRequests,
  loadMountSubtree,
  rejectBranchSyncRequest,
  splitBranch,
  submitBranchSyncRequest,
} from './branchStewardship'

describe('branchStewardship api', () => {
  it('calls splitBranch endpoint with payload', async () => {
    const spy = vi.spyOn(http, 'post').mockResolvedValue({
      data: {
        code: 200,
        data: {
          branchPublicationId: 20,
          branchTitle: '二房支谱',
          mountPersonId: 'p2',
          targetRootPersonId: 200,
          copiedPersonCount: 5,
        },
      },
    })

    const res = await splitBranch(1, { rootPersonId: 'p2', branchTitle: '二房支谱', stewardUserId: 9 })
    expect(spy).toHaveBeenCalledWith('/publications/1/branches/split', {
      rootPersonId: 'p2',
      branchTitle: '二房支谱',
      stewardUserId: 9,
    })
    expect(res.branchPublicationId).toBe(20)
    spy.mockRestore()
  })

  it('calls mount subtree and sync request endpoints', async () => {
    const getSpy = vi.spyOn(http, 'get').mockResolvedValue({
      data: { code: 200, data: [] },
    })
    const postSpy = vi.spyOn(http, 'post').mockResolvedValue({
      data: { code: 200, data: { id: 5, status: 'ACCEPTED' } },
    })

    await loadMountSubtree(1, 'p2')
    expect(getSpy).toHaveBeenCalledWith('/publications/1/mounts/p2')

    await listBranchSyncRequests(1)
    expect(getSpy).toHaveBeenCalledWith('/publications/1/sync-requests')

    await submitBranchSyncRequest(20, { masterPublicationId: 1, mountPersonId: 'p2', summary: '新增 3 人' })
    expect(postSpy).toHaveBeenCalledWith('/publications/20/sync-requests', {
      masterPublicationId: 1,
      mountPersonId: 'p2',
      summary: '新增 3 人',
    })

    await acceptBranchSyncRequest(1, 5)
    expect(postSpy).toHaveBeenCalledWith('/publications/1/sync-requests/5/accept')

    await acceptBranchSyncRequest(1, 5, true)
    expect(postSpy).toHaveBeenCalledWith('/publications/1/sync-requests/5/accept?force=true')

    await rejectBranchSyncRequest(1, 5)
    expect(postSpy).toHaveBeenCalledWith('/publications/1/sync-requests/5/reject')

    getSpy.mockRestore()
    postSpy.mockRestore()
  })
})
