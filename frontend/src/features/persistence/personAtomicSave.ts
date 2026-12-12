import type { Person, PublicationData, PublicationSettings } from '../../types/family'
import {
  buildPublicationPatch,
  computeEntitySignatures,
  computePersonSignature,
  type PatchBaseline,
  stableSerialize,
} from './publicationPatch'

/**
 * 「仅改这一个人物的资料」时可安全走单人原子接口的字段集合。
 *
 * 这里刻意只列资料字段：家庭结构（人属于哪个家庭、谁是子女、主家庭挂载）、
 * 挂载点元数据都不在列，它们必须继续走增量 Patch / 全量保存通道，
 * 否则会静默丢掉结构变更。结构字段的变化由
 * `computePersonStructuralSignature` 单独把关（见 `planPersonAtomicSave`）。
 */
export type PersonAtomicPayload = {
  name: string
  gender: string
  birth: string | null
  death: string | null
  birthYear: number | null
  deathYear: number | null
  birthCalendar: string | null
  deathCalendar: string | null
  deceased: boolean | null
  age: string | null
  titleName: string | null
  clan: string | null
  note: string | null
  highlightRole: string | null
  avatarUrl: string
  expectedPersonVersion: number
}

export type PersonAtomicPlan = {
  personId: string
  /** 发送前的行级版本，作为 CAS 期望值。 */
  rowVersion: number
  payload: PersonAtomicPayload
  /** 发送瞬间的人物快照，成功后用它推进基线签名。 */
  personSnapshot: Person
}

export type PersonAtomicPlanInput = {
  publication: PublicationData
  settings: PublicationSettings
  /** 上一次成功同步时的人员/家庭签名基线；没有基线时无法判断改动范围。 */
  personBaseline: PatchBaseline | null
  /** 上一次成功同步时的标题/副标题/info/settings/focusFamilyId 签名。 */
  metadataBaseline: string | null
  /**
   * 服务端已确认的人物行级版本令牌表。
   *
   * 必须来自独立的同步令牌表而不是 `person.rowVersion`：撤销/重做会把文档里的
   * `rowVersion` 倒回旧值，用文档值做 CAS 期望值必然自冲突。
   */
  personVersions: Map<string, number> | null
  /** 上一次成功同步时每个人物的结构签名；结构字段变化必须走原有通道。 */
  structuralBaseline: Map<string, string> | null
}

/** 族谱级元数据签名；只含影响整体语义的字段，不含 revision/zoom。 */
export function buildMetadataSignature(publication: PublicationData, settings: PublicationSettings): string {
  // 缩放纯粹是可视化状态：带上 zoom 会让「滚轮缩放后再改资料」悄悄退化成整谱保存
  const persistedSettings: Partial<PublicationSettings> = { ...settings }
  delete persistedSettings.zoom
  return stableSerialize({
    title: publication.title,
    subtitle: publication.subtitle,
    info: publication.info ?? null,
    focusFamilyId: publication.focusFamilyId ?? '',
    settings: persistedSettings,
  })
}

/**
 * 人物结构签名：覆盖所有不在 `PersonAtomicPayload` 里的非资料字段。
 *
 * 只改这些字段（例如换主家庭、取消挂载点）时绝不能走单人原子接口，
 * 否则后端会返回 200 而结构变更被静默丢弃。
 */
export function computePersonStructuralSignature(person: Person): string {
  return stableSerialize({
    primaryParentFamilyId: person.primaryParentFamilyId ?? null,
    isMountPoint: person.isMountPoint === true,
    mountPointTarget: person.mountPointTarget ?? null,
  })
}

/** 为整棵文档里每个人物建立结构签名，用于同步基线。 */
export function computeStructuralSignatures(publication: PublicationData): Map<string, string> {
  const signatures = new Map<string, string>()
  for (const [personId, person] of Object.entries(publication.people)) {
    signatures.set(personId, computePersonStructuralSignature(person))
  }
  return signatures
}

function isProfileEditablePerson(person: Person): boolean {
  if (person.isMountPoint === true) return false
  if (person.mountPointTarget) return false
  if (person.id.startsWith('branch_')) return false
  return true
}

export function buildPersonAtomicPayload(person: Person, expectedPersonVersion: number): PersonAtomicPayload {
  return {
    name: person.name,
    gender: person.gender,
    birth: person.birth ?? null,
    death: person.death ?? null,
    birthYear: person.birthYear ?? null,
    deathYear: person.deathYear ?? null,
    birthCalendar: person.birthCalendar ?? null,
    deathCalendar: person.deathCalendar ?? null,
    deceased: person.deceased ?? null,
    age: person.age ?? null,
    titleName: person.titleName ?? null,
    clan: person.clan ?? null,
    note: person.note ?? null,
    highlightRole: person.highlightRole ?? null,
    avatarUrl: person.avatarUrl ?? '',
    expectedPersonVersion,
  }
}

/**
 * 判定本次保存能否走单人物原子接口。
 *
 * 只有「恰好一个人物的资料字段发生变化、其他一切都没动」时才返回计划；
 * 新增/删除人物、家庭结构变化、挂载点/主家庭变化、版式设置或标题变化一律返回 null，
 * 由调用方回落到原有的增量 Patch / 全量保存通道。
 */
export function planPersonAtomicSave(input: PersonAtomicPlanInput): PersonAtomicPlan | null {
  const { publication, settings, personBaseline, metadataBaseline, personVersions, structuralBaseline } = input
  if (!personBaseline || metadataBaseline === null) return null
  if (!personVersions || !structuralBaseline) return null
  if (buildMetadataSignature(publication, settings) !== metadataBaseline) return null

  const currentSignatures = computeEntitySignatures(publication)
  const draft = buildPublicationPatch(publication, settings, personBaseline, currentSignatures)
  if (draft.changedFamilyCount > 0) return null
  if (draft.deletedPersonCount > 0 || draft.deletedFamilyCount > 0) return null
  if (draft.changedPersonCount !== 1) return null

  const changedPersonIds = Object.keys(publication.people).filter(
    id => currentSignatures.personSignatures.get(id) !== personBaseline.personSignatures.get(id),
  )
  if (changedPersonIds.length !== 1) return null

  const personId = changedPersonIds[0]
  // 基线里没有这个人 = 新增人物，新增必须走增量 Patch（要同时写家庭成员关系）
  if (!personBaseline.personSignatures.has(personId)) return null
  const person = publication.people[personId]
  if (!person || !isProfileEditablePerson(person)) return null

  // 结构字段（主家庭/挂载点）与上次同步不一致时，原子接口装不下这次改动
  if (structuralBaseline.get(personId) !== computePersonStructuralSignature(person)) return null

  // CAS 期望值只取服务端已确认的令牌，绝不回退到文档里的 rowVersion
  const expectedPersonVersion = personVersions.get(personId)
  if (typeof expectedPersonVersion !== 'number' || !Number.isFinite(expectedPersonVersion)) return null

  return {
    personId,
    rowVersion: expectedPersonVersion,
    payload: buildPersonAtomicPayload(person, expectedPersonVersion),
    personSnapshot: { ...person },
  }
}

/**
 * 单人物保存成功后的基线推进：只替换这一个人物的签名（以发送时快照 + 新版本号为准），
 * 其余签名原样保留，这样请求在途期间发生的其他编辑不会被误当成已同步。
 */
export function advanceBaselineAfterPersonSave(
  signaturesAtSend: PatchBaseline,
  personId: string,
  personSnapshot: Person,
  personVersion: number,
): PatchBaseline {
  const personSignatures = new Map(signaturesAtSend.personSignatures)
  personSignatures.set(personId, computePersonSignature({ ...personSnapshot, rowVersion: personVersion }))
  return { personSignatures, familySignatures: new Map(signaturesAtSend.familySignatures) }
}
