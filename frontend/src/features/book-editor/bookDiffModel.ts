import type { FieldChange, ParsedActivity } from '../../api/publication'

export type BookPersonDiffKind = 'added' | 'modified' | 'deleted'

export interface BookPersonDiff {
  personId: string
  personName: string
  kind: BookPersonDiffKind
  changes: FieldChange[]
  lastEditedBy?: string
  lastEditedAt?: string
}

export interface BookDiffSummary {
  totalChanged: number
  addedCount: number
  modifiedCount: number
  deletedCount: number
  byPersonId: Record<string, BookPersonDiff>
  deletedEntries: BookPersonDiff[]
}

function classifyAction(action: string): BookPersonDiffKind {
  const normalized = action.toLowerCase()
  if (/删|remove|delete/.test(normalized)) return 'deleted'
  if (/新增|创建|添加|create|add/.test(normalized)) return 'added'
  return 'modified'
}

/**
 * 将现有协作动态（getPublicationActivity）聚合为按人物归档的红黑校对 Diff 汇总。
 * 同一字段多次修改时折叠为「最早旧值 → 最新新值」，便于族长长辈一页审阅。
 */
export function buildBookDiffSummary(activities: ParsedActivity[]): BookDiffSummary {
  const byPersonId: Record<string, BookPersonDiff> = {}
  const fieldTrack = new Map<string, Map<string, FieldChange>>()

  // activity 接口通常倒序返回；按时间正序遍历以准确折叠 old -> new
  const ordered = [...activities].sort((a, b) => {
    const ta = Date.parse(a.createdAt || '')
    const tb = Date.parse(b.createdAt || '')
    if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return ta - tb
    return a.id - b.id
  })

  for (const entry of ordered) {
    if (!entry.parsedDetail?.length) continue
    const actionKind = classifyAction(entry.action || '')

    for (const item of entry.parsedDetail) {
      if (!item.personId) continue
      const existing = byPersonId[item.personId]
      const nextKind: BookPersonDiffKind =
        existing?.kind === 'added' && actionKind === 'modified' ? 'added' : actionKind

      byPersonId[item.personId] = {
        personId: item.personId,
        personName: item.personName || existing?.personName || item.personId,
        kind: nextKind,
        changes: existing?.changes ?? [],
        lastEditedBy: entry.username || existing?.lastEditedBy,
        lastEditedAt: entry.createdAt || existing?.lastEditedAt,
      }

      if (!fieldTrack.has(item.personId)) fieldTrack.set(item.personId, new Map())
      const mapForPerson = fieldTrack.get(item.personId)
      if (!mapForPerson) continue

      for (const ch of item.changes ?? []) {
        const key = ch.field || ch.fieldLabel
        if (!key) continue
        const prev = mapForPerson.get(key)
        if (!prev) {
          mapForPerson.set(key, { ...ch })
        } else {
          prev.new = ch.new
          if (ch.fieldLabel) prev.fieldLabel = ch.fieldLabel
        }
      }
    }
  }

  let addedCount = 0
  let modifiedCount = 0
  let deletedCount = 0
  const deletedEntries: BookPersonDiff[] = []

  for (const diff of Object.values(byPersonId)) {
    const mapForPerson = fieldTrack.get(diff.personId)
    diff.changes = mapForPerson ? [...mapForPerson.values()].filter(ch => ch.old !== ch.new) : []
    if (diff.kind === 'added') addedCount += 1
    else if (diff.kind === 'deleted') {
      deletedCount += 1
      deletedEntries.push(diff)
    } else {
      modifiedCount += 1
    }
  }

  return {
    totalChanged: addedCount + modifiedCount + deletedCount,
    addedCount,
    modifiedCount,
    deletedCount,
    byPersonId,
    deletedEntries,
  }
}
