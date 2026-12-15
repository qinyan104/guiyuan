export type ActivityCategory = 'all' | 'person' | 'publication' | 'sharing' | 'danger'
export type ActivityTone = 'info' | 'success' | 'warning' | 'danger'

export interface ActivityMeta {
  label: string
  category: Exclude<ActivityCategory, 'all'>
  tone: ActivityTone
}

export interface ActivityLike {
  action: string
  createdAt: string
  username?: string | null
}

export interface ActivitySummary {
  totalCount: number
  todayCount: number
  latestUsername: string
  latestActionLabel: string
  latestCreatedAt: string
}

const DEFAULT_ACTIVITY_META: ActivityMeta = {
  label: '其他操作',
  category: 'publication',
  tone: 'info',
}

const PUBLICATION_ACTIVITY_META: Record<string, ActivityMeta> = {
  CREATE_PUB: { label: '创建族谱', category: 'publication', tone: 'success' },
  UPDATE_PUB: { label: '保存族谱', category: 'person', tone: 'info' },
  UPDATE_PUB_PATCH: { label: '保存族谱变更', category: 'person', tone: 'info' },
  UPDATE_PUB_META: { label: '修改族谱信息', category: 'publication', tone: 'info' },
  UPDATE_PERSON: { label: '编辑人物', category: 'person', tone: 'info' },
  DELETE_PUB: { label: '删除族谱', category: 'danger', tone: 'danger' },
  CREATE_SHARE_LINK: { label: '创建分享链接', category: 'sharing', tone: 'success' },
  REVOKE_SHARE_LINK: { label: '撤销分享链接', category: 'sharing', tone: 'warning' },
  UPDATE_ACCESS: { label: '更新协作者', category: 'sharing', tone: 'info' },
  REMOVE_ACCESS: { label: '移除协作者', category: 'sharing', tone: 'warning' },
}

export const PUBLICATION_ACTIVITY_FILTERS: Array<{ key: ActivityCategory; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'person', label: '人物变更' },
  { key: 'publication', label: '族谱信息' },
  { key: 'sharing', label: '分享协作' },
  { key: 'danger', label: '危险操作' },
]

export function getPublicationActivityMeta(action?: string | null): ActivityMeta {
  if (!action) return DEFAULT_ACTIVITY_META
  return PUBLICATION_ACTIVITY_META[action] ?? { ...DEFAULT_ACTIVITY_META, label: action }
}

export function getPublicationActivityCardSummary(username?: string | null, action?: string | null): string {
  const actor = username || '有人'
  const summaries: Record<string, string> = {
    CREATE_PUB: `${actor} 创建了这份族谱`,
    UPDATE_PUB: `${actor} 最近保存了这份族谱`,
    UPDATE_PUB_PATCH: `${actor} 最近保存了这份族谱`,
    UPDATE_PERSON: `${actor} 最近保存了这份族谱`,
    UPDATE_PUB_META: `${actor} 更新了族谱信息`,
    CREATE_SHARE_LINK: `${actor} 创建了分享链接`,
    REVOKE_SHARE_LINK: `${actor} 撤销了分享链接`,
    UPDATE_ACCESS: `${actor} 调整了协作者`,
    REMOVE_ACCESS: `${actor} 调整了协作者`,
    DELETE_PUB: `${actor} 删除了族谱`,
  }

  return action ? (summaries[action] ?? `${actor} 更新了这份族谱`) : `${actor} 更新了这份族谱`
}

export function filterPublicationActivity<T extends ActivityLike>(entries: T[], filter: ActivityCategory): T[] {
  if (filter === 'all') return entries
  return entries.filter(entry => getPublicationActivityMeta(entry.action).category === filter)
}

function isSameLocalDay(dateStr: string, now: Date): boolean {
  const parsed = new Date(dateStr)
  if (Number.isNaN(parsed.getTime())) {
    return dateStr.slice(0, 10) === now.toISOString().slice(0, 10)
  }
  return (
    parsed.getFullYear() === now.getFullYear() &&
    parsed.getMonth() === now.getMonth() &&
    parsed.getDate() === now.getDate()
  )
}

export function summarizePublicationActivity(entries: ActivityLike[], now = new Date()): ActivitySummary {
  const latest = entries[0]
  const todayCount = entries.filter(entry => isSameLocalDay(entry.createdAt, now)).length

  return {
    totalCount: entries.length,
    todayCount,
    latestUsername: latest?.username || '暂无',
    latestActionLabel: latest ? getPublicationActivityMeta(latest.action).label : '暂无记录',
    latestCreatedAt: latest?.createdAt || '',
  }
}
