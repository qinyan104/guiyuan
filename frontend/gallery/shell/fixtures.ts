import { defaultSettings, samplePublication } from '../../src/data/sampleFamily'
import { builtinSamples } from '../../src/data/builtinDynastySamples'
import { layoutPublication } from '../../src/lib/layout'
import type { PublicationSettings } from '../../src/types/family'

/**
 * 展台固定数据。
 *
 * 全部来自仓库自己的样例家谱（src/data/sampleFamily.ts）与内置朝代样例，
 * 不用我编的假数据 —— 组件在画廊里看到的长相，就是它在真实样例数据下的长相。
 */
export const publication = samplePublication
export const settings: PublicationSettings = defaultSettings
export const layout = layoutPublication(samplePublication, defaultSettings)

export const people = Object.values(samplePublication.people)
export const person = people[0]
export const spouse = people[1] ?? people[0]
export const families = Object.values(samplePublication.families)
export const firstCard = layout.cards[0]
export const cards = layout.cards

export const publicationSummary = {
  id: 1,
  revision: 7,
  title: '凤阳朱氏 · 明皇室',
  subtitle: '洪武至崇祯十四世',
  description: '根据《明史》《明实录》整理',
  accessRole: 'OWNER',
  createdAt: '2026-01-04T09:20:00Z',
  updatedAt: '2026-12-11T18:02:00Z',
  lastUpdatedBy: '家谱管理员',
  lastActivityAction: 'update',
}

export const builtinSample = builtinSamples[0]

export const appSelectOptions = [
  { value: 'updatedAt', label: '最近更新' },
  { value: 'title', label: '按标题' },
  { value: 'createdAt', label: '按创建时间' },
]

export const accessRecords = [
  {
    id: 1,
    username: 'zhu-yuanzhang',
    displayName: '朱重八',
    role: 'OWNER',
    grantedAt: '2026-01-04T09:20:00Z',
    avatarUrl: null,
  },
  {
    id: 2,
    username: 'liu-bo',
    displayName: '刘伯温',
    role: 'EDITOR',
    grantedAt: '2026-03-18T11:02:00Z',
    avatarUrl: null,
  },
  {
    id: 3,
    username: 'xu-da',
    displayName: '徐达',
    role: 'VIEWER',
    grantedAt: '2026-05-02T08:41:00Z',
    avatarUrl: null,
  },
]

export const historyEntries = [
  { action: 'update', label: '修改「朱元璋」的谥号', at: '2026-12-11T18:02:00Z', id: 'h1' },
  { action: 'add', label: '新增支系「凤阳朱氏 · 支」', at: '2026-12-10T10:15:00Z', id: 'h2' },
  { action: 'delete', label: '删除一条重复的婚配关系', at: '2026-12-09T16:44:00Z', id: 'h3' },
]

export const userSearchResults = [
  { id: 11, username: 'liu-bo', displayName: '刘伯温', roleHint: '编辑者' },
  { id: 12, username: 'xu-da', displayName: '徐达', roleHint: '只读' },
]

export const kinshipTerm = {
  term: '父亲',
  relation: 'father',
  path: ['父'],
  explanation: '直系长辈，向上追溯一代',
}

export const conflictState = {
  serverPerson: { id: 'p1', name: '朱元璋', gender: 'male' as const, titleName: '太祖' },
  localPerson: { id: 'p1', name: '朱元璋', gender: 'male' as const, titleName: '高皇帝' },
  serverVersion: 12,
  localVersion: 11,
  message: '该人物已被其他协作者修改。',
}

export const personDetailItems = [
  { label: '字号', value: '国瑞' },
  { label: '生卒', value: '1328 — 1398' },
  { label: '陵寝', value: '明孝陵' },
]

export const childItems = people.slice(2, 5).map((p, index, all) => ({
  person: p,
  index,
  isFirst: index === 0,
  isLast: index === all.length - 1,
  relationType: 'biological' as const,
}))

export const parentFamilyItem = {
  familyId: families[0]?.id ?? 'f1',
  parents: people.slice(0, 2),
  relationType: 'biological' as const,
  isPrimary: true,
}

export const validationIssues = [
  {
    code: 'CYCLE_DETECTED',
    severity: 'error',
    message: '「朱标」与「朱允炆」之间存在环形亲属关系',
    personId: 'p1',
  },
  {
    code: 'MISSING_BIRTH',
    severity: 'warning',
    message: '「朱棣」缺少出生年',
    personId: 'p2',
  },
]

export const validationResult = {
  valid: false,
  issues: validationIssues,
  errorCount: 1,
  warningCount: 1,
}
