import type { ApiResponse } from '../types/api'
import http, { fetchBinaryResource, unwrapApiResponse } from './http'

export interface FamilyPhotoTagItem {
  id: number
  personId: string
  personName: string
  posX: number
  posY: number
}

export interface FamilyPhotoItem {
  id: number
  publicationId: number
  imageUrl: string
  title: string
  takenYear: number | null
  takenDate: string
  location: string
  story: string
  uploadedBy: string
  createdAt: string
  tags: FamilyPhotoTagItem[]
}

export interface UploadFamilyPhotoPayload {
  file: File
  title?: string
  takenYear?: number | null
  takenDate?: string
  location?: string
  story?: string
}

export interface UpdateFamilyPhotoPayload {
  title?: string
  takenYear?: number | null
  takenDate?: string
  location?: string
  story?: string
}

export interface AddFamilyPhotoTagPayload {
  personId: string
  personName: string
  posX: number
  posY: number
}

export async function listFamilyPhotos(pubId: number): Promise<FamilyPhotoItem[]> {
  return unwrapApiResponse(http.get<ApiResponse<FamilyPhotoItem[]>>(`/publications/${pubId}/gallery`))
}

export async function uploadFamilyPhoto(pubId: number, payload: UploadFamilyPhotoPayload): Promise<FamilyPhotoItem> {
  const formData = new FormData()
  formData.append('file', payload.file)
  if (payload.title?.trim()) formData.append('title', payload.title.trim())
  if (typeof payload.takenYear === 'number' && Number.isFinite(payload.takenYear)) {
    formData.append('takenYear', String(payload.takenYear))
  }
  if (payload.takenDate?.trim()) formData.append('takenDate', payload.takenDate.trim())
  if (payload.location?.trim()) formData.append('location', payload.location.trim())
  if (payload.story?.trim()) formData.append('story', payload.story.trim())

  return unwrapApiResponse(http.post<ApiResponse<FamilyPhotoItem>>(`/publications/${pubId}/gallery`, formData))
}

export async function updateFamilyPhoto(
  pubId: number,
  photoId: number,
  payload: UpdateFamilyPhotoPayload,
): Promise<FamilyPhotoItem> {
  return unwrapApiResponse(http.put<ApiResponse<FamilyPhotoItem>>(`/publications/${pubId}/gallery/${photoId}`, payload))
}

export async function deleteFamilyPhoto(pubId: number, photoId: number): Promise<void> {
  await unwrapApiResponse(http.delete<ApiResponse<null>>(`/publications/${pubId}/gallery/${photoId}`))
}

export async function addFamilyPhotoTag(
  pubId: number,
  photoId: number,
  payload: AddFamilyPhotoTagPayload,
): Promise<FamilyPhotoTagItem> {
  return unwrapApiResponse(
    http.post<ApiResponse<FamilyPhotoTagItem>>(`/publications/${pubId}/gallery/${photoId}/tags`, payload),
  )
}

export async function deleteFamilyPhotoTag(pubId: number, photoId: number, tagId: number): Promise<void> {
  await unwrapApiResponse(http.delete<ApiResponse<null>>(`/publications/${pubId}/gallery/${photoId}/tags/${tagId}`))
}

export async function fetchFamilyPhotoBlobUrl(imageUrl: string): Promise<string> {
  const blob = await fetchBinaryResource(imageUrl)
  return URL.createObjectURL(blob)
}
