export type Gender = 'male' | 'female' | 'unknown'
export type CalendarType = 'solar' | 'lunar' | 'unknown'
export type PublicationPaper = 'A4' | 'A3'
export type FamilyBranchMode = 'married-out' | 'uxorilocal'
export type ChildRelationType = 'biological' | 'adoptive' | 'foster' | 'co_heir'
export type AdultRelationType = 'primary' | 'remarried'

export interface MountSummary {
  publicationId: number
  publicationTitle?: string
  personCount: number
  latestRevision?: number
}

export interface MountPointTarget {
  publicationId: number
  publicationTitle?: string
  rootPersonId?: number
  rootPersonName?: string
  mountSummary?: MountSummary
}

export interface Person {
  id: string
  dbId?: number
  name: string
  gender: Gender
  birth?: string
  death?: string
  birthYear?: number
  deathYear?: number
  birthCalendar?: CalendarType
  deathCalendar?: CalendarType
  deceased?: boolean
  age?: string
  titleName?: string
  clan?: string
  note?: string
  avatarUrl?: string
  highlightRole?: 'emperor' | 'heir' | 'consort'
  isMountPoint?: boolean
  mountPointTarget?: MountPointTarget
  primaryParentFamilyId?: string
  /** 服务端人物行级版本号；仅用于单人物原子保存的并发校验，不参与业务渲染。 */
  rowVersion?: number
}

export interface FamilyUnit {
  id: string
  adults: string[]
  children: string[]
  branchMode?: FamilyBranchMode
  childRelations?: Record<string, ChildRelationType>
  adultRelations?: Record<string, AdultRelationType>
}

export interface PublicationInfo {
  description?: string
  ancestralOrigin?: string
  hallName?: string
  familyMotto?: string
  revisionNotes?: string
}

export interface PublicationData {
  title: string
  subtitle: string
  focusFamilyId: string
  people: Record<string, Person>
  families: Record<string, FamilyUnit>
  info?: PublicationInfo
  revision?: number
}

export interface PublicationSettings {
  paper: PublicationPaper
  layoutMode: 'modern' | 'su' | 'ou'
  cardWidth: number
  cardRadius: number
  cardShadowOpacity: number
  cardBackgroundColor: string
  generationGap: number
  siblingGap: number
  partnerGap: number
  fontScale: number
  compactNameSize: number
  compactNameColor: string
  compactLineColor: string
  zoom: number
  showCard: boolean
  showBirth: boolean
  showDeath: boolean
  showAge: boolean
  showNote: boolean
  showStatus: boolean
  showLineage: boolean
  showPhoto: boolean
  paddingX: number
  paddingY: number
}

export interface PositionedCard {
  personId: string
  x: number
  y: number
  width: number
  height: number
  lineageRole?: 'married-out' | 'uxorilocal' | 'in-law'
  relationBadge?: string
}

export interface LineSegment {
  x1: number
  y1: number
  x2: number
  y2: number
  type?: 'spousal' | 'parent-child'
}

export interface PublicationLayout {
  width: number
  height: number
  cards: PositionedCard[]
  lines: LineSegment[]
  displayedPeople: number
  generationCount: number
  pageCount: number
  paperPixelWidth: number
  paperPixelHeight: number
  titleAreaHeight: number
}

export const DRAFT_PACKAGE_VERSION = 1

/** 便携草稿中内嵌的相册照片（照片本体为 data URL，标签随照片一起迁移）。 */
export interface DraftGalleryPhotoTag {
  personId: string
  personName: string
  posX: number
  posY: number
}

export interface DraftGalleryPhoto {
  title: string
  takenYear: number | null
  takenDate: string
  location: string
  story: string
  mimeType: string
  dataUrl: string
  tags: DraftGalleryPhotoTag[]
}

export interface DraftPackage {
  version: typeof DRAFT_PACKAGE_VERSION
  savedAt: string
  publication: PublicationData
  settings: PublicationSettings
  /** 可选：旧版 JSON 草稿没有该字段；导入到已有族谱时会把这些相册照片追加进去。 */
  galleryPhotos?: DraftGalleryPhoto[]
}

export interface LocalDraftState extends DraftPackage {
  selectedPersonId?: string
}

export type ValidationIssueCode =
  | 'invalid-json'
  | 'invalid-root'
  | 'missing-publication'
  | 'missing-settings'
  | 'missing-people'
  | 'missing-families'
  | 'missing-focus-family'
  | 'invalid-person'
  | 'invalid-family'
  | 'missing-person-reference'
  | 'duplicate-family-member'
  | 'invalid-settings'
  | 'invalid-gallery'
  | 'unsupported-draft-version'
  | 'operation-conflict'
  | 'cross-family-duplicate-adult'
  | 'cross-family-duplicate-child'

export interface ValidationIssue {
  code: ValidationIssueCode
  message: string
  path: string
}

export type ValidationResult<T> =
  | {
      ok: true
      value: T
    }
  | {
      ok: false
      issues: ValidationIssue[]
    }

export interface PublicationOperationPayload {
  publication: PublicationData
  selectedPersonId: string
  focusFamilyId: string
  historyLabel: string
}

export type PublicationOperationResult = ValidationResult<PublicationOperationPayload>
