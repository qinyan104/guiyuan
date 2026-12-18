import { ICONS } from '../../src/lib/icons'
import type { PropSpec } from './contract'
import * as fx from './fixtures'

/**
 * 由提取出的类型信息生成「代表性入参」。
 *
 * 原则：只填**必填** props，可选 props 一律留空交给组件自己的 default ——
 * 这样画廊里看到的默认态，就是应用里不传该 prop 时的真实默认态。
 */

const PURPOSEFUL_STRINGS: Record<string, string> = {
  title: '示例标题',
  subtitle: '示例副标题',
  message: '这是一条用于检视排版的示例说明文字，长度接近真实内容。',
  label: '示例标签',
  placeholder: '请输入内容…',
  searchQuery: '',
  searchPlaceholder: '搜索姓名…',
  closeText: '关闭',
  confirmText: '确认',
  cancelText: '取消',
  parentActionLabel: '指定父系',
  branchActionLabel: '设为分支起点',
  focusFamilyLabel: '凤阳朱氏 · 明皇室',
  selectedPersonName: '朱元璋',
  selectedPersonMeta: '第一世 · 太祖高皇帝',
  eyebrow: '洪武 · 凤阳',
  description: '用于检视排版的示例描述。',
  hint: '示例提示',
  note: '示例备注',
  subtitle2: '',
}

const PERSON_LIKE = new Set([
  'Person',
  'Person ',
  'UserSearchResult',
  'AccessRecord',
  'HistoryDisplayEntry',
  'PersonDetailItem',
  'ChildOrderItem',
  'KinshipTerm',
  'PersonConflictState',
  'AppSelectOption',
])

export function sampleValue(type: string, propName: string): unknown {
  const t = type.replace(/\s+/g, ' ').trim()

  // 联合类型里带 null → 取非 null 的那一侧
  if (t.includes('|')) {
    const parts = t
      .split('|')
      .map(s => s.trim())
      .filter(s => s !== 'null' && s !== 'undefined' && s !== '')
    if (parts.length === 1) return sampleValue(parts[0], propName)
    // 纯字面量联合 → 第一个字面量
    const literals = parts.filter(p => /^'|"/.test(p))
    if (literals.length === parts.length) return literals[0].replace(/^['"]|['"]$/g, '')
  }

  // 数组
  if (t.endsWith('[]') || t.startsWith('Array<')) {
    const inner = t.endsWith('[]') ? t.slice(0, -2) : t.slice(6, -1)
    const sample = arraySample(inner.trim(), propName)
    return sample
  }

  if (t === 'boolean') return true
  if (t === 'number') return numberSample(propName)
  if (t === 'string') return PURPOSEFUL_STRINGS[propName] ?? '示例文本'
  if (t === 'unknown' || t === 'any') return undefined

  // 组件内部定义的字面量联合
  if (/^'/.test(t)) {
    const first = t.split('|')[0]?.trim()?.replace(/^['"]|['"]$/g, '')
    return first
  }

  return objectSample(t, propName) ?? null
}

function numberSample(propName: string): number {
  if (propName === 'publicationId' || propName === 'pubId') return 1
  if (propName === 'zoom') return 1
  if (propName === 'panX' || propName === 'panY') return 0
  if (/count|Count|total|Total/.test(propName)) return 3
  return 1
}

function arraySample(inner: string, propName: string): unknown[] {
  switch (inner) {
    case 'Person':
      return fx.people.slice(0, 3)
    case 'PositionedCard':
      return fx.cards.slice(0, 3)
    case 'PublicationSummary':
      return [fx.publicationSummary, { ...fx.publicationSummary, id: 2, title: '凤阳朱氏 · 支谱' }]
    case 'UserSearchResult':
      return fx.userSearchResults
    case 'AccessRecord':
      return fx.accessRecords
    case 'HistoryDisplayEntry':
      return fx.historyEntries
    case 'PersonDetailItem':
      return fx.personDetailItems
    case 'ChildOrderItem':
      return fx.childItems
    case 'BuiltinSample':
      return [fx.builtinSample]
    case 'AppSelectOption':
      return fx.appSelectOptions
    case 'ValidationIssue':
      return fx.validationIssues
    case 'ParentFamilyItem':
      return [fx.parentFamilyItem]
    case 'string':
      return ['选项一', '选项二']
    default:
      if (/Query|query|search/i.test(propName)) return []
      return []
  }
}

function objectSample(t: string, _propName: string): unknown {
  switch (t) {
    case 'Person':
      return fx.person
    case 'PublicationSettings':
      return fx.settings
    case 'PublicationData':
      return fx.publication
    case 'PublicationLayout':
      return fx.layout
    case 'PositionedCard':
      return fx.firstCard
    case 'FamilyUnit':
      return fx.families[0]
    case 'PublicationSummary':
      return fx.publicationSummary
    case 'BuiltinSample':
      return fx.builtinSample
    case 'AppSelectOption':
      return fx.appSelectOptions[0]
    case 'UserSearchResult':
      return fx.userSearchResults[0]
    case 'AccessRecord':
      return fx.accessRecords[0]
    case 'HistoryDisplayEntry':
      return fx.historyEntries[0]
    case 'PersonDetailItem':
      return fx.personDetailItems[0]
    case 'ChildOrderItem':
      return fx.childItems[0]
    case 'KinshipTerm':
      return fx.kinshipTerm
    case 'PersonConflictState':
      return fx.conflictState
    case 'ValidationResult':
      return fx.validationResult
    case 'IconName':
      return 'book'
    default:
      break
  }
  if (PERSON_LIKE.has(t)) return fx.person
  if (/Term|Kinship/.test(t)) return fx.kinshipTerm
  if (/Settings/.test(t)) return fx.settings
  if (/Summary/.test(t)) return fx.publicationSummary
  if (/\[\]$/.test(t)) return []
  // 未知对象类型：给空壳，让错误边界把「缺什么」暴露出来，而不是猜
  return {}
}

/** 只填必填 props；带函数默认值（defaultSource）的必填项也必须显式给，因为函数默认值不一定是可渲染数据 */
export function autoProps(props: PropSpec[]): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const prop of props) {
    if (!prop.required) continue
    out[prop.name] = sampleValue(prop.type, prop.name)
  }
  return out
}

export const iconNames = Object.keys(ICONS)
