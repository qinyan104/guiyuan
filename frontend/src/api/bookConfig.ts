import {
  type BookExportConfig,
  createDefaultBookExportConfig,
  normalizeBookExportConfig,
} from '../features/book-editor/bookConfig'
import type { ApiResponse } from '../types/api'
import http, { unwrapApiResponse } from './http'

interface PublicationBookConfigPayload {
  publicationId: number
  configJson: string | null
  updatedAt: string | null
}

export interface LoadedBookConfig {
  config: BookExportConfig
  hasSavedConfig: boolean
  updatedAt: string | null
}

export async function getPublicationBookConfig(publicationId: number): Promise<LoadedBookConfig> {
  const data = await unwrapApiResponse(
    http.get<ApiResponse<PublicationBookConfigPayload>>(`/publications/${publicationId}/book-config`),
  )
  if (!data?.configJson) {
    return {
      config: createDefaultBookExportConfig(),
      hasSavedConfig: false,
      updatedAt: null,
    }
  }
  try {
    const parsed = JSON.parse(data.configJson) as unknown
    return {
      config: normalizeBookExportConfig(parsed),
      hasSavedConfig: true,
      updatedAt: data.updatedAt ?? null,
    }
  } catch {
    return {
      config: createDefaultBookExportConfig(),
      hasSavedConfig: false,
      updatedAt: null,
    }
  }
}

export async function savePublicationBookConfig(
  publicationId: number,
  config: BookExportConfig,
): Promise<{ updatedAt: string | null }> {
  const data = await unwrapApiResponse(
    http.put<ApiResponse<PublicationBookConfigPayload>>(`/publications/${publicationId}/book-config`, {
      configJson: JSON.stringify(config),
    }),
  )
  return { updatedAt: data?.updatedAt ?? null }
}
