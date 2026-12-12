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
 * 否则会静默丢掉结构变更。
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
}

/** 族谱级元数据签名；只含影响整体语义的字段，不含 revision/zoom。 */
export function buildMetadataSignature(publication: PublicationData, settings: PublicationSettings): string {
  return stableSerialize({
    title: publication.title,
    subtitle: publication.subtitle,
    info: publication.info ?? null,
    focusFamilyId: publication.focusFamilyId ?? '',
    settings,
  })
}

function isProfileEditablePerson(person: Person): boolean {
  if (person.isMountPoint === true) return false
  if (person.mountPointTarget) return false
  if (person.id.startsWith('branch_')) return false
  return typeof person.rowVersion === 'number' && Number.isFinite(person.rowVersion)
}

function buildPayload(person: Person): PersonAtomicPayload {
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
    expectedPersonVersion: person.rowVersion as number,
  }
}

/**
 * 判定本次保存能否走单人物原子接口。
 *
 * 只有「恰好一个人物的资料字段发生变化、其他一切都没动」时才返回计划；
 * 新增/删除人物、家庭结构变化、版式设置或标题变化一律返回 null，
 * 由调用方回落到原有的增量 Patch / 全量保存通道。
 */
export function planPersonAtomicSave(input: PersonAtomicPlanInput): PersonAtomicPlan | null {
  const { publication, settings, personBaseline, metadataBaseline } = input
  if (!personBaseline || metadataBaseline === null) return null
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

  return {
    personId,
    rowVersion: person.rowVersion as number,
    payload: buildPayload(person),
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
