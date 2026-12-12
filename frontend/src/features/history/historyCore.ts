import type { Person, PublicationData, PublicationSettings } from '../../types/family'

export interface EditorSnapshot {
  publication: PublicationData
  settings: PublicationSettings
  selectedPersonId: string
}

export interface HistoryEntry {
  id: string
  label: string
  time: string
  snapshot: EditorSnapshot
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
