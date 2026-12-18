export interface AuditActionMeta {
  category: 'publication' | 'collaboration' | 'user' | 'system'
  label: string
  narrative: string
  tone: 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'neutral'
}

export interface AuditPatchChange {
  field: string
  fieldLabel: string
  oldValue: string
  newValue: string
}

export interface AuditPatchRecord {
  personName: string
  personId: string
  changes: AuditPatchChange[]
}

export const AUDIT_ACTION_METAS: Record<string, AuditActionMeta> = {
  // 族谱编辑
  CREATE_PUB: { category: 'publication', label: '新建族谱', narrative: '新建了族谱', tone: 'success' },
  UPDATE_PUB: { category: 'publication', label: '保存族谱', narrative: '保存了族谱数据', tone: 'primary' },
  UPDATE_PUB_PATCH: { category: 'publication', label: '编辑人物', narrative: '更新了人物资料', tone: 'primary' },
  UPDATE_PUB_META: { category: 'publication', label: '更新信息', narrative: '修改了族谱基础信息', tone: 'primary' },
  DELETE_PUB: { category: 'publication', label: '删除族谱', narrative: '删除了族谱', tone: 'danger' },
  UPDATE_PERSON: { category: 'publication', label: '编辑人物', narrative: '修改了人物信息', tone: 'primary' },
  GEDCOM_EXPORT: { category: 'publication', label: '导出 GEDCOM', narrative: '导出了 GEDCOM 文件', tone: 'info' },
  GEDCOM_IMPORT: { category: 'publication', label: '导入 GEDCOM', narrative: '导入了 GEDCOM 文件', tone: 'success' },
  GEDCOM_MERGE: { category: 'publication', label: '合并世系', narrative: '合并了 GEDCOM 世系数据', tone: 'info' },

  // 协作与分享
  ADD_COLLABORATOR: { category: 'collaboration', label: '添加协作者', narrative: '添加了协作者', tone: 'success' },
  UPDATE_COLLABORATOR_ROLE: {
    category: 'collaboration',
    label: '调整权限',
    narrative: '修改了协作者权限',
    tone: 'info',
  },
  REMOVE_COLLABORATOR: { category: 'collaboration', label: '移除协作者', narrative: '移除了协作者', tone: 'warning' },
  CREATE_SHARE_LINK: { category: 'collaboration', label: '创建分享', narrative: '创建了公开分享链接', tone: 'info' },
  REVOKE_SHARE_LINK: { category: 'collaboration', label: '撤销分享', narrative: '撤销了公开分享链接', tone: 'neutral' },

  // 成员与权限
  ADMIN_CREATE_USER: { category: 'user', label: '新增成员', narrative: '创建了成员账号', tone: 'success' },
  CREATE_USER: { category: 'user', label: '用户注册', narrative: '注册了新账号', tone: 'success' },
  ADMIN_DELETE_USER: { category: 'user', label: '删除成员', narrative: '删除了成员账号', tone: 'danger' },
  DELETE_USER: { category: 'user', label: '删除账号', narrative: '删除了账号', tone: 'danger' },
  ADMIN_BATCH_DELETE_USERS: { category: 'user', label: '批量删除', narrative: '批量删除了成员账号', tone: 'danger' },
  ADMIN_RESET_PASSWORD: { category: 'user', label: '重置密码', narrative: '重置了成员登录密码', tone: 'warning' },
  RESET_PASSWORD: { category: 'user', label: '修改密码', narrative: '修改了登录密码', tone: 'warning' },
  ADMIN_CHANGE_ROLE: { category: 'user', label: '调整角色', narrative: '修改了账号系统角色', tone: 'info' },

  // 登录与安全
  BACKUP: { category: 'system', label: '数据备份', narrative: '完成了数据库备份', tone: 'success' },
  BACKUP_FAILED: { category: 'system', label: '备份失败', narrative: '数据库备份失败', tone: 'danger' },
  RESTORE_DB: { category: 'system', label: '数据还原', narrative: '从备份文件还原了数据库', tone: 'warning' },
  RESTORE_DB_FAILED: { category: 'system', label: '还原失败', narrative: '数据库还原失败', tone: 'danger' },
  LOGIN: { category: 'system', label: '登录', narrative: '登录系统', tone: 'neutral' },
  LOGOUT: { category: 'system', label: '退出登录', narrative: '退出系统', tone: 'neutral' },
  WX_LOGIN: { category: 'system', label: '微信登录', narrative: '通过微信授权登录', tone: 'neutral' },
  WX_REGISTER: { category: 'system', label: '微信注册', narrative: '通过微信授权注册', tone: 'success' },
}

interface RawPatchChange {
  field?: string
  fieldLabel?: string
  old?: unknown
  new?: unknown
}

interface RawPatchRecord {
  personName?: string
  personId?: string
  changes?: RawPatchChange[]
}

export function getAuditActionMeta(action: string): AuditActionMeta {
  if (AUDIT_ACTION_METAS[action]) {
    return AUDIT_ACTION_METAS[action]
  }
  return {
    category: 'system',
    label: action,
    narrative: action,
    tone: 'neutral',
  }
}

export function auditToneToTagVariant(tone: string): 'accent' | 'success' | 'warning' | 'error' | 'info' | 'neutral' {
  if (tone === 'primary' || tone === 'accent') return 'accent'
  if (tone === 'success') return 'success'
  if (tone === 'warning') return 'warning'
  if (tone === 'danger' || tone === 'error') return 'error'
  if (tone === 'info') return 'info'
  return 'neutral'
}

export function parseAuditPatchRecords(detail?: string | null): AuditPatchRecord[] | null {
  if (!detail) return null
  const trimmed = detail.trim()
  if (!trimmed.startsWith('[')) return null

  try {
    const parsed = JSON.parse(trimmed) as unknown
    if (!Array.isArray(parsed) || parsed.length === 0) return null
    const first = parsed[0]
    if (typeof first !== 'object' || first === null || !('personName' in first || 'personId' in first)) {
      return null
    }

    return (parsed as RawPatchRecord[]).map(rec => ({
      personName: rec.personName || rec.personId || '未命名',
      personId: rec.personId || '',
      changes: Array.isArray(rec.changes)
        ? rec.changes.map(c => ({
            field: c.field || '',
            fieldLabel: c.fieldLabel || c.field || '字段',
            oldValue: c.old === null || c.old === undefined || c.old === '' ? '空' : String(c.old),
            newValue: c.new === null || c.new === undefined || c.new === '' ? '空' : String(c.new),
          }))
        : [],
    }))
  } catch {
    return null
  }
}

/** 将增量保存产生的原始 JSON 字符串整理为人类可读摘要；普通文本原样返回 */
export function formatAuditLogDetail(detail?: string | null): string {
  if (!detail) return ''
  const records = parseAuditPatchRecords(detail)
  if (!records) return detail

  const names = records.map(r => r.personName).filter(Boolean)
  const fieldSet = new Set<string>()
  for (const r of records) {
    for (const c of r.changes) {
      if (c.fieldLabel) fieldSet.add(c.fieldLabel)
    }
  }
  const nameSummary = names.length <= 3 ? names.join('、') : `${names.slice(0, 3).join('、')} 等 ${names.length} 人`
  const fieldSummary = fieldSet.size > 0 ? `（${[...fieldSet].slice(0, 4).join('、')}）` : ''
  return `修改 ${nameSummary}${fieldSummary}`
}

/** 生成不重复的单行展示文本（避免“登录 · 登录系统 · 用户登录”重复三次） */
export function getAuditDisplaySummary(action: string, detail?: string | null): string {
  const formatted = formatAuditLogDetail(detail).trim()
  if (formatted) return formatted
  return getAuditActionMeta(action).narrative
}
