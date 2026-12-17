import http, { unwrapApiResponse } from './http'
import type { PublicRequestConfig } from './http'
import type { ApiResponse } from '../types/api'
import type { PublicationData, PublicationSettings } from '../types/family'

/**
 * 公开分享接口客户端。
 *
 * 分享页允许匿名访问，因此这里统一走 `http` 实例并携带 `skipAuth`：
 * - 请求拦截器不会注入 Authorization（避免携带本地残留 token）
 * - 响应拦截器不会触发 401 刷新/跳转登录，也不会派发全局冲突事件
 *
 * 复用 `http` 的好处是 baseURL 解析与错误对象形态保持一致，
 * 这样调用方（ShareView）仍可通过 `error.response.status` 区分 404/410。
 */
const publicRequest = { skipAuth: true } as PublicRequestConfig

export interface SharePayload {
  publication: PublicationData
  settings?: Partial<PublicationSettings>
}

export interface ShareMeta {
  title?: string
  subtitle?: string
  expiresAt?: string
  allowExport?: boolean
}

export async function getSharePublication(token: string): Promise<SharePayload> {
  return unwrapApiResponse(http.get<ApiResponse<SharePayload>>(`/shares/${token}`, publicRequest))
}

export async function getShareMeta(token: string): Promise<ShareMeta> {
  return unwrapApiResponse(http.get<ApiResponse<ShareMeta>>(`/shares/${token}/meta`, publicRequest))
}

export function getSharePhotoUrl(token: string, photoId: number): string {
  return `/api/shares/${token}/photos/${photoId}`
}

/**
 * 把人物头像里的同源私有照片地址改写成分享代理地址。
 * 按 pathname 解析，带 ?v=2 等缓存参数或片段时也能正确提取照片 ID。
 */
export function resolveSharePhotoUrl(token: string, avatarUrl: string | undefined): string | undefined {
  if (!avatarUrl) return avatarUrl
  try {
    const parsed = new URL(avatarUrl, window.location.origin)
    if (parsed.origin !== window.location.origin) return avatarUrl
    const match = parsed.pathname.match(/^\/api\/photos\/(\d+)\/?$/)
    return match ? getSharePhotoUrl(token, Number(match[1])) : avatarUrl
  } catch {
    return avatarUrl
  }
}
