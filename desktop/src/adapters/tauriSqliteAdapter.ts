import { invoke } from '@tauri-apps/api/core'
import type {
  CreateMediaPhotoInput,
  DataAdapter,
  LocalMediaPhoto,
  PublicationData,
  PublicationDocumentRecord,
  PublicationMetaSummary,
  PublicationSettings,
} from '@guiyuan/core'

export class TauriSqliteDataAdapter implements DataAdapter {
  readonly kind = 'tauri-sqlite' as const

  async listPublications(): Promise<PublicationMetaSummary[]> {
    return invoke<PublicationMetaSummary[]>('list_publications')
  }

  async loadPublication(id: string): Promise<PublicationDocumentRecord> {
    return invoke<PublicationDocumentRecord>('load_publication', { id })
  }

  async createPublication(input: {
    title: string
    subtitle?: string
    publication: PublicationData
    settings: PublicationSettings
  }): Promise<PublicationDocumentRecord> {
    return invoke<PublicationDocumentRecord>('create_publication', {
      payload: {
        title: input.title,
        subtitle: input.subtitle ?? '',
        publication: input.publication,
        settings: input.settings,
      },
    })
  }

  async savePublication(
    id: string,
    publication: PublicationData,
    settings: PublicationSettings,
  ): Promise<PublicationDocumentRecord> {
    return invoke<PublicationDocumentRecord>('save_publication', {
      payload: { id, publication, settings },
    })
  }

  async deletePublication(id: string): Promise<void> {
    await invoke<void>('delete_publication', { id })
  }

  async listPhotos(publicationId: string): Promise<LocalMediaPhoto[]> {
    return invoke<LocalMediaPhoto[]>('list_photos', { publicationId })
  }

  async addPhoto(input: CreateMediaPhotoInput): Promise<LocalMediaPhoto> {
    return invoke<LocalMediaPhoto>('add_photo', {
      payload: {
        publicationId: input.publicationId,
        title: input.title,
        caption: input.caption ?? '',
        takenAt: input.takenAt ?? '',
        mimeType: input.mimeType,
        dataUrl: input.dataUrl,
        personIds: input.personIds ?? [],
      },
    })
  }

  async deletePhoto(publicationId: string, photoId: string): Promise<void> {
    await invoke<void>('delete_photo', { publicationId, photoId })
  }
}
