import http, { unwrapApiResponse } from './http'
import type { ApiResponse } from '../types/api'

export interface SplitBranchPayload {
  rootPersonId: string
  branchTitle?: string
  stewardUserId?: number
}

export interface SplitBranchResult {
  branchPublicationId: number
  branchTitle: string
  mountPersonId: string
  targetRootPersonId: number
  copiedPersonCount: number
}

export interface BranchSyncRequestItem {
  id: number
  masterPublicationId: number
  mountPersonId: string
  branchPublicationId: number
  submittedByUserId: number
  targetRevision: number
  acceptedRevision: number | null
  summary: string | null
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED'
  createdAt: string
  updatedAt: string
}

export async function splitBranch(masterPubId: number, payload: SplitBranchPayload): Promise<SplitBranchResult> {
  return unwrapApiResponse(
    http.post<ApiResponse<SplitBranchResult>>(`/publications/${masterPubId}/branches/split`, payload),
  )
}

export async function loadMountSubtree(
  masterPubId: number,
  personId: string,
): Promise<{
  publicationId: number
  prefix: string
  people: Record<string, unknown>
  families: Record<string, unknown>
}> {
  return unwrapApiResponse(http.get(`/publications/${masterPubId}/mounts/${encodeURIComponent(personId)}`))
}

export async function submitBranchSyncRequest(
  branchPubId: number,
  payload: { masterPublicationId: number; mountPersonId: string; summary?: string },
): Promise<BranchSyncRequestItem> {
  return unwrapApiResponse(
    http.post<ApiResponse<BranchSyncRequestItem>>(`/publications/${branchPubId}/sync-requests`, payload),
  )
}

export interface MountSourceResult {
  masterPublicationId: number
  masterTitle: string
  mountPersonId: string
  mountPersonName: string | null
}

export async function getMountSource(branchPubId: number): Promise<MountSourceResult> {
  return unwrapApiResponse(http.get<ApiResponse<MountSourceResult>>(`/publications/${branchPubId}/mount-source`))
}

export async function listBranchSyncRequests(masterPubId: number): Promise<BranchSyncRequestItem[]> {
  return unwrapApiResponse(http.get<ApiResponse<BranchSyncRequestItem[]>>(`/publications/${masterPubId}/sync-requests`))
}

export async function acceptBranchSyncRequest(
  masterPubId: number,
  reqId: number,
  force = false,
): Promise<BranchSyncRequestItem> {
  const query = force ? '?force=true' : ''
  return unwrapApiResponse(
    http.post<ApiResponse<BranchSyncRequestItem>>(`/publications/${masterPubId}/sync-requests/${reqId}/accept${query}`),
  )
}

export async function rejectBranchSyncRequest(masterPubId: number, reqId: number): Promise<BranchSyncRequestItem> {
  return unwrapApiResponse(
    http.post<ApiResponse<BranchSyncRequestItem>>(`/publications/${masterPubId}/sync-requests/${reqId}/reject`),
  )
}
