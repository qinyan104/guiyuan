import type { FamilyUnit, Person, PublicationData, PublicationSettings } from '../../types/family'

/**
 * 实体签名基线：上一次成功同步到服务器时，每个人员/家庭的内容签名。
 *
 * 之所以用内容签名而不是对象引用比较，是因为多处编辑路径（关系操作、撤销恢复）
 * 会整体克隆家族树，引用会全部失效，但内容绝大多数没有变化。
 */
export type PatchBaseline = {
  personSignatures: Map<string, string>
  familySignatures: Map<string, string>
  metadata: ReturnType<typeof metadataSignatures>
}

export type PublicationPatchBody = {
  revision: number
  title?: string
  subtitle?: string
  focusFamilyId?: string
  info?: PublicationData['info'] | null
  settings?: PublicationSettings
  people: Record<string, Person>
  families: Record<string, FamilyUnit>
  deletedPersonIds: string[]
  deletedFamilyIds: string[]
}

export type PublicationPatchDraft = {
  patch: PublicationPatchBody
  changedPersonCount: number
  changedFamilyCount: number
  deletedPersonCount: number
  deletedFamilyCount: number
  totalEntityCount: number
  changedEntityCount: number
}

const FIELD_SEPARATOR = '\u0001'

function stableValue(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (Array.isArray(value)) {
    return value.map(item => stableValue(item)).join(FIELD_SEPARATOR)
  }
  if (typeof value === 'object') {
    return stableRecord(value as Record<string, unknown>)
  }
  return String(value)
}

function stableRecord(record: Record<string, unknown>): string {
  const keys = Object.keys(record).sort()
  const parts: string[] = []
  for (const key of keys) {
    parts.push(key, stableValue(record[key]))
  }
  return parts.join(FIELD_SEPARATOR)
}

/** 稳定序列化：键排序，用于比较同一含义的对象是否发生内容变化。 */
export function stableSerialize(value: unknown): string {
  return stableValue(value)
}

/**
 * 人物签名：参与 diff 判定的人物内容。
 *
 * `rowVersion` 是服务端同步令牌，不属于文档内容——它会被撤销栈倒回旧值，
 * 若纳入签名会造成「撤销后误判为有未保存改动」的假 diff。
 */
export function computePersonSignature(person: Person): string {
  const record: Record<string, unknown> = { ...(person as unknown as Record<string, unknown>) }
  delete record.rowVersion
  return stableRecord(record)
}

/** 保存各字段的值或内容签名而非引用；缩放仅影响本地视图。 */
export function metadataSignatures(publication: PublicationData, settings: PublicationSettings) {
  const persistedSettings: Partial<PublicationSettings> = { ...settings }
  delete persistedSettings.zoom
  return {
    title: publication.title,
    subtitle: publication.subtitle,
    focusFamilyId: publication.focusFamilyId ?? '',
    info: stableSerialize(publication.info),
    settings: stableSerialize(persistedSettings),
  }
}

/** 计算每个实体的内容签名；键排序保证同一内容得到同一签名。 */
export function computeEntitySignatures(publication: PublicationData, settings: PublicationSettings): PatchBaseline {
  const personSignatures = new Map<string, string>()
  for (const [id, person] of Object.entries(publication.people)) {
    personSignatures.set(id, computePersonSignature(person))
  }
  const familySignatures = new Map<string, string>()
  for (const [id, family] of Object.entries(publication.families)) {
    familySignatures.set(id, stableRecord(family as unknown as Record<string, unknown>))
  }
  return { personSignatures, familySignatures, metadata: metadataSignatures(publication, settings) }
}

/**
 * 以当前文档状态为基线，构造增量补丁。
 *
 * @param signatures 调用方在同一同步时刻算好的签名，避免二次遍历
 */
export function buildPublicationPatch(
  publication: PublicationData,
  settings: PublicationSettings,
  baseline: PatchBaseline,
  signatures: PatchBaseline,
): PublicationPatchDraft {
  const people: Record<string, Person> = {}
  let changedPersonCount = 0
  for (const [id, person] of Object.entries(publication.people)) {
    if (baseline.personSignatures.get(id) !== signatures.personSignatures.get(id)) {
      people[id] = person
      changedPersonCount += 1
    }
  }

  const families: Record<string, FamilyUnit> = {}
  let changedFamilyCount = 0
  for (const [id, family] of Object.entries(publication.families)) {
    if (baseline.familySignatures.get(id) !== signatures.familySignatures.get(id)) {
      families[id] = family
      changedFamilyCount += 1
    }
  }

  const deletedPersonIds: string[] = []
  for (const id of baseline.personSignatures.keys()) {
    if (!(id in publication.people)) {
      deletedPersonIds.push(id)
    }
  }

  const deletedFamilyIds: string[] = []
  for (const id of baseline.familySignatures.keys()) {
    if (!(id in publication.families)) {
      deletedFamilyIds.push(id)
    }
  }

  const before = baseline.metadata
  const after = signatures.metadata
  return {
    patch: {
      revision: publication.revision ?? 0,
      ...(before.title !== after.title && { title: after.title }),
      ...(before.subtitle !== after.subtitle && { subtitle: after.subtitle }),
      ...(before.focusFamilyId !== after.focusFamilyId && { focusFamilyId: after.focusFamilyId }),
      // 在线补丁中 null 等同于省略；清空已有信息须发送空对象。
      ...(before.info !== after.info && { info: publication.info ?? {} }),
      ...(before.settings !== after.settings && { settings }),
      people,
      families,
      deletedPersonIds,
      deletedFamilyIds,
    },
    changedPersonCount,
    changedFamilyCount,
    deletedPersonCount: deletedPersonIds.length,
    deletedFamilyCount: deletedFamilyIds.length,
    totalEntityCount: signatures.personSignatures.size + signatures.familySignatures.size,
    changedEntityCount: changedPersonCount + changedFamilyCount + deletedPersonIds.length + deletedFamilyIds.length,
  }
}

/**
 * 大批量改动时改走整份保存。
 *
 * 不是体积问题（补丁永远不比整份大），而是数据库效率：整份保存用一次查询批量装载
 * 全部家庭成员，补丁按家庭逐个装载。导入、撤销恢复这类一次性改动上千实体的场景，
 * 走整份保存更快，且那条路径覆盖了全量删除语义。
 */
export function shouldSendFullPayload(draft: PublicationPatchDraft): boolean {
  if (draft.changedFamilyCount > 200) return true
  return draft.changedPersonCount > 5000
}
