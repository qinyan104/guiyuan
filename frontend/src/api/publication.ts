import { defaultSettings } from '../data/sampleFamily'
import type { PersonAtomicPayload } from '../features/persistence/personAtomicSave'
import type { PublicationPatchBody } from '../features/persistence/publicationPatch'
import {
  formatValidationIssues,
  normalizeSettings,
  validatePublicationData,
  validateSettings,
} from '../features/validation/draftSchema'
import type { ApiResponse } from '../types/api'
import type { PublicationData, PublicationInfo, PublicationSettings } from '../types/family'
import http, { unwrapApiResponse } from './http'

export interface PublicationSummary {
  id: number
  revision: number
  title: string
  subtitle: string
  description?: string
  info?: PublicationInfo
  accessRole: string
  createdAt: string
  updatedAt: string
  lastUpdatedBy?: string
  lastActivityAction?: string
}

export interface PublicationLoadResult {
  id: number
  revision: number
  publication: PublicationData
  settings: PublicationSettings
  /** 当前用户对该族谱的角色；旧后端可能缺失。 */
  accessRole?: string
}

export interface PublicationDownloadProgress {
  loaded: number
  total?: number
}

export async function listPublications(): Promise<PublicationSummary[]> {
  return unwrapApiResponse(http.get<ApiResponse<PublicationSummary[]>>('/publications'))
}

function validatePublicationLoadResult(input: unknown): PublicationLoadResult {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new Error('服务器返回的族谱数据格式无效。')
  }

  const result = input as Partial<PublicationLoadResult>
  const issues = validatePublicationData(result.publication)
  if (issues.length > 0) {
    throw new Error(`服务器返回的族谱数据无效：${formatValidationIssues(issues)}`)
  }

  const rawSettings = result.settings
  if (
    rawSettings !== undefined &&
    rawSettings !== null &&
    (typeof rawSettings !== 'object' || Array.isArray(rawSettings))
  ) {
    throw new Error('服务器返回的排版设置格式无效。')
  }
  const mergedSettings = {
    ...defaultSettings,
    ...(rawSettings && typeof rawSettings === 'object' ? rawSettings : {}),
  }
  const clampedSettings = normalizeSettings(mergedSettings)
  const candidateSettings = { ...mergedSettings }
  for (const key of [
    'cardWidth',
    'cardRadius',
    'cardShadowOpacity',
    'generationGap',
    'siblingGap',
    'partnerGap',
    'fontScale',
    'compactNameSize',
    'zoom',
    'paddingX',
    'paddingY',
  ] as const) {
    if (typeof mergedSettings[key] === 'number' && Number.isFinite(mergedSettings[key])) {
      candidateSettings[key] = clampedSettings[key]
    }
  }
  const settingsIssues = validateSettings(candidateSettings)
  if (settingsIssues.length > 0) {
    throw new Error(`服务器返回的排版设置无效：${formatValidationIssues(settingsIssues)}`)
  }

  if (typeof result.id !== 'number' || typeof result.revision !== 'number') {
    throw new Error('服务器返回的族谱版本信息无效。')
  }

  return {
    ...(result as PublicationLoadResult),
    settings: candidateSettings,
  }
}

export async function getPublication(
  id: number,
  onDownloadProgress?: (event: PublicationDownloadProgress) => void,
  signal?: AbortSignal,
): Promise<PublicationLoadResult> {
  const result = await unwrapApiResponse(
    http.get<ApiResponse<PublicationLoadResult>>(`/publications/${id}`, {
      ...(onDownloadProgress ? { onDownloadProgress } : {}),
      ...(signal ? { signal } : {}),
    }),
  )
  return validatePublicationLoadResult(result)
}

export async function createPublication(
  publication: PublicationData,
  settings: PublicationSettings,
  title?: string,
): Promise<number> {
  const created = await unwrapApiResponse(
    http.post<ApiResponse<{ id: number }>>('/publications', {
      title: title || publication.title,
      subtitle: publication.subtitle,
      publication,
      settings,
      info: publication.info,
    }),
  )
  return created.id
}

/** 整份保存 / 增量保存的响应：除新版本号外，还回传本次落库人物的最新行级版本。 */
export interface PublicationSaveResponse {
  newRevision: number
  /** `personId -> rowVersion`；旧后端不返回该字段。 */
  personVersions?: Record<string, number> | null
}

export async function updatePublication(
  id: number,
  publication: PublicationData,
  settings: PublicationSettings,
): Promise<PublicationSaveResponse> {
  return unwrapApiResponse(
    http.put<ApiResponse<PublicationSaveResponse>>(`/publications/${id}`, {
      revision: publication.revision,
      title: publication.title,
      subtitle: publication.subtitle,
      publication,
      settings,
      info: publication.info,
    }),
  )
}

export async function patchPublication(id: number, patch: PublicationPatchBody): Promise<PublicationSaveResponse> {
  return unwrapApiResponse(http.put<ApiResponse<PublicationSaveResponse>>(`/publications/${id}/patch`, patch))
}

export interface UpdatePublicationPersonResult {
  newRevision: number
  personVersion?: number
}

/**
 * 单人物原子保存：仅携带该人物的资料字段与行级版本。
 *
 * 与整体保存的关键区别是并发语义：只要这一个人物没被别人改过就能写入，
 * 其他远亲推进整谱 revision 不再使本次保存失败。
 */
export async function updatePublicationPerson(
  id: number,
  personId: string,
  payload: PersonAtomicPayload,
): Promise<UpdatePublicationPersonResult> {
  const result = await unwrapApiResponse(
    http.put<ApiResponse<UpdatePublicationPersonResult>>(
      `/publications/${id}/people/${encodeURIComponent(personId)}`,
      payload,
    ),
  )
  return result
}

export async function updatePublicationMetadata(
  id: number,
  revision: number,
  title: string,
  subtitle: string,
  info: PublicationInfo | null,
): Promise<number> {
  const result = await unwrapApiResponse(
    http.put<ApiResponse<{ newRevision: number }>>(`/publications/${id}/metadata`, {
      revision,
      title,
      subtitle,
      info,
    }),
  )
  return result.newRevision
}

export async function deletePublication(id: number): Promise<void> {
  await unwrapApiResponse(http.delete<ApiResponse<null>>(`/publications/${id}`))
}

export interface ActivityEntry {
  id: number
  username: string
  action: string
  detail: string
  createdAt: string
}

export interface ParsedActivity extends ActivityEntry {
  parsedDetail: PersonChangeEntry[] | null
}

export interface PersonChangeEntry {
  personName: string
  personId: string
  changes: FieldChange[]
}

export interface FieldChange {
  field: string
  fieldLabel: string
  old: string
  new: string
}

function tryParseDetail(detail: string): PersonChangeEntry[] | null {
  if (!detail || detail === '[]') return null
  try {
    const parsed = JSON.parse(detail)
    if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].personName) {
      return parsed
    }
    return null
  } catch {
    return null
  }
}

export async function getPublicationActivity(id: number): Promise<ParsedActivity[]> {
  const entries = await unwrapApiResponse(http.get<ApiResponse<ActivityEntry[]>>(`/publications/${id}/history`))
  return (entries || []).map(entry => ({
    ...entry,
    parsedDetail: tryParseDetail(entry.detail),
  }))
}
