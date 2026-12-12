import type { FamilyUnit, Person, PublicationData, PublicationSettings } from '../../types/family'

export interface EditorSnapshot {
  publication: PublicationData
  settings: PublicationSettings
  selectedPersonId: string
}

export interface HistoryDelta {
  peopleChanges: Record<string, { before?: Person; after?: Person }>
  familyChanges: Record<string, { before?: FamilyUnit; after?: FamilyUnit }>
  metaBefore?: Pick<PublicationData, 'title' | 'subtitle' | 'focusFamilyId' | 'info'>
  metaAfter?: Pick<PublicationData, 'title' | 'subtitle' | 'focusFamilyId' | 'info'>
  settingsBefore?: Omit<PublicationSettings, 'zoom'>
  settingsAfter?: Omit<PublicationSettings, 'zoom'>
  selectedPersonBefore?: string
  selectedPersonAfter?: string
}

export interface HistoryEntry {
  id: string
  label: string
  time: string
  delta: HistoryDelta
}

export function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export function formatHistoryTime(date = new Date()): string {
  return date.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
}

export function serializeTrackedSnapshot(snapshot: EditorSnapshot): string {
  return serializeTrackedState(snapshot.publication, snapshot.settings)
}

/**
 * 同步令牌（rowVersion）不是用户可见的文档状态，不能参与“是否有未保存改动”的比较，
 * 否则每次保存成功后的版本号推进都会被误读成本地又改了一次。
 */
function withoutSyncTokens(person: Person): Person {
  if (!('rowVersion' in person)) return person
  const clone: Person = { ...person }
  delete clone.rowVersion
  return clone
}

export function serializeTrackedState(publication: PublicationData, settings: PublicationSettings): string {
  return JSON.stringify({
    publication: Object.fromEntries(
      Object.entries(publication)
        .filter(([key]) => key !== 'revision')
        .map(([key, value]) =>
          key === 'people' && value && typeof value === 'object'
            ? [
                key,
                Object.fromEntries(
                  Object.entries(value as Record<string, Person>).map(([id, p]) => [id, withoutSyncTokens(p)]),
                ),
              ]
            : [key, value],
        ),
    ),
    settings: Object.fromEntries(Object.entries(settings).filter(([key]) => key !== 'zoom')),
  })
}

function historyMeta(publication: PublicationData): NonNullable<HistoryDelta['metaBefore']> {
  return {
    title: publication.title,
    subtitle: publication.subtitle,
    focusFamilyId: publication.focusFamilyId,
    info: publication.info,
  }
}

function historySettings(settings: PublicationSettings): NonNullable<HistoryDelta['settingsBefore']> {
  return Object.fromEntries(Object.entries(settings).filter(([key]) => key !== 'zoom')) as Omit<
    PublicationSettings,
    'zoom'
  >
}

/** 每个变更只保存对应实体的前后值；版本号和缩放不参与差异判定。 */
export function computeHistoryDelta(before: EditorSnapshot, after: EditorSnapshot): HistoryDelta {
  const peopleChanges: HistoryDelta['peopleChanges'] = Object.create(null)
  const familyChanges: HistoryDelta['familyChanges'] = Object.create(null)

  for (const id of new Set([...Object.keys(before.publication.people), ...Object.keys(after.publication.people)])) {
    const previous = before.publication.people[id]
    const current = after.publication.people[id]
    if (
      JSON.stringify(previous && withoutSyncTokens(previous)) !== JSON.stringify(current && withoutSyncTokens(current))
    ) {
      peopleChanges[id] = {
        ...(previous ? { before: cloneJson(previous) } : {}),
        ...(current ? { after: cloneJson(current) } : {}),
      }
    }
  }

  for (const id of new Set([...Object.keys(before.publication.families), ...Object.keys(after.publication.families)])) {
    const previous = before.publication.families[id]
    const current = after.publication.families[id]
    if (JSON.stringify(previous) !== JSON.stringify(current)) {
      familyChanges[id] = {
        ...(previous ? { before: cloneJson(previous) } : {}),
        ...(current ? { after: cloneJson(current) } : {}),
      }
    }
  }

  const delta: HistoryDelta = { peopleChanges, familyChanges }
  const metaBefore = historyMeta(before.publication)
  const metaAfter = historyMeta(after.publication)
  if (JSON.stringify(metaBefore) !== JSON.stringify(metaAfter)) {
    delta.metaBefore = cloneJson(metaBefore)
    delta.metaAfter = cloneJson(metaAfter)
  }

  const settingsBefore = historySettings(before.settings)
  const settingsAfter = historySettings(after.settings)
  if (JSON.stringify(settingsBefore) !== JSON.stringify(settingsAfter)) {
    delta.settingsBefore = cloneJson(settingsBefore)
    delta.settingsAfter = cloneJson(settingsAfter)
  }
  if (before.selectedPersonId !== after.selectedPersonId) {
    delta.selectedPersonBefore = before.selectedPersonId
    delta.selectedPersonAfter = after.selectedPersonId
  }
  return delta
}

/** 只复制发生变化的实体；未变的人物与家庭沿用基线对象。 */
export function applyHistoryDelta(
  baseSnapshot: EditorSnapshot,
  delta: HistoryDelta,
  direction: 'undo' | 'redo',
): EditorSnapshot {
  const peopleIds = Object.keys(delta.peopleChanges)
  const familyIds = Object.keys(delta.familyChanges)
  const publication: PublicationData = { ...baseSnapshot.publication }
  if (peopleIds.length) {
    const people = { ...publication.people }
    for (const id of peopleIds) {
      const person = direction === 'undo' ? delta.peopleChanges[id]?.before : delta.peopleChanges[id]?.after
      if (person) {
        Object.defineProperty(people, id, {
          value: cloneJson(person),
          enumerable: true,
          writable: true,
          configurable: true,
        })
      } else {
        delete people[id]
      }
    }
    publication.people = people
  }
  if (familyIds.length) {
    const families = { ...publication.families }
    for (const id of familyIds) {
      const family = direction === 'undo' ? delta.familyChanges[id]?.before : delta.familyChanges[id]?.after
      if (family) {
        Object.defineProperty(families, id, {
          value: cloneJson(family),
          enumerable: true,
          writable: true,
          configurable: true,
        })
      } else {
        delete families[id]
      }
    }
    publication.families = families
  }

  const meta = direction === 'undo' ? delta.metaBefore : delta.metaAfter
  if (meta) {
    Object.assign(publication, cloneJson(meta))
    if (!('info' in meta)) delete publication.info
  }
  const settings = direction === 'undo' ? delta.settingsBefore : delta.settingsAfter
  const selectedPersonId = direction === 'undo' ? delta.selectedPersonBefore : delta.selectedPersonAfter
  return {
    publication,
    settings: settings ? { ...baseSnapshot.settings, ...cloneJson(settings) } : { ...baseSnapshot.settings },
    selectedPersonId: selectedPersonId ?? baseSnapshot.selectedPersonId,
  }
}

export function hasTrackedHistoryChanges(delta: HistoryDelta): boolean {
  return (
    Object.keys(delta.peopleChanges).length > 0 ||
    Object.keys(delta.familyChanges).length > 0 ||
    delta.metaBefore !== undefined ||
    delta.settingsBefore !== undefined
  )
}

export function inferHistoryLabel(
  previousSnapshot: EditorSnapshot,
  currentSnapshot: EditorSnapshot,
  pendingLabel = '',
): string {
  if (pendingLabel) {
    return pendingLabel
  }

  // settings 是扁平小对象，O(1) 对比即可避免对整棵家谱做两次全量 JSON.stringify
  const settingsChanged =
    JSON.stringify({ ...previousSnapshot.settings, zoom: undefined }) !==
    JSON.stringify({ ...currentSnapshot.settings, zoom: undefined })

  if (!settingsChanged) {
    const person =
      currentSnapshot.publication.people[currentSnapshot.selectedPersonId] ??
      previousSnapshot.publication.people[previousSnapshot.selectedPersonId]

    return person ? `编辑 ${person.name} 信息` : '编辑人物关系'
  }

  return '调整版式设置'
}
