import http, { unwrapApiResponse } from './http'
import type { ApiResponse } from '../types/api'

export interface PersonClaimItem {
  id: number
  publicationId: number
  personDbId: number
  personName: string
  userId: number
  username: string | null
  nickname: string | null
  status: 'PENDING' | 'ACTIVE' | 'REVOKED'
  verifyNote: string | null
  createdAt: string
  updatedAt: string
}

export interface PersonClaimInviteItem {
  id: number
  publicationId: number
  personDbId: number
  personName: string
  code: string
  expiresAt: string
}

export async function listClaims(pubId: number): Promise<PersonClaimItem[]> {
  return unwrapApiResponse(http.get<ApiResponse<PersonClaimItem[]>>(`/publications/${pubId}/claims`))
}

export async function createClaimInvite(pubId: number, personDbId: number): Promise<PersonClaimInviteItem> {
  return unwrapApiResponse(
    http.post<ApiResponse<PersonClaimInviteItem>>(`/publications/${pubId}/claims/invites`, { personDbId }),
  )
}

export async function redeemClaimInvite(
  code: string,
): Promise<{ claimId: number; publicationId: number; personDbId: number; personName: string; status: string }> {
  return unwrapApiResponse(http.post('/claims/redeem', { code }))
}

export async function submitClaimRequest(
  pubId: number,
  personDbId: number,
  verifyNote?: string,
): Promise<PersonClaimItem> {
  return unwrapApiResponse(
    http.post<ApiResponse<PersonClaimItem>>(`/publications/${pubId}/claims`, { personDbId, verifyNote }),
  )
}

export async function approveClaim(pubId: number, claimId: number): Promise<PersonClaimItem> {
  return unwrapApiResponse(http.post<ApiResponse<PersonClaimItem>>(`/publications/${pubId}/claims/${claimId}/approve`))
}

export async function revokeClaim(pubId: number, claimId: number): Promise<void> {
  await unwrapApiResponse(http.post<ApiResponse<null>>(`/publications/${pubId}/claims/${claimId}/revoke`))
}
