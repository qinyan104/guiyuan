import type { InjectionKey, Ref } from 'vue'
import type { PublicationState } from '../composables/usePublicationState'
import type { EditorHistory } from '../features/history/useEditorHistory'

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
  showImperialSuccession: boolean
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

export interface DraftPackage {
  version: typeof DRAFT_PACKAGE_VERSION
  savedAt: string
  publication: PublicationData
  settings: PublicationSettings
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

// ─── Dependency Injection ─────────────────────────────────────

export type PublicationAccessRole = 'OWNER' | 'EDITOR' | 'VIEWER'

export interface PublicationContext {
  pub: PublicationState

  history: EditorHistory

  /** 当前用户对该族谱的访问角色；未加载完成时为 null。 */
  currentAccessRole: Ref<PublicationAccessRole | null>

  /** 查看者只读模式：所有写入入口都应据此禁用。 */
  isReadOnly: Ref<boolean>

  /** 采用服务端人物快照期间，编辑器应暂停派生字段回写。 */
  isApplyingServerPerson?: Readonly<Ref<boolean>>

  syncStatus: Ref<'saved' | 'pending' | 'syncing' | 'error' | 'conflict'>

  saveToServer: () => Promise<void>

  markDirty?: () => void

  reloadFromServer?: () => Promise<void>

  serverPublicationId: Ref<number | null>

  /** 内置范本预览模式：非空表示当前数据来自内置范本，而非服务器族谱。 */
  sampleId?: Ref<string | null>

  viewportPan: Ref<{ x: number; y: number }>
}

export const PUBLICATION_CONTEXT_KEY: InjectionKey<PublicationContext> = Symbol('publication-context')
