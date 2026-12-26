import {
  createStarterPublication,
  DEFAULT_PUBLICATION_SETTINGS,
  generateUlid,
  type CreateMediaPhotoInput,
  type DataAdapter,
  type LocalMediaPhoto,
  type PublicationData,
  type PublicationDocumentRecord,
  type PublicationMetaSummary,
  type PublicationSettings,
} from '@guiyuan/core'

const DB_NAME = 'guiyuan_desktop_v2'
const DB_VERSION = 1
const STORE_PUBLICATIONS = 'publications'
const STORE_PHOTOS = 'photos'

function toSummary(record: PublicationDocumentRecord): PublicationMetaSummary {
  return {
    id: record.id,
    title: record.publication.title || '未命名族谱',
    subtitle: record.publication.subtitle || '',
    personCount: Object.keys(record.publication.people || {}).length,
    revision: record.revision,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    info: record.publication.info,
  }
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export class MemoryDataAdapter implements DataAdapter {
  readonly kind = 'indexeddb' as const
  private publications = new Map<string, PublicationDocumentRecord>()
  private photos = new Map<string, LocalMediaPhoto>()

  async listPublications(): Promise<PublicationMetaSummary[]> {
    return Array.from(this.publications.values())
      .map(toSummary)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  async loadPublication(id: string): Promise<PublicationDocumentRecord> {
    const found = this.publications.get(id)
    if (!found) throw new Error(`未找到族谱：${id}`)
    return clone(found)
  }

  async createPublication(input: {
    title: string
    subtitle?: string
    publication: PublicationData
    settings: PublicationSettings
  }): Promise<PublicationDocumentRecord> {
    const now = new Date().toISOString()
    const id = `pub_${generateUlid()}`
    const pub = clone(input.publication)
    pub.title = input.title || pub.title || '未命名族谱'
    pub.subtitle = input.subtitle ?? pub.subtitle ?? ''
    const record: PublicationDocumentRecord = {
      id,
      revision: 1,
      createdAt: now,
      updatedAt: now,
      publication: pub,
      settings: clone(input.settings),
    }
    this.publications.set(id, record)
    return clone(record)
  }

  async savePublication(
    id: string,
    publication: PublicationData,
    settings: PublicationSettings,
  ): Promise<PublicationDocumentRecord> {
    const existing = this.publications.get(id)
    if (!existing) throw new Error(`未找到族谱：${id}`)
    const next: PublicationDocumentRecord = {
      id,
      revision: existing.revision + 1,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
      publication: clone(publication),
      settings: clone(settings),
    }
    this.publications.set(id, next)
    return clone(next)
  }

  async deletePublication(id: string): Promise<void> {
    this.publications.delete(id)
    for (const [photoId, photo] of this.photos.entries()) {
      if (photo.publicationId === id) {
        this.photos.delete(photoId)
      }
    }
  }

  async listPhotos(publicationId: string): Promise<LocalMediaPhoto[]> {
    return Array.from(this.photos.values())
      .filter(p => p.publicationId === publicationId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone)
  }

  async addPhoto(input: CreateMediaPhotoInput): Promise<LocalMediaPhoto> {
    const photo: LocalMediaPhoto = {
      id: `pho_${generateUlid()}`,
      publicationId: input.publicationId,
      title: input.title || '家族照片',
      caption: input.caption ?? '',
      takenAt: input.takenAt ?? '',
      mimeType: input.mimeType,
      dataUrl: input.dataUrl,
      personIds: [...(input.personIds ?? [])],
      createdAt: new Date().toISOString(),
    }
    this.photos.set(photo.id, photo)
    return clone(photo)
  }

  async deletePhoto(publicationId: string, photoId: string): Promise<void> {
    const existing = this.photos.get(photoId)
    if (existing && existing.publicationId === publicationId) {
      this.photos.delete(photoId)
    }
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_PUBLICATIONS)) {
        db.createObjectStore(STORE_PUBLICATIONS, { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains(STORE_PHOTOS)) {
        const photoStore = db.createObjectStore(STORE_PHOTOS, { keyPath: 'id' })
        photoStore.createIndex('publicationId', 'publicationId', { unique: false })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('无法打开本地 IndexedDB'))
  })
}

function txRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('本地存储请求失败'))
  })
}

export class IndexedDbDataAdapter implements DataAdapter {
  readonly kind = 'indexeddb' as const

  async listPublications(): Promise<PublicationMetaSummary[]> {
    const db = await openDb()
    try {
      const tx = db.transaction(STORE_PUBLICATIONS, 'readonly')
      const all = await txRequest<PublicationDocumentRecord[]>(tx.objectStore(STORE_PUBLICATIONS).getAll())
      return all.map(toSummary).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    } finally {
      db.close()
    }
  }

  async loadPublication(id: string): Promise<PublicationDocumentRecord> {
    const db = await openDb()
    try {
      const tx = db.transaction(STORE_PUBLICATIONS, 'readonly')
      const found = await txRequest<PublicationDocumentRecord | undefined>(tx.objectStore(STORE_PUBLICATIONS).get(id))
      if (!found) throw new Error(`未找到族谱：${id}`)
      return found
    } finally {
      db.close()
    }
  }

  async createPublication(input: {
    title: string
    subtitle?: string
    publication: PublicationData
    settings: PublicationSettings
  }): Promise<PublicationDocumentRecord> {
    const db = await openDb()
    try {
      const now = new Date().toISOString()
      const pub = clone(input.publication)
      pub.title = input.title || pub.title || '未命名族谱'
      pub.subtitle = input.subtitle ?? pub.subtitle ?? ''
      const record: PublicationDocumentRecord = {
        id: `pub_${generateUlid()}`,
        revision: 1,
        createdAt: now,
        updatedAt: now,
        publication: pub,
        settings: clone(input.settings),
      }
      const tx = db.transaction(STORE_PUBLICATIONS, 'readwrite')
      await txRequest(tx.objectStore(STORE_PUBLICATIONS).put(record))
      return record
    } finally {
      db.close()
    }
  }

  async savePublication(
    id: string,
    publication: PublicationData,
    settings: PublicationSettings,
  ): Promise<PublicationDocumentRecord> {
    const existing = await this.loadPublication(id)
    const next: PublicationDocumentRecord = {
      id,
      revision: existing.revision + 1,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
      publication: clone(publication),
      settings: clone(settings),
    }
    const db = await openDb()
    try {
      const tx = db.transaction(STORE_PUBLICATIONS, 'readwrite')
      await txRequest(tx.objectStore(STORE_PUBLICATIONS).put(next))
      return next
    } finally {
      db.close()
    }
  }

  async deletePublication(id: string): Promise<void> {
    const photos = await this.listPhotos(id)
    const db = await openDb()
    try {
      const tx = db.transaction([STORE_PUBLICATIONS, STORE_PHOTOS], 'readwrite')
      tx.objectStore(STORE_PUBLICATIONS).delete(id)
      const photoStore = tx.objectStore(STORE_PHOTOS)
      for (const p of photos) {
        photoStore.delete(p.id)
      }
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error ?? new Error('删除族谱失败'))
      })
    } finally {
      db.close()
    }
  }

  async listPhotos(publicationId: string): Promise<LocalMediaPhoto[]> {
    const db = await openDb()
    try {
      const tx = db.transaction(STORE_PHOTOS, 'readonly')
      const idx = tx.objectStore(STORE_PHOTOS).index('publicationId')
      const list = await txRequest<LocalMediaPhoto[]>(idx.getAll(publicationId))
      return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    } finally {
      db.close()
    }
  }

  async addPhoto(input: CreateMediaPhotoInput): Promise<LocalMediaPhoto> {
    const photo: LocalMediaPhoto = {
      id: `pho_${generateUlid()}`,
      publicationId: input.publicationId,
      title: input.title || '家族照片',
      caption: input.caption ?? '',
      takenAt: input.takenAt ?? '',
      mimeType: input.mimeType,
      dataUrl: input.dataUrl,
      personIds: [...(input.personIds ?? [])],
      createdAt: new Date().toISOString(),
    }
    const db = await openDb()
    try {
      const tx = db.transaction(STORE_PHOTOS, 'readwrite')
      await txRequest(tx.objectStore(STORE_PHOTOS).put(photo))
      return photo
    } finally {
      db.close()
    }
  }

  async deletePhoto(publicationId: string, photoId: string): Promise<void> {
    const db = await openDb()
    try {
      const tx = db.transaction(STORE_PHOTOS, 'readwrite')
      const store = tx.objectStore(STORE_PHOTOS)
      const existing = await txRequest<LocalMediaPhoto | undefined>(store.get(photoId))
      if (existing && existing.publicationId === publicationId) {
        await txRequest(store.delete(photoId))
      }
    } finally {
      db.close()
    }
  }
}

export async function ensureStarterPublication(adapter: DataAdapter): Promise<PublicationMetaSummary[]> {
  const existing = await adapter.listPublications()
  if (existing.length > 0) return existing
  const starter = createStarterPublication()
  await adapter.createPublication({
    title: starter.title,
    subtitle: starter.subtitle,
    publication: starter,
    settings: { ...DEFAULT_PUBLICATION_SETTINGS },
  })
  return adapter.listPublications()
}
