import { createStarterPublication } from '@guiyuan/core'

export interface DesktopRequestConfig {
  method?: string
  url?: string
  data?: unknown
  params?: unknown
  headers?: unknown
}

export interface DesktopResponse<T = unknown> {
  data: T
  status: number
  statusText: string
  headers: Record<string, string>
  config: DesktopRequestConfig
}

export type DesktopRequestAdapter = (config: DesktopRequestConfig) => Promise<DesktopResponse>
import { builtinSamples } from '../data/builtinDynastySamples'
import { defaultSettings } from '../data/sampleFamily'
import type { PersonAtomicPayload } from '../features/persistence/personAtomicSave'
import { computePersonSignature, type PublicationPatchBody } from '../features/persistence/publicationPatch'
import type { ValidationFinding } from '../features/validation/validationApi'
import { findUnreachedPeople } from '../lib/unreachedPeople'
import type { Person, PublicationData, PublicationInfo, PublicationSettings } from '../types/family'
import type { ConsistencyIssue, ConsistencyReport } from './admin'
import { DesktopCommandError, isDemoMode, isTauriDesktop, tauriInvoke } from './desktopMode'
import type { FamilyPhotoItem, FamilyPhotoTagItem } from './gallery'
import type { PublicationLoadResult, PublicationSummary } from './publication'

interface StoredPublication {
  /** 存储端私有，随完整备份保存，不随文档下发。 */
  deletedPersonVersions?: Record<string, number>
  id: number
  revision: number
  title: string
  subtitle: string
  info?: PublicationInfo | null
  publication: PublicationData
  settings: PublicationSettings
  createdAt: string
  updatedAt: string
}

interface StoredPersonPhoto {
  id: number
  publicationId: number
  personId: string
  mimeType: string
  dataUrl: string
}

interface StoredGalleryPhoto extends FamilyPhotoItem {
  mimeType: string
  dataUrl: string
}

export interface DesktopStorageBackend {
  listPublications(): Promise<PublicationSummary[]>
  loadPublication(id: number): Promise<PublicationLoadResult>
  createPublication(payload: {
    title: string
    subtitle: string
    publication: PublicationData
    settings: PublicationSettings
    info?: PublicationInfo | null
  }): Promise<{ id: number }>
  savePublication(
    id: number,
    payload: {
      title: string
      subtitle: string
      publication: PublicationData
      settings: PublicationSettings
      info?: PublicationInfo | null
      /** 整谱乐观锁：必须等于数据库当前 revision，否则以 409 拒绝。 */
      expectedRevision?: number
      /** 人物行级乐观锁：与 expectedPersonVersion 一起传入时只校验该人物。 */
      expectedPersonId?: string
      expectedPersonVersion?: number
    },
  ): Promise<{ newRevision: number; personVersions: Record<string, number> }>
  deletePublication(id: number): Promise<void>
  uploadPersonPhoto(payload: {
    publicationId: number
    personId: string
    mimeType: string
    dataUrl: string
  }): Promise<{ id: number }>
  getPersonPhoto(photoId: number): Promise<{ mimeType: string; dataUrl: string }>
  listGalleryPhotos(pubId: number): Promise<FamilyPhotoItem[]>
  uploadGalleryPhoto(
    pubId: number,
    payload: {
      title: string
      takenYear: number | null
      takenDate: string
      location: string
      story: string
      mimeType: string
      dataUrl: string
    },
  ): Promise<FamilyPhotoItem>
  updateGalleryPhoto(
    pubId: number,
    photoId: number,
    payload: {
      title?: string
      takenYear?: number | null
      takenDate?: string
      location?: string
      story?: string
    },
  ): Promise<FamilyPhotoItem>
  deleteGalleryPhoto(pubId: number, photoId: number): Promise<void>
  getGalleryPhotoImage(pubId: number, photoId: number): Promise<{ mimeType: string; dataUrl: string }>
  addGalleryTag(
    pubId: number,
    photoId: number,
    payload: { personId: string; personName: string; posX: number; posY: number },
  ): Promise<FamilyPhotoTagItem>
  deleteGalleryTag(pubId: number, photoId: number, tagId: number): Promise<void>
  exportSqlBackup(): Promise<string>
  restoreSqlBackup(sql: string): Promise<string>
  /** 完整备份（数据库 + 全部照片文件）的 JSON 文本。 */
  exportFullBackup(): Promise<string>
  restoreFullBackup(payload: string): Promise<string>
  getAppMeta(key: string): Promise<string | null>
  setAppMeta(key: string, value: string): Promise<void>
}

const STARTER_SEEDED_META_KEY = 'starter_seeded'
const FULL_BACKUP_FORMAT = 'guiyuan-desktop-backup'
const FULL_BACKUP_VERSION = 1
const CONFLICT_REVISION_MESSAGE = '数据已过期，请刷新页面。'
const CONFLICT_PERSON_MESSAGE = '该人物已被他人修改，请刷新后重试。'

interface SavePublicationRequest {
  title: string
  subtitle: string
  publication: PublicationData
  settings: PublicationSettings
  info?: PublicationInfo | null
  expectedRevision?: number
  expectedPersonId?: string
  expectedPersonVersion?: number
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/** 与 SQLite 的资料白名单一致；身份、家庭和挂载字段只取当前记录。 */
const profileFields = [
  'name',
  'gender',
  'birth',
  'death',
  'birthYear',
  'deathYear',
  'birthCalendar',
  'deathCalendar',
  'deceased',
  'age',
  'titleName',
  'clan',
  'note',
  'highlightRole',
  'avatarUrl',
] as const satisfies readonly Exclude<keyof PersonAtomicPayload, 'expectedPersonVersion'>[]

function mergePersonProfile(stored: Person, incoming: Person, version: number): Person {
  // 资料为完整快照，清空的可选字段在 JSON 序列化时省略。
  const profile = Object.fromEntries(profileFields.map(field => [field, incoming[field]]))
  return clone({ ...stored, ...profile, rowVersion: version })
}

function requirePeople(people: PublicationData['people']) {
  if (!people || typeof people !== 'object' || Array.isArray(people)) throw new Error('人物表无效')
}

function requireProfile(person: Person, previous?: Person) {
  if (typeof person?.name !== 'string' || !person.name.trim()) throw new Error('人物姓名无效')
  // 旧版人物可能没有性别，但不能用残缺的资料抹掉已有性别。
  if (person.gender === undefined && previous?.gender === undefined) return
  if (!['male', 'female', 'unknown'].includes(person.gender)) throw new Error('人物性别无效')
}

function checkedVersion(version: number): number {
  if (!Number.isSafeInteger(version) || version < 0) throw new Error('版本号无效或已溢出')
  return version
}

function nextVersion(version: number) {
  checkedVersion(version)
  return checkedVersion(version + 1)
}

function storedVersion(person: Person) {
  return person.rowVersion === undefined ? 1 : checkedVersion(person.rowVersion)
}

function assignPersonVersions(existing: StoredPublication, people: PublicationData['people']) {
  const current = existing.publication.people
  const deleted = new Map(Object.entries(existing.deletedPersonVersions ?? {}))
  for (const [id, person] of Object.entries(current)) {
    if (!Object.hasOwn(people, id)) deleted.set(id, storedVersion(person))
  }
  const versions = new Map<string, number>()
  for (const [id, person] of Object.entries(people)) {
    const previous = Object.hasOwn(current, id) ? current[id] : undefined
    requireProfile(person, previous)
    if (previous) {
      const changed = computePersonSignature(previous) !== computePersonSignature(person)
      person.rowVersion = checkedVersion(storedVersion(previous) + (changed ? 1 : 0))
    } else {
      const last = deleted.get(id)
      person.rowVersion = last === undefined ? 1 : nextVersion(last)
    }
    deleted.delete(id)
    versions.set(id, person.rowVersion)
  }
  return { personVersions: Object.fromEntries(versions), deletedPersonVersions: Object.fromEntries(deleted) }
}

function toSummary(record: StoredPublication): PublicationSummary {
  return {
    id: record.id,
    revision: record.revision,
    title: record.title || record.publication.title || '未命名族谱',
    subtitle: record.subtitle || record.publication.subtitle || '',
    description: record.info?.description || record.publication.info?.description || '',
    info: record.info ?? record.publication.info,
    accessRole: 'OWNER',
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    lastUpdatedBy: '本地用户',
  }
}

export const DEMO_STORAGE_KEY = 'guiyuan-demo-state-v1'

export interface MemoryDesktopBackendOptions {
  /** 可选：将内存状态持久化到浏览器 localStorage（仅用于静态演示模式）。 */
  persistKey?: string
  /** 可选：首次启动时预装全部 6 个官方范本。 */
  seedAllSamples?: boolean
}

export function resetDemoStorage(): void {
  try {
    globalThis.localStorage?.removeItem(DEMO_STORAGE_KEY)
  } catch {
    // 隐私模式或禁用存储时忽略
  }
  globalThis.location?.reload()
}

export class MemoryDesktopBackend implements DesktopStorageBackend {
  private nextPubId = 1
  private nextPhotoId = 1
  private nextGalleryId = 1
  private nextTagId = 1
  private pubSeeded = false
  private meta = new Map<string, string>()
  private pubs = new Map<number, StoredPublication>()
  private personPhotos = new Map<number, StoredPersonPhoto>()
  private galleryPhotos = new Map<number, StoredGalleryPhoto>()
  private readonly persistKey?: string
  private readonly seedAllSamples: boolean

  constructor(options?: MemoryDesktopBackendOptions) {
    this.persistKey = options?.persistKey
    this.seedAllSamples = Boolean(options?.seedAllSamples)
    this.hydrate()
  }

  private hydrate() {
    if (!this.persistKey || typeof globalThis.localStorage === 'undefined') return
    try {
      const raw = globalThis.localStorage.getItem(this.persistKey)
      if (!raw) return
      const snapshot = JSON.parse(raw) as {
        nextPubId?: number
        nextPhotoId?: number
        nextGalleryId?: number
        nextTagId?: number
        pubSeeded?: boolean
        meta?: Array<[string, string]>
        pubs?: Array<[number, StoredPublication]>
      }
      if (typeof snapshot.nextPubId === 'number') this.nextPubId = snapshot.nextPubId
      if (typeof snapshot.nextPhotoId === 'number') this.nextPhotoId = snapshot.nextPhotoId
      if (typeof snapshot.nextGalleryId === 'number') this.nextGalleryId = snapshot.nextGalleryId
      if (typeof snapshot.nextTagId === 'number') this.nextTagId = snapshot.nextTagId
      this.pubSeeded = Boolean(snapshot.pubSeeded)
      if (Array.isArray(snapshot.meta)) this.meta = new Map(snapshot.meta)
      if (Array.isArray(snapshot.pubs)) this.pubs = new Map(snapshot.pubs)
    } catch {
      // 损坏的本地缓存直接丢弃，后续重新预置范本
    }
  }

  private persist() {
    if (!this.persistKey || typeof globalThis.localStorage === 'undefined') return
    try {
      const payload = {
        nextPubId: this.nextPubId,
        nextPhotoId: this.nextPhotoId,
        nextGalleryId: this.nextGalleryId,
        nextTagId: this.nextTagId,
        pubSeeded: this.pubSeeded,
        meta: Array.from(this.meta.entries()),
        pubs: Array.from(this.pubs.entries()),
      }
      globalThis.localStorage.setItem(this.persistKey, JSON.stringify(payload))
    } catch {
      // localStorage 配额满时静默退回纯内存，不阻断页面操作
    }
  }

  /** 首次启动时创建示例族谱；用户删光族谱后不再复活。 */
  private ensureSeeded() {
    if (this.pubSeeded || this.pubs.size > 0) return
    this.pubSeeded = true
    const baseTime = Date.now()
    if (this.seedAllSamples) {
      // 按倒序写入 updatedAt，保证列表默认把《唐朝帝王世系图》等代表范本排在最前
      const ordered = [...builtinSamples].reverse()
      ordered.forEach((sample, index) => {
        const pub = clone(sample.publication)
        const id = this.nextPubId++
        const ts = new Date(baseTime + index * 1000).toISOString()
        this.pubs.set(id, {
          id,
          revision: 1,
          title: pub.title || sample.label,
          subtitle: pub.subtitle ?? '',
          info: pub.info ?? null,
          publication: pub,
          settings: { ...defaultSettings },
          createdAt: ts,
          updatedAt: ts,
        })
      })
      this.persist()
      return
    }
    const now = new Date(baseTime).toISOString()
    const starter = createStarterPublication('张氏家谱', '本地离线版')
    const id = this.nextPubId++
    this.pubs.set(id, {
      id,
      revision: 1,
      title: starter.title,
      subtitle: starter.subtitle,
      info: starter.info ?? null,
      publication: starter,
      settings: { ...defaultSettings },
      createdAt: now,
      updatedAt: now,
    })
    this.persist()
  }

  async listPublications(): Promise<PublicationSummary[]> {
    this.ensureSeeded()
    return Array.from(this.pubs.values())
      .map(toSummary)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  async loadPublication(id: number): Promise<PublicationLoadResult> {
    this.ensureSeeded()
    const found = this.pubs.get(id)
    if (!found) throw new Error(`未找到族谱 #${id}`)
    return {
      id: found.id,
      revision: found.revision,
      publication: clone(found.publication),
      settings: clone(found.settings),
      accessRole: 'OWNER',
    }
  }

  async createPublication(payload: {
    title: string
    subtitle: string
    publication: PublicationData
    settings: PublicationSettings
    info?: PublicationInfo | null
  }): Promise<{ id: number }> {
    const now = new Date().toISOString()
    const id = this.nextPubId++
    const pub = clone(payload.publication)
    Reflect.deleteProperty(pub, '__deletedPersonVersions')
    pub.title = payload.title || pub.title || '未命名族谱'
    pub.subtitle = payload.subtitle ?? pub.subtitle ?? ''
    if (payload.info) pub.info = clone(payload.info)
    this.pubs.set(id, {
      id,
      revision: 1,
      title: pub.title,
      subtitle: pub.subtitle,
      info: pub.info ?? null,
      publication: pub,
      settings: { ...defaultSettings, ...clone(payload.settings) },
      createdAt: now,
      updatedAt: now,
    })
    this.persist()
    return { id }
  }

  async savePublication(
    id: number,
    payload: SavePublicationRequest,
  ): Promise<{ newRevision: number; personVersions: Record<string, number> }> {
    const existing = this.pubs.get(id)
    if (!existing) throw new Error(`未找到族谱 #${id}`)

    if (typeof payload.expectedRevision === 'number' && payload.expectedRevision !== existing.revision) {
      throw new DesktopCommandError(409, CONFLICT_REVISION_MESSAGE)
    }
    requirePeople(existing.publication.people)
    requirePeople(payload.publication.people)
    const nextRevision = nextVersion(existing.revision)
    const { expectedPersonId: personId, expectedPersonVersion } = payload
    if (personId !== undefined || expectedPersonVersion !== undefined) {
      if (!personId || typeof expectedPersonVersion !== 'number') throw new Error('缺少人物标识或版本号')
      const stored = existing.publication.people[personId]
      const incoming = payload.publication.people[personId]
      if (!Object.hasOwn(existing.publication.people, personId) || !stored || !incoming)
        throw new Error(`未找到人物：${personId}`)
      checkedVersion(expectedPersonVersion)
      const currentVersion = storedVersion(stored)
      if (currentVersion !== expectedPersonVersion) {
        throw new DesktopCommandError(409, CONFLICT_PERSON_MESSAGE, {
          personId,
          personVersion: currentVersion,
          person: clone({ ...stored, rowVersion: currentVersion }),
        })
      }
      requireProfile(incoming, stored)
      const version = checkedVersion(currentVersion + 1)
      existing.publication.people[personId] = mergePersonProfile(stored, incoming, version)
      existing.revision = nextRevision
      existing.updatedAt = new Date().toISOString()
      this.persist()
      return { newRevision: nextRevision, personVersions: { [personId]: version } }
    }

    const pub = clone(payload.publication)
    Reflect.deleteProperty(pub, '__deletedPersonVersions')
    const { personVersions, deletedPersonVersions } = assignPersonVersions(existing, pub.people)
    pub.title = payload.title || pub.title || existing.title
    pub.subtitle = payload.subtitle ?? pub.subtitle ?? ''
    // undefined = 保留原有 info；null = 清空；有值 = 覆盖。
    if (payload.info !== undefined) {
      pub.info = payload.info ? clone(payload.info) : undefined
    }
    this.pubs.set(id, {
      ...existing,
      deletedPersonVersions,
      revision: nextRevision,
      title: pub.title,
      subtitle: pub.subtitle,
      info: payload.info !== undefined ? (pub.info ?? null) : existing.info,
      publication: pub,
      settings: { ...defaultSettings, ...clone(payload.settings) },
      updatedAt: new Date().toISOString(),
    })
    this.persist()
    return { newRevision: nextRevision, personVersions }
  }

  async deletePublication(id: number): Promise<void> {
    this.pubs.delete(id)
    for (const [pid, photo] of this.personPhotos.entries()) {
      if (photo.publicationId === id) this.personPhotos.delete(pid)
    }
    for (const [gid, photo] of this.galleryPhotos.entries()) {
      if (photo.publicationId === id) this.galleryPhotos.delete(gid)
    }
    this.persist()
  }

  async uploadPersonPhoto(payload: {
    publicationId: number
    personId: string
    mimeType: string
    dataUrl: string
  }): Promise<{ id: number }> {
    const id = this.nextPhotoId++
    this.personPhotos.set(id, { id, ...payload })
    return { id }
  }

  async getPersonPhoto(photoId: number): Promise<{ mimeType: string; dataUrl: string }> {
    const found = this.personPhotos.get(photoId)
    if (!found) throw new Error(`未找到照片 #${photoId}`)
    return { mimeType: found.mimeType, dataUrl: found.dataUrl }
  }

  async listGalleryPhotos(pubId: number): Promise<FamilyPhotoItem[]> {
    return Array.from(this.galleryPhotos.values())
      .filter(p => p.publicationId === pubId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(({ mimeType: _m, dataUrl: _d, ...item }) => clone(item))
  }

  async uploadGalleryPhoto(
    pubId: number,
    payload: {
      title: string
      takenYear: number | null
      takenDate: string
      location: string
      story: string
      mimeType: string
      dataUrl: string
    },
  ): Promise<FamilyPhotoItem> {
    const id = this.nextGalleryId++
    const stored: StoredGalleryPhoto = {
      id,
      publicationId: pubId,
      imageUrl: `/api/publications/${pubId}/gallery/${id}/image`,
      title: payload.title || '家族照片',
      takenYear: payload.takenYear,
      takenDate: payload.takenDate,
      location: payload.location,
      story: payload.story,
      uploadedBy: '本地用户',
      createdAt: new Date().toISOString(),
      tags: [],
      mimeType: payload.mimeType,
      dataUrl: payload.dataUrl,
    }
    this.galleryPhotos.set(id, stored)
    const { mimeType: _m, dataUrl: _d, ...item } = stored
    return clone(item)
  }

  async updateGalleryPhoto(
    pubId: number,
    photoId: number,
    payload: {
      title?: string
      takenYear?: number | null
      takenDate?: string
      location?: string
      story?: string
    },
  ): Promise<FamilyPhotoItem> {
    const existing = this.galleryPhotos.get(photoId)
    if (!existing || existing.publicationId !== pubId) throw new Error('未找到相册照片')
    Object.assign(existing, payload)
    const { mimeType: _m, dataUrl: _d, ...item } = existing
    return clone(item)
  }

  async deleteGalleryPhoto(pubId: number, photoId: number): Promise<void> {
    const existing = this.galleryPhotos.get(photoId)
    if (existing && existing.publicationId === pubId) {
      this.galleryPhotos.delete(photoId)
    }
  }

  async getGalleryPhotoImage(pubId: number, photoId: number): Promise<{ mimeType: string; dataUrl: string }> {
    const existing = this.galleryPhotos.get(photoId)
    if (!existing || existing.publicationId !== pubId) throw new Error('未找到相册照片')
    return { mimeType: existing.mimeType, dataUrl: existing.dataUrl }
  }

  async addGalleryTag(
    pubId: number,
    photoId: number,
    payload: { personId: string; personName: string; posX: number; posY: number },
  ): Promise<FamilyPhotoTagItem> {
    const existing = this.galleryPhotos.get(photoId)
    if (!existing || existing.publicationId !== pubId) throw new Error('未找到相册照片')
    const tag: FamilyPhotoTagItem = { id: this.nextTagId++, ...payload }
    existing.tags.push(tag)
    return clone(tag)
  }

  async deleteGalleryTag(pubId: number, photoId: number, tagId: number): Promise<void> {
    const existing = this.galleryPhotos.get(photoId)
    if (!existing || existing.publicationId !== pubId) return
    existing.tags = existing.tags.filter(t => t.id !== tagId)
  }

  async exportSqlBackup(): Promise<string> {
    this.ensureSeeded()
    const rows = Array.from(this.pubs.values())
    return `-- Guiyuan Memory SQL Backup\n-- Publications: ${rows.length}\nBEGIN TRANSACTION;\nCOMMIT;\n`
  }

  async restoreSqlBackup(sql: string): Promise<string> {
    if (!sql.trim()) throw new Error('SQL 文件内容为空')
    return '数据库还原成功'
  }

  async exportFullBackup(): Promise<string> {
    this.ensureSeeded()
    const sql = await this.exportSqlBackup()
    return JSON.stringify({
      format: FULL_BACKUP_FORMAT,
      version: FULL_BACKUP_VERSION,
      appVersion: 'memory',
      exportedAt: new Date().toISOString(),
      schemaVersion: 2,
      sql,
      media: {},
      memoryState: {
        nextPubId: this.nextPubId,
        nextPhotoId: this.nextPhotoId,
        nextGalleryId: this.nextGalleryId,
        nextTagId: this.nextTagId,
        pubSeeded: this.pubSeeded,
        meta: Array.from(this.meta.entries()),
        pubs: Array.from(this.pubs.values()),
        personPhotos: Array.from(this.personPhotos.values()),
        galleryPhotos: Array.from(this.galleryPhotos.values()),
      },
    })
  }

  async restoreFullBackup(payload: string): Promise<string> {
    let parsed: {
      format?: unknown
      version?: unknown
      memoryState?: {
        nextPubId?: number
        nextPhotoId?: number
        nextGalleryId?: number
        nextTagId?: number
        pubSeeded?: boolean
        meta?: Array<[string, string]>
        pubs?: StoredPublication[]
        personPhotos?: StoredPersonPhoto[]
        galleryPhotos?: StoredGalleryPhoto[]
      }
    }
    try {
      parsed = JSON.parse(payload) as typeof parsed
    } catch {
      throw new Error('备份文件不是有效的归源完整备份')
    }
    if (parsed.format !== FULL_BACKUP_FORMAT) throw new Error('无法识别的备份格式')
    if (parsed.version !== FULL_BACKUP_VERSION) throw new Error(`不支持的备份版本：${String(parsed.version)}`)
    const state = parsed.memoryState
    if (!state || !Array.isArray(state.pubs)) {
      throw new Error('内存模式无法还原 SQLite 完整备份')
    }
    this.pubs = new Map(clone(state.pubs).map(pub => [pub.id, pub]))
    this.personPhotos = new Map(clone(state.personPhotos ?? []).map(photo => [photo.id, photo]))
    this.galleryPhotos = new Map(clone(state.galleryPhotos ?? []).map(photo => [photo.id, photo]))
    this.meta = new Map(clone(state.meta ?? []))
    this.nextPubId = state.nextPubId ?? this.pubs.size + 1
    this.nextPhotoId = state.nextPhotoId ?? this.personPhotos.size + 1
    this.nextGalleryId = state.nextGalleryId ?? this.galleryPhotos.size + 1
    this.nextTagId = state.nextTagId ?? 1
    this.pubSeeded = state.pubSeeded ?? this.pubs.size > 0
    return `完整备份还原成功：共 ${this.pubs.size} 部族谱`
  }

  async getAppMeta(key: string): Promise<string | null> {
    return this.meta.has(key) ? (this.meta.get(key) as string) : null
  }

  async setAppMeta(key: string, value: string): Promise<void> {
    this.meta.set(key, value)
    this.persist()
  }
}

class TauriSqliteBackend implements DesktopStorageBackend {
  async listPublications(): Promise<PublicationSummary[]> {
    const list = await tauriInvoke<PublicationSummary[]>('list_publications')
    if (list.length > 0) return list
    // 仅在首次运行（从未写过 starter_seeded 标记）时创建示例族谱；
    // 用户主动删光族谱后不再复活。
    const seeded = await tauriInvoke<string | null>('get_app_meta', { key: STARTER_SEEDED_META_KEY })
    if (seeded) return list
    const starter = createStarterPublication('张氏家谱', '本地离线版')
    await this.createPublication({
      title: starter.title,
      subtitle: starter.subtitle,
      publication: starter,
      settings: { ...defaultSettings },
      info: starter.info ?? null,
    })
    await tauriInvoke<void>('set_app_meta', { key: STARTER_SEEDED_META_KEY, value: '1' })
    return tauriInvoke<PublicationSummary[]>('list_publications')
  }

  loadPublication(id: number): Promise<PublicationLoadResult> {
    return tauriInvoke<PublicationLoadResult>('load_publication', { id })
  }

  createPublication(payload: {
    title: string
    subtitle: string
    publication: PublicationData
    settings: PublicationSettings
    info?: PublicationInfo | null
  }): Promise<{ id: number }> {
    return tauriInvoke<{ id: number }>('create_publication', { payload })
  }

  savePublication(
    id: number,
    payload: SavePublicationRequest,
  ): Promise<{ newRevision: number; personVersions: Record<string, number> }> {
    return tauriInvoke<{ newRevision: number; personVersions: Record<string, number> }>('save_publication', {
      payload: { id, ...payload },
    })
  }

  deletePublication(id: number): Promise<void> {
    return tauriInvoke<void>('delete_publication', { id })
  }

  uploadPersonPhoto(payload: {
    publicationId: number
    personId: string
    mimeType: string
    dataUrl: string
  }): Promise<{ id: number }> {
    return tauriInvoke<{ id: number }>('upload_person_photo', { payload })
  }

  getPersonPhoto(photoId: number): Promise<{ mimeType: string; dataUrl: string }> {
    return tauriInvoke<{ mimeType: string; dataUrl: string }>('get_person_photo', { photoId })
  }

  listGalleryPhotos(pubId: number): Promise<FamilyPhotoItem[]> {
    return tauriInvoke<FamilyPhotoItem[]>('list_gallery_photos', { pubId })
  }

  uploadGalleryPhoto(
    pubId: number,
    payload: {
      title: string
      takenYear: number | null
      takenDate: string
      location: string
      story: string
      mimeType: string
      dataUrl: string
    },
  ): Promise<FamilyPhotoItem> {
    return tauriInvoke<FamilyPhotoItem>('upload_gallery_photo', { payload: { pubId, ...payload } })
  }

  updateGalleryPhoto(
    pubId: number,
    photoId: number,
    payload: {
      title?: string
      takenYear?: number | null
      takenDate?: string
      location?: string
      story?: string
    },
  ): Promise<FamilyPhotoItem> {
    return tauriInvoke<FamilyPhotoItem>('update_gallery_photo', {
      payload: { pubId, photoId, ...payload },
    })
  }

  deleteGalleryPhoto(pubId: number, photoId: number): Promise<void> {
    return tauriInvoke<void>('delete_gallery_photo', { pubId, photoId })
  }

  getGalleryPhotoImage(pubId: number, photoId: number): Promise<{ mimeType: string; dataUrl: string }> {
    return tauriInvoke<{ mimeType: string; dataUrl: string }>('get_gallery_photo_image', { pubId, photoId })
  }

  addGalleryTag(
    pubId: number,
    photoId: number,
    payload: { personId: string; personName: string; posX: number; posY: number },
  ): Promise<FamilyPhotoTagItem> {
    return tauriInvoke<FamilyPhotoTagItem>('add_gallery_tag', {
      payload: { pubId, photoId, ...payload },
    })
  }

  deleteGalleryTag(pubId: number, photoId: number, tagId: number): Promise<void> {
    return tauriInvoke<void>('delete_gallery_tag', { pubId, photoId, tagId })
  }

  exportSqlBackup(): Promise<string> {
    return tauriInvoke<string>('export_sql_backup')
  }

  restoreSqlBackup(sql: string): Promise<string> {
    return tauriInvoke<string>('restore_sql_backup', { sql })
  }

  exportFullBackup(): Promise<string> {
    return tauriInvoke<string>('export_full_backup')
  }

  restoreFullBackup(payload: string): Promise<string> {
    return tauriInvoke<string>('restore_full_backup', { payload })
  }

  getAppMeta(key: string): Promise<string | null> {
    return tauriInvoke<string | null>('get_app_meta', { key })
  }

  async setAppMeta(key: string, value: string): Promise<void> {
    await tauriInvoke<void>('set_app_meta', { key, value })
  }
}

function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
    reader.onerror = () => reject(reader.error ?? new Error('读取本地文件失败'))
    reader.readAsDataURL(file)
  })
}

function dataUrlToBlob(dataUrl: string, fallbackMime: string): Blob {
  const match = dataUrl.match(/^data:([^;,]+)(?:;[^,]*)?;base64,([\s\S]*)$/)
  const b64 = (match?.[2] || '').replace(/\s+/g, '')
  if (!match || !b64) {
    throw new Error('照片数据无效或文件已丢失')
  }
  const mime = match[1] || fallbackMime || 'application/octet-stream'
  const binary = atob(b64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new Blob([bytes], { type: mime })
}

function extractYear(explicitYear?: number | null, dateText?: string | null): number | null {
  if (typeof explicitYear === 'number' && Number.isFinite(explicitYear) && explicitYear > 0) {
    return explicitYear
  }
  if (!dateText) return null
  const m = dateText.match(/(\d{4})/)
  return m ? Number(m[1]) : null
}

function validatePublicationLocally(pub: PublicationData, targetPersonId?: string): ValidationFinding[] {
  const findings: ValidationFinding[] = []
  const people = pub.people || {}
  const families = pub.families || {}

  const pushIfMatches = (finding: ValidationFinding) => {
    if (!targetPersonId || finding.personId === targetPersonId) {
      findings.push(finding)
    }
  }

  for (const person of Object.values(people) as Person[]) {
    if (!person.name || !person.name.trim()) {
      pushIfMatches({
        severity: 'ERROR',
        ruleId: 'MISSING_NAME',
        personId: person.id,
        familyId: null,
        message: '存在未填写姓名的人物节点',
        suggestion: '请打开人物编辑器补充姓名',
      })
    }

    const birthYear = extractYear(person.birthYear, person.birth)
    const deathYear = extractYear(person.deathYear, person.death)
    if (birthYear !== null && deathYear !== null) {
      if (deathYear < birthYear) {
        pushIfMatches({
          severity: 'ERROR',
          ruleId: 'DEATH_BEFORE_BIRTH',
          personId: person.id,
          familyId: null,
          message: `「${person.name || person.id}」的卒年（${deathYear}）早于生年（${birthYear}）`,
          suggestion: '请核对生卒年份',
        })
      } else if (deathYear - birthYear > 130) {
        pushIfMatches({
          severity: 'WARNING',
          ruleId: 'IMPLAUSIBLE_AGE',
          personId: person.id,
          familyId: null,
          message: `「${person.name || person.id}」的享年跨度超过 130 岁（${birthYear}-${deathYear}）`,
          suggestion: '请核对生卒年份是否误录',
        })
      }
    }
  }

  for (const family of Object.values(families)) {
    const adultIds = family.adults || []
    const childIds = family.children || []
    for (const parentId of adultIds) {
      const parent = people[parentId]
      if (!parent) continue
      const parentBirth = extractYear(parent.birthYear, parent.birth)
      if (parentBirth === null) continue
      for (const childId of childIds) {
        const child = people[childId]
        if (!child) continue
        const childBirth = extractYear(child.birthYear, child.birth)
        if (childBirth === null) continue
        if (childBirth <= parentBirth) {
          pushIfMatches({
            severity: 'ERROR',
            ruleId: 'PARENT_YOUNGER_THAN_CHILD',
            personId: child.id,
            familyId: family.id,
            message: `「${child.name || child.id}」（${childBirth}）的出生年份不晚于父/母「${parent.name || parent.id}」（${parentBirth}）`,
            suggestion: '请核对两代人的出生年份或亲子关系',
          })
        } else if (childBirth - parentBirth < 12) {
          pushIfMatches({
            severity: 'WARNING',
            ruleId: 'PARENT_AGE_TOO_YOUNG',
            personId: child.id,
            familyId: family.id,
            message: `父/母「${parent.name || parent.id}」生育「${child.name || child.id}」时仅 ${childBirth - parentBirth} 岁`,
            suggestion: '请核对出生年份是否准确',
          })
        }
      }
    }
  }

  const { unreachedPersonIds } = findUnreachedPeople(pub)
  for (const pid of unreachedPersonIds) {
    const person = people[pid]
    if (!person) continue
    pushIfMatches({
      severity: 'INFO',
      ruleId: 'UNREACHED_PERSON',
      personId: pid,
      familyId: null,
      message: `「${person.name || pid}」尚未接入主世系图`,
      suggestion: '可在人物编辑器中关联父母或配偶将其接入主图',
    })
  }

  return findings
}

async function checkLocalConsistency(store: DesktopStorageBackend): Promise<ConsistencyReport> {
  const issues: ConsistencyIssue[] = []
  const summaries = await store.listPublications()
  for (const summary of summaries) {
    const loaded = await store.loadPublication(summary.id)
    const people = loaded.publication.people || {}
    const families = loaded.publication.families || {}
    for (const family of Object.values(families)) {
      for (const pid of [...(family.adults || []), ...(family.children || [])]) {
        if (!people[pid]) {
          issues.push({
            type: 'DANGLING_FAMILY_MEMBER',
            personId: pid,
            personName: pid,
            detail: `族谱「${summary.title}」的家庭 ${family.id} 引用了不存在的人物 ${pid}`,
          })
        }
      }
    }
  }
  return { totalIssues: issues.length, issues }
}

function parseJsonBody<T>(data: unknown): T {
  if (typeof data === 'string') {
    return JSON.parse(data) as T
  }
  return (data ?? {}) as T
}

function normalizePath(config: DesktopRequestConfig): { path: string; searchParams: URLSearchParams } {
  const rawUrl = config.url || ''
  const [pathnamePart, queryPart = ''] = rawUrl.split('?')
  let path = pathnamePart
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(path)) {
    try {
      path = new URL(path).pathname
    } catch {
      // Keep original path.
    }
  }
  if (path.startsWith('/api/')) {
    path = path.slice(4)
  } else if (path === '/api') {
    path = '/'
  }
  if (!path.startsWith('/')) {
    path = `/${path}`
  }
  const searchParams = new URLSearchParams(queryPart)
  if (config.params && typeof config.params === 'object') {
    for (const [k, v] of Object.entries(config.params as Record<string, unknown>)) {
      if (v !== undefined && v !== null) searchParams.set(k, String(v))
    }
  }
  return { path, searchParams }
}

function okResponse<T>(config: DesktopRequestConfig, data: T, message = 'ok'): DesktopResponse {
  return {
    data: { code: 200, message, data },
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  }
}

function businessErrorResponse(config: DesktopRequestConfig, code: number, message: string): DesktopResponse {
  return {
    data: { code, message, data: null },
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  }
}

function rawResponse<T>(config: DesktopRequestConfig, data: T): DesktopResponse {
  return {
    data,
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  }
}

interface DesktopHttpError extends Error {
  isAxiosError: true
  config: DesktopRequestConfig
  response: {
    status: number
    statusText: string
    data: { code: number; message: string; data: unknown }
    headers: Record<string, string>
    config: DesktopRequestConfig
  }
}

/**
 * 构造「axios 风格」的错误。自定义 adapter 返回的响应不会自动按状态码 reject，
 * 必须主动抛出带 response.status 的错误，asPublicationConflict / classifyError 才能识别 409。
 */
function buildHttpError(
  config: DesktopRequestConfig,
  status: number,
  message: string,
  data?: unknown,
): DesktopHttpError {
  const statusText = status === 409 ? 'Conflict' : 'Error'
  return Object.assign(new Error(message), {
    isAxiosError: true as const,
    config,
    response: {
      status,
      statusText,
      data: { code: status, message, data: data ?? null },
      headers: {},
      config,
    },
  })
}

/** 把 Rust 端 CommandError(409) 转成 axios 风格的冲突错误；其它错误原样抛出。 */
async function withConflictTranslation<T>(config: DesktopRequestConfig, run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (err) {
    if (err instanceof DesktopCommandError && err.code === 409) {
      throw buildHttpError(config, 409, err.message || CONFLICT_REVISION_MESSAGE, err.data)
    }
    throw err
  }
}

export function createDesktopAxiosAdapter(backend?: DesktopStorageBackend): DesktopRequestAdapter {
  const store: DesktopStorageBackend =
    backend ??
    (isTauriDesktop()
      ? new TauriSqliteBackend()
      : isDemoMode()
        ? new MemoryDesktopBackend({ persistKey: DEMO_STORAGE_KEY, seedAllSamples: true })
        : new MemoryDesktopBackend())

  return async (config: DesktopRequestConfig): Promise<DesktopResponse> => {
    const method = (config.method || 'get').toUpperCase()
    const { path, searchParams } = normalizePath(config)

    // 1. Auth & local profile (auto-signed-in local user)
    if (method === 'POST' && path === '/auth/refresh') {
      return okResponse(config, {
        token: 'desktop-local-session',
        username: '本地用户',
        role: 'USER',
      })
    }
    if (method === 'POST' && path === '/auth/logout') {
      return okResponse(config, null)
    }
    if (method === 'GET' && (path === '/auth/me' || path === '/profile')) {
      return okResponse(config, {
        id: 1,
        username: '本地用户',
        nickname: '本地用户',
        displayName: '本地用户',
        role: 'USER',
        avatarUrl: '',
      })
    }
    if (method === 'GET' && path === '/profile/me') {
      return businessErrorResponse(config, 404, '离线桌面模式未启用在线人物认领')
    }
    if (path === '/profile/me' || path === '/profile/me/name' || path.startsWith('/user/')) {
      return businessErrorResponse(config, 400, '离线桌面模式不支持云端账户信息修改')
    }
    if (method === 'GET' && path === '/profile/avatars') {
      return okResponse(config, {})
    }

    // 2. Publications list / create
    if (method === 'GET' && path === '/publications') {
      return okResponse(config, await store.listPublications())
    }
    if (method === 'POST' && path === '/publications') {
      const body = parseJsonBody<{
        title: string
        subtitle?: string
        publication: PublicationData
        settings?: PublicationSettings
        info?: PublicationInfo | null
      }>(config.data)
      return okResponse(
        config,
        await store.createPublication({
          title: body.title,
          subtitle: body.subtitle ?? '',
          publication: body.publication,
          settings: body.settings ?? { ...defaultSettings },
          info: body.info ?? null,
        }),
      )
    }

    // 3. Single publication CRUD / patch / atomic person / metadata
    const pubMatch = path.match(/^\/publications\/(\d+)$/)
    if (pubMatch) {
      const pubId = Number(pubMatch[1])
      if (method === 'GET') {
        return okResponse(config, await store.loadPublication(pubId))
      }
      if (method === 'PUT') {
        const body = parseJsonBody<{
          revision?: number
          title: string
          subtitle?: string
          publication: PublicationData
          settings: PublicationSettings
          info?: PublicationInfo | null
        }>(config.data)
        return okResponse(
          config,
          await withConflictTranslation(config, () =>
            store.savePublication(pubId, {
              title: body.title,
              subtitle: body.subtitle ?? '',
              publication: body.publication,
              settings: body.settings,
              // undefined = 保留原 info；null = 清空。
              info: body.info,
              ...(typeof body.revision === 'number' ? { expectedRevision: body.revision } : {}),
            }),
          ),
        )
      }
      if (method === 'DELETE') {
        await store.deletePublication(pubId)
        return okResponse(config, null)
      }
    }

    const patchMatch = path.match(/^\/publications\/(\d+)\/patch$/)
    if (patchMatch && method === 'PUT') {
      const pubId = Number(patchMatch[1])
      const patch = parseJsonBody<PublicationPatchBody>(config.data)
      if (patch.people !== undefined) requirePeople(patch.people)
      const current = await store.loadPublication(pubId)
      const nextPub: PublicationData = clone(current.publication)
      if (patch.title !== undefined) nextPub.title = patch.title
      if (patch.subtitle !== undefined) nextPub.subtitle = patch.subtitle
      if (patch.focusFamilyId !== undefined) nextPub.focusFamilyId = patch.focusFamilyId
      if (patch.info !== undefined) nextPub.info = patch.info ?? undefined
      for (const pid of patch.deletedPersonIds || []) delete nextPub.people[pid]
      for (const fid of patch.deletedFamilyIds || []) delete nextPub.families[fid]
      Object.assign(nextPub.people, patch.people || {})
      Object.assign(nextPub.families, patch.families || {})
      return okResponse(
        config,
        await withConflictTranslation(config, () =>
          store.savePublication(pubId, {
            title: String(nextPub.title || '未命名族谱'),
            subtitle: String(nextPub.subtitle ?? ''),
            publication: nextPub,
            settings: patch.settings ?? current.settings,
            info: patch.info,
            expectedRevision: patch.revision,
          }),
        ),
      )
    }

    const personMatch = path.match(/^\/publications\/(\d+)\/people\/([^/]+)$/)
    if (personMatch && method === 'PUT') {
      const pubId = Number(personMatch[1])
      const personId = decodeURIComponent(personMatch[2])
      const payload = parseJsonBody<PersonAtomicPayload>(config.data)
      if (!Number.isSafeInteger(payload.expectedPersonVersion) || payload.expectedPersonVersion < 0) {
        return businessErrorResponse(config, 400, '缺少人物版本号，无法保存')
      }
      const current = await store.loadPublication(pubId)
      const nextPub: PublicationData = clone(current.publication)
      const target = nextPub.people[personId]
      if (!target) {
        throw new Error(`未找到人物：${personId}`)
      }
      nextPub.people[personId] = {
        ...target,
        name: payload.name,
        gender: payload.gender as PublicationData['people'][string]['gender'],
        birth: payload.birth ?? undefined,
        death: payload.death ?? undefined,
        birthYear: payload.birthYear ?? undefined,
        deathYear: payload.deathYear ?? undefined,
        birthCalendar: (payload.birthCalendar as PublicationData['people'][string]['birthCalendar']) ?? undefined,
        deathCalendar: (payload.deathCalendar as PublicationData['people'][string]['deathCalendar']) ?? undefined,
        deceased: payload.deceased ?? false,
        age: payload.age ?? undefined,
        titleName: payload.titleName ?? undefined,
        clan: payload.clan ?? undefined,
        note: payload.note ?? undefined,
        highlightRole: (payload.highlightRole as PublicationData['people'][string]['highlightRole']) ?? undefined,
        avatarUrl: payload.avatarUrl || undefined,
      }
      const saved = await withConflictTranslation(config, () =>
        store.savePublication(pubId, {
          title: nextPub.title,
          subtitle: nextPub.subtitle,
          publication: nextPub,
          settings: current.settings,
          expectedPersonId: personId,
          expectedPersonVersion: payload.expectedPersonVersion,
        }),
      )
      return okResponse(config, { newRevision: saved.newRevision, personVersion: saved.personVersions[personId] })
    }

    const metaMatch = path.match(/^\/publications\/(\d+)\/metadata$/)
    if (metaMatch && method === 'PUT') {
      const pubId = Number(metaMatch[1])
      const body = parseJsonBody<{
        revision?: number
        title: string
        subtitle: string
        info: PublicationInfo | null
      }>(config.data)
      const current = await store.loadPublication(pubId)
      const nextPub: PublicationData = {
        ...current.publication,
        title: body.title,
        subtitle: body.subtitle,
        info: body.info ?? undefined,
      }
      const saved = await withConflictTranslation(config, () =>
        store.savePublication(pubId, {
          title: body.title,
          subtitle: body.subtitle,
          publication: nextPub,
          settings: current.settings,
          info: body.info ?? null,
          ...(typeof body.revision === 'number' ? { expectedRevision: body.revision } : {}),
        }),
      )
      return okResponse(config, { newRevision: saved.newRevision })
    }

    // 4. Person portrait photos
    if (method === 'POST' && path === '/photos' && config.data instanceof FormData) {
      const file = config.data.get('file')
      const personId = String(config.data.get('personId') || '')
      const publicationId = Number(config.data.get('publicationId') || 0)
      if (!(file instanceof Blob)) throw new Error('缺少图片文件')
      const dataUrl = await fileToDataUrl(file)
      return okResponse(
        config,
        await store.uploadPersonPhoto({
          publicationId,
          personId,
          mimeType: file.type || 'image/png',
          dataUrl,
        }),
      )
    }

    const photoGetMatch = path.match(/^\/photos\/(\d+)$/)
    if (photoGetMatch && method === 'GET') {
      const photo = await store.getPersonPhoto(Number(photoGetMatch[1]))
      return rawResponse(config, dataUrlToBlob(photo.dataUrl, photo.mimeType))
    }

    // 5. Family Gallery
    const galleryMatch = path.match(/^\/publications\/(\d+)\/gallery$/)
    if (galleryMatch) {
      const pubId = Number(galleryMatch[1])
      if (method === 'GET') {
        return okResponse(config, await store.listGalleryPhotos(pubId))
      }
      if (method === 'POST' && config.data instanceof FormData) {
        const file = config.data.get('file')
        if (!(file instanceof Blob)) throw new Error('缺少照片文件')
        const dataUrl = await fileToDataUrl(file)
        const takenYearRaw = config.data.get('takenYear')
        const takenYear = takenYearRaw ? Number(takenYearRaw) : null
        return okResponse(
          config,
          await store.uploadGalleryPhoto(pubId, {
            title: String(
              config.data.get('title') || (file instanceof File ? file.name.replace(/\.[^.]+$/, '') : '家族照片'),
            ),
            takenYear: takenYear !== null && Number.isFinite(takenYear) ? takenYear : null,
            takenDate: String(config.data.get('takenDate') || ''),
            location: String(config.data.get('location') || ''),
            story: String(config.data.get('story') || ''),
            mimeType: file.type || 'image/png',
            dataUrl,
          }),
        )
      }
    }

    const galleryItemMatch = path.match(/^\/publications\/(\d+)\/gallery\/(\d+)$/)
    if (galleryItemMatch) {
      const pubId = Number(galleryItemMatch[1])
      const photoId = Number(galleryItemMatch[2])
      if (method === 'PUT') {
        const body = parseJsonBody<{
          title?: string
          takenYear?: number | null
          takenDate?: string
          location?: string
          story?: string
        }>(config.data)
        return okResponse(config, await store.updateGalleryPhoto(pubId, photoId, body))
      }
      if (method === 'DELETE') {
        await store.deleteGalleryPhoto(pubId, photoId)
        return okResponse(config, null)
      }
    }

    const galleryImgMatch = path.match(/^\/publications\/(\d+)\/gallery\/(\d+)\/image$/)
    if (galleryImgMatch && method === 'GET') {
      const photo = await store.getGalleryPhotoImage(Number(galleryImgMatch[1]), Number(galleryImgMatch[2]))
      return rawResponse(config, dataUrlToBlob(photo.dataUrl, photo.mimeType))
    }

    const galleryTagCreate = path.match(/^\/publications\/(\d+)\/gallery\/(\d+)\/tags$/)
    if (galleryTagCreate && method === 'POST') {
      const body = parseJsonBody<{ personId: string; personName: string; posX: number; posY: number }>(config.data)
      return okResponse(
        config,
        await store.addGalleryTag(Number(galleryTagCreate[1]), Number(galleryTagCreate[2]), body),
      )
    }

    const galleryTagDelete = path.match(/^\/publications\/(\d+)\/gallery\/(\d+)\/tags\/(\d+)$/)
    if (galleryTagDelete && method === 'DELETE') {
      await store.deleteGalleryTag(
        Number(galleryTagDelete[1]),
        Number(galleryTagDelete[2]),
        Number(galleryTagDelete[3]),
      )
      return okResponse(config, null)
    }

    // 6. Local search (Ctrl+K CommandKPalette)
    if (method === 'GET' && path === '/search') {
      const q = (searchParams.get('q') || '').trim().toLowerCase()
      const allPubs = await store.listPublications()
      const matchedPubs = allPubs.filter(
        p => !q || p.title.toLowerCase().includes(q) || (p.subtitle || '').toLowerCase().includes(q),
      )
      const matchedPeople: Array<{
        publicationId: number
        publicationTitle: string
        personId: string
        name: string
        gender: string
        birth?: string
        death?: string
        note?: string
      }> = []
      if (q) {
        for (const summary of allPubs) {
          const loaded = await store.loadPublication(summary.id)
          for (const person of Object.values(loaded.publication.people || {})) {
            if (
              person.name.toLowerCase().includes(q) ||
              (person.note || '').toLowerCase().includes(q) ||
              (person.titleName || '').toLowerCase().includes(q)
            ) {
              matchedPeople.push({
                publicationId: summary.id,
                publicationTitle: summary.title,
                personId: person.id,
                name: person.name,
                gender: person.gender,
                birth: person.birth,
                death: person.death,
                note: person.note,
              })
            }
          }
        }
      }
      return okResponse(config, { publications: matchedPubs, people: matchedPeople })
    }

    // 6.5 Local Backup & Restore（完整备份包含数据库与全部照片；旧 .sql 仅数据库）
    if (method === 'GET' && path === '/admin/backup') {
      const payload = await store.exportFullBackup()
      return rawResponse(config, new Blob([payload], { type: 'application/json;charset=utf-8' }))
    }
    if (method === 'POST' && path === '/admin/restore' && config.data instanceof FormData) {
      const file = config.data.get('file')
      if (!(file instanceof Blob)) throw new Error('请选择备份文件（.gybackup 或 .sql）')
      const text = await file.text()
      const trimmed = text.replace(/^\uFEFF/, '').trim()
      const msg = trimmed.startsWith('{') ? await store.restoreFullBackup(trimmed) : await store.restoreSqlBackup(text)
      return okResponse(config, { filename: file instanceof File ? file.name : 'backup.gybackup' }, msg)
    }
    if (method === 'GET' && path === '/admin/check-consistency') {
      return okResponse(config, await checkLocalConsistency(store))
    }

    // 6.6 Local offline genealogy validation
    const validationPersonMatch = path.match(/^\/publications\/(\d+)\/validation\/person\/([^/]+)$/)
    if (validationPersonMatch && method === 'GET') {
      const loaded = await store.loadPublication(Number(validationPersonMatch[1]))
      return okResponse(
        config,
        validatePublicationLocally(loaded.publication, decodeURIComponent(validationPersonMatch[2])),
      )
    }
    const validationPubMatch = path.match(/^\/publications\/(\d+)\/validation$/)
    if (validationPubMatch && method === 'GET') {
      const loaded = await store.loadPublication(Number(validationPubMatch[1]))
      return okResponse(config, validatePublicationLocally(loaded.publication))
    }

    // 6.7 Local book export config persistence (desktop offline & static demo)
    const bookConfigMatch = path.match(/^\/publications\/(\d+)\/book-config$/)
    if (bookConfigMatch) {
      const pubId = Number(bookConfigMatch[1])
      const storageKey = `guiyuan_book_config_${pubId}`
      if (method === 'GET') {
        let raw: string | null
        try {
          raw = window.localStorage.getItem(storageKey)
        } catch {
          raw = null
        }
        return okResponse(config, {
          publicationId: pubId,
          configJson: raw,
          updatedAt: raw ? new Date().toISOString() : null,
        })
      }
      if (method === 'PUT') {
        const body = parseJsonBody<{ configJson?: unknown }>(config.data)
        const configJson = typeof body.configJson === 'string' ? body.configJson : ''
        try {
          if (configJson) window.localStorage.setItem(storageKey, configJson)
        } catch {
          // 忽略存储空间或隐私模式限制
        }
        return okResponse(config, {
          publicationId: pubId,
          configJson: configJson || null,
          updatedAt: new Date().toISOString(),
        })
      }
    }

    // 7. Graceful offline stubs for online-only endpoints
    if (path === '/publications/import' || /^\/publications\/\d+\/gedcom(\/merge)?$/.test(path)) {
      return businessErrorResponse(config, 400, '离线桌面模式不支持 GEDCOM 导入导出')
    }
    if (method === 'GET' && /^\/publications\/\d+\/mount-source$/.test(path)) {
      return businessErrorResponse(config, 404, '离线桌面模式不支持支谱挂载')
    }
    if (method === 'GET' && (path.includes('/activity') || path.includes('/audit-logs'))) {
      return okResponse(config, { items: [], content: [], totalElements: 0, total: 0 })
    }
    if (
      method === 'GET' &&
      (path === '/admin/logs' ||
        /^\/publications\/\d+\/history$/.test(path) ||
        path.includes('/access') ||
        path.includes('/shares') ||
        path.includes('/change-requests') ||
        path.includes('/sync-requests') ||
        path.includes('/reviews') ||
        path.includes('/claims') ||
        path.includes('/branch'))
    ) {
      return okResponse(config, [])
    }
    if (
      method !== 'GET' &&
      (path.includes('/claims') ||
        path.includes('/branches/') ||
        path.includes('/sync-requests') ||
        path.includes('/shares') ||
        path.includes('/access'))
    ) {
      return businessErrorResponse(config, 400, '离线桌面模式不支持此在线协作功能')
    }

    return businessErrorResponse(config, 404, '离线桌面模式不支持此操作')
  }
}
