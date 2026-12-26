import type { PublicationData, PublicationInfo, PublicationSettings } from '../types/family'
import { generateUlid } from './ulid'

export interface PublicationMetaSummary {
  id: string
  title: string
  subtitle: string
  personCount: number
  revision: number
  updatedAt: string
  createdAt: string
  info?: PublicationInfo
}

export interface PublicationDocumentRecord {
  id: string
  revision: number
  createdAt: string
  updatedAt: string
  publication: PublicationData
  settings: PublicationSettings
}

export interface LocalMediaPhoto {
  id: string
  publicationId: string
  title: string
  caption: string
  takenAt: string
  mimeType: string
  dataUrl: string
  personIds: string[]
  createdAt: string
}

export interface CreateMediaPhotoInput {
  publicationId: string
  title: string
  caption?: string
  takenAt?: string
  mimeType: string
  dataUrl: string
  personIds?: string[]
}

/**
 * Storage abstraction shared by Web (HTTP API) and Desktop (SQLite / IndexedDB).
 */
export interface DataAdapter {
  readonly kind: 'tauri-sqlite' | 'indexeddb' | 'http'
  listPublications(): Promise<PublicationMetaSummary[]>
  loadPublication(id: string): Promise<PublicationDocumentRecord>
  createPublication(input: {
    title: string
    subtitle?: string
    publication: PublicationData
    settings: PublicationSettings
  }): Promise<PublicationDocumentRecord>
  savePublication(
    id: string,
    publication: PublicationData,
    settings: PublicationSettings,
  ): Promise<PublicationDocumentRecord>
  deletePublication(id: string): Promise<void>
  listPhotos(publicationId: string): Promise<LocalMediaPhoto[]>
  addPhoto(input: CreateMediaPhotoInput): Promise<LocalMediaPhoto>
  deletePhoto(publicationId: string, photoId: string): Promise<void>
}

export const DEFAULT_PUBLICATION_SETTINGS: PublicationSettings = {
  paper: 'A3',
  layoutMode: 'modern',
  cardWidth: 162,
  cardRadius: 16,
  cardShadowOpacity: 12,
  cardBackgroundColor: '#ffffff',
  generationGap: 170,
  siblingGap: 88,
  partnerGap: 92,
  fontScale: 1,
  compactNameSize: 24,
  compactNameColor: '#1f2937',
  compactLineColor: '#64748b',
  zoom: 0.9,
  showCard: true,
  showBirth: true,
  showDeath: true,
  showAge: true,
  showNote: true,
  showStatus: true,
  showLineage: true,
  showPhoto: true,
  paddingX: 120,
  paddingY: 96,
}

export function createStarterPublication(title = '张氏家谱', subtitle = '现代家庭编修版'): PublicationData {
  const fatherId = `p_${generateUlid()}`
  const motherId = `p_${generateUlid()}`
  const childId = `p_${generateUlid()}`
  const familyId = `f_${generateUlid()}`

  return {
    title,
    subtitle,
    focusFamilyId: familyId,
    info: {
      description: '本地离线编修家谱，数据保存在您的设备中。',
      ancestralOrigin: '',
      hallName: '',
      familyMotto: '',
    },
    people: {
      [fatherId]: {
        id: fatherId,
        name: '张大明',
        gender: 'male',
        birth: '1965',
        birthYear: 1965,
        deceased: false,
        note: '第一代示例成员',
      },
      [motherId]: {
        id: motherId,
        name: '李梅',
        gender: 'female',
        birth: '1967',
        birthYear: 1967,
        deceased: false,
        note: '',
      },
      [childId]: {
        id: childId,
        name: '张强',
        gender: 'male',
        birth: '1992',
        birthYear: 1992,
        deceased: false,
        note: '',
      },
    },
    families: {
      [familyId]: {
        id: familyId,
        adults: [fatherId, motherId],
        children: [childId],
      },
    },
  }
}
