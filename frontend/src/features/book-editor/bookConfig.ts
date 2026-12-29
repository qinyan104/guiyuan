import type { MarriedOutMode } from './bookModel'

export type BookStylePreset = 'classic' | 'modern' | 'concise'
export type BookMaleSuffix = 'gong' | 'none'
export type BookFemaleSuffix = 'shi-single' | 'shi-all' | 'none'
export type BookDateFormat = 'chinese' | 'arabic'
export type BookPrivacyMode = 'none' | 'hide-living-dates' | 'mask-living-name'
export type BookClauseKey = 'parent' | 'identity' | 'life' | 'marriage'

export type BookSectionId =
  | 'cover'
  | 'preface'
  | 'editorial'
  | 'toc'
  | 'lineage'
  | 'biographies'
  | 'marriedOut'
  | 'others'
  | 'index'

export interface BookSectionConfig {
  id: BookSectionId
  enabled: boolean
}

export interface BookTextRules {
  stylePreset: BookStylePreset
  maleSuffix: BookMaleSuffix
  femaleSuffix: BookFemaleSuffix
  dateFormat: BookDateFormat
  includeTitleName: boolean
  includeClan: boolean
  includeLifeClauses: boolean
  includeMarriages: boolean
  includeNotes: boolean
  privacyMode: BookPrivacyMode
  clauseOrder: BookClauseKey[]
}

export interface BookFrontMatterOverrides {
  title?: string
  subtitle?: string
  ancestralOrigin?: string
  hallName?: string
  familyMotto?: string
  description?: string
  revisionNotes?: string
  /** 凡例逐条精修（每项为一条；undefined 表示沿用自动生成） */
  editorialNotes?: string[]
}

export interface BookLayoutOptions {
  modernPaper: 'a4' | 'b5'
  modernAccent: 'vermilion' | 'ink' | 'pine' | 'indigo'
  modernPaperTone: 'white' | 'warm'
  modernFontSize: number
  includeIndex: boolean
  gujiStyle: 'zhusilan' | 'wusilan' | 'lanyin'
  gujiFont: 'fangsong' | 'songti' | 'kaiti'
  gujiPunct: 'zhudian' | 'ink'
  gujiPaper: 'a4' | 'b5'
  gujiPaperTone: 'white' | 'xuan' | 'bamboo'
  gujiLayoutMode: 'spread' | 'single'
  showFishTail: boolean
  inlineJiazhu: boolean
  gujiFoldGuide: boolean
  sealText: string
}

export interface BookExportConfig {
  version: 1
  marriedOutMode: MarriedOutMode
  layout: BookLayoutOptions
  textRules: BookTextRules
  sections: BookSectionConfig[]
  /** 单人传文精修覆盖：key 为 personId，value 为人工润色后的完整传文（不污染画布原数据） */
  personOverrides: Record<string, string>
  /** 卷首精修覆盖（书名/副标题/谱序/堂号/家训/凡例，不污染原族谱数据） */
  frontMatterOverrides: BookFrontMatterOverrides
}

export const BOOK_SECTION_META: Record<BookSectionId, { label: string; desc: string }> = {
  cover: { label: '封面', desc: '书名、堂号与修订版次' },
  preface: { label: '谱序与家训', desc: '家族源流、堂号、家训与修谱记事' },
  editorial: { label: '凡例', desc: '编纂体例与体裁说明' },
  toc: { label: '目录与概览', desc: '章节目录与各世规模分布' },
  lineage: { label: '世系表', desc: '世代承系与配偶子女总表' },
  biographies: { label: '各世行传', desc: '按世代编排的人物传文' },
  marriedOut: { label: '外嫁支录', desc: '外嫁支独立附卷（按体例显示）' },
  others: { label: '其他人物', desc: '世次不详或未入主脉成员' },
  index: { label: '人名索引', desc: '按世次检索的人名索引' },
}

export const BOOK_CLAUSE_LABELS: Record<BookClauseKey, string> = {
  parent: '承系父母',
  identity: '字号支派',
  life: '生卒履历',
  marriage: '婚配子女',
}

export const DEFAULT_BOOK_SECTION_ORDER: BookSectionId[] = [
  'cover',
  'preface',
  'editorial',
  'toc',
  'lineage',
  'biographies',
  'marriedOut',
  'others',
  'index',
]

export const DEFAULT_CLAUSE_ORDER: BookClauseKey[] = ['parent', 'identity', 'life', 'marriage']

export function createDefaultBookTextRules(): BookTextRules {
  return {
    stylePreset: 'classic',
    maleSuffix: 'gong',
    femaleSuffix: 'shi-single',
    dateFormat: 'chinese',
    includeTitleName: true,
    includeClan: true,
    includeLifeClauses: true,
    includeMarriages: true,
    includeNotes: true,
    privacyMode: 'none',
    clauseOrder: [...DEFAULT_CLAUSE_ORDER],
  }
}

export function createDefaultBookSections(): BookSectionConfig[] {
  return DEFAULT_BOOK_SECTION_ORDER.map(id => ({ id, enabled: true }))
}

export function createDefaultBookLayoutOptions(): BookLayoutOptions {
  return {
    modernPaper: 'a4',
    modernAccent: 'vermilion',
    modernPaperTone: 'white',
    modernFontSize: 11,
    includeIndex: true,
    gujiStyle: 'zhusilan',
    gujiFont: 'fangsong',
    gujiPunct: 'zhudian',
    gujiPaper: 'a4',
    gujiPaperTone: 'white',
    gujiLayoutMode: 'spread',
    showFishTail: true,
    inlineJiazhu: true,
    gujiFoldGuide: false,
    sealText: '',
  }
}

export function createDefaultBookExportConfig(): BookExportConfig {
  return {
    version: 1,
    marriedOutMode: 'stop-at-daughter',
    layout: createDefaultBookLayoutOptions(),
    textRules: createDefaultBookTextRules(),
    sections: createDefaultBookSections(),
    personOverrides: {},
    frontMatterOverrides: {},
  }
}

export function applyBookStylePreset(current: BookTextRules, preset: BookStylePreset): BookTextRules {
  if (preset === 'classic') {
    return {
      ...current,
      stylePreset: 'classic',
      maleSuffix: 'gong',
      femaleSuffix: 'shi-single',
      dateFormat: 'chinese',
      includeTitleName: true,
      includeClan: true,
      includeLifeClauses: true,
      includeMarriages: true,
      includeNotes: true,
      clauseOrder: ['parent', 'identity', 'life', 'marriage'],
    }
  }
  if (preset === 'modern') {
    return {
      ...current,
      stylePreset: 'modern',
      maleSuffix: 'none',
      femaleSuffix: 'none',
      dateFormat: 'arabic',
      includeTitleName: true,
      includeClan: true,
      includeLifeClauses: true,
      includeMarriages: true,
      includeNotes: true,
      clauseOrder: ['identity', 'parent', 'life', 'marriage'],
    }
  }
  return {
    ...current,
    stylePreset: 'concise',
    maleSuffix: 'none',
    femaleSuffix: 'none',
    dateFormat: 'arabic',
    includeTitleName: false,
    includeClan: false,
    includeLifeClauses: true,
    includeMarriages: true,
    includeNotes: false,
    clauseOrder: ['parent', 'life', 'marriage', 'identity'],
  }
}

function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === 'string' && allowed.includes(value as T)
}

export function normalizeBookTextRules(input: unknown): BookTextRules {
  const defaults = createDefaultBookTextRules()
  if (!input || typeof input !== 'object') return defaults
  const raw = input as Partial<Record<keyof BookTextRules, unknown>>

  const rawOrder = Array.isArray(raw.clauseOrder) ? raw.clauseOrder : []
  const clauseOrder: BookClauseKey[] = []
  for (const item of rawOrder) {
    if (isOneOf(item, DEFAULT_CLAUSE_ORDER) && !clauseOrder.includes(item)) {
      clauseOrder.push(item)
    }
  }
  for (const key of DEFAULT_CLAUSE_ORDER) {
    if (!clauseOrder.includes(key)) clauseOrder.push(key)
  }

  return {
    stylePreset: isOneOf(raw.stylePreset, ['classic', 'modern', 'concise'] as const)
      ? raw.stylePreset
      : defaults.stylePreset,
    maleSuffix: isOneOf(raw.maleSuffix, ['gong', 'none'] as const) ? raw.maleSuffix : defaults.maleSuffix,
    femaleSuffix: isOneOf(raw.femaleSuffix, ['shi-single', 'shi-all', 'none'] as const)
      ? raw.femaleSuffix
      : defaults.femaleSuffix,
    dateFormat: isOneOf(raw.dateFormat, ['chinese', 'arabic'] as const) ? raw.dateFormat : defaults.dateFormat,
    includeTitleName: typeof raw.includeTitleName === 'boolean' ? raw.includeTitleName : defaults.includeTitleName,
    includeClan: typeof raw.includeClan === 'boolean' ? raw.includeClan : defaults.includeClan,
    includeLifeClauses:
      typeof raw.includeLifeClauses === 'boolean' ? raw.includeLifeClauses : defaults.includeLifeClauses,
    includeMarriages: typeof raw.includeMarriages === 'boolean' ? raw.includeMarriages : defaults.includeMarriages,
    includeNotes: typeof raw.includeNotes === 'boolean' ? raw.includeNotes : defaults.includeNotes,
    privacyMode: isOneOf(raw.privacyMode, ['none', 'hide-living-dates', 'mask-living-name'] as const)
      ? raw.privacyMode
      : defaults.privacyMode,
    clauseOrder,
  }
}

export function normalizeBookSections(input: unknown): BookSectionConfig[] {
  if (!Array.isArray(input)) return createDefaultBookSections()
  const result: BookSectionConfig[] = []
  const seen = new Set<BookSectionId>()
  for (const item of input) {
    if (!item || typeof item !== 'object') continue
    const raw = item as { id?: unknown; enabled?: unknown }
    if (!isOneOf(raw.id, DEFAULT_BOOK_SECTION_ORDER) || seen.has(raw.id)) continue
    seen.add(raw.id)
    result.push({ id: raw.id, enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true })
  }
  for (const id of DEFAULT_BOOK_SECTION_ORDER) {
    if (!seen.has(id)) result.push({ id, enabled: true })
  }
  return result
}

export function normalizePersonOverrides(input: unknown): Record<string, string> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {}
  const result: Record<string, string> = {}
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (!key || typeof value !== 'string') continue
    const trimmed = value.trim()
    if (trimmed) result[key] = trimmed
  }
  return result
}

export function normalizeFrontMatterOverrides(input: unknown): BookFrontMatterOverrides {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {}
  const raw = input as Record<string, unknown>
  const out: BookFrontMatterOverrides = {}
  const keys = ['title', 'ancestralOrigin', 'hallName', 'familyMotto', 'description', 'revisionNotes'] as const
  for (const key of keys) {
    if (typeof raw[key] === 'string' && raw[key].trim()) {
      out[key] = raw[key].trim()
    }
  }
  if (typeof raw.subtitle === 'string') {
    out.subtitle = raw.subtitle.trim()
  }
  if (Array.isArray(raw.editorialNotes)) {
    const cleaned = raw.editorialNotes
      .filter((item): item is string => typeof item === 'string')
      .map(item => item.trim())
      .filter(Boolean)
    if (cleaned.length > 0) out.editorialNotes = cleaned
  }
  return out
}

export function normalizeBookLayoutOptions(input: unknown): BookLayoutOptions {
  const defaults = createDefaultBookLayoutOptions()
  if (!input || typeof input !== 'object' || Array.isArray(input)) return defaults
  const raw = input as Partial<Record<keyof BookLayoutOptions, unknown>>
  return {
    modernPaper: isOneOf(raw.modernPaper, ['a4', 'b5'] as const) ? raw.modernPaper : defaults.modernPaper,
    modernAccent: isOneOf(raw.modernAccent, ['vermilion', 'ink', 'pine', 'indigo'] as const)
      ? raw.modernAccent
      : defaults.modernAccent,
    modernPaperTone: isOneOf(raw.modernPaperTone, ['white', 'warm'] as const)
      ? raw.modernPaperTone
      : defaults.modernPaperTone,
    modernFontSize:
      raw.modernFontSize === 9.5 || raw.modernFontSize === 11 || raw.modernFontSize === 12.5
        ? raw.modernFontSize
        : defaults.modernFontSize,
    includeIndex: typeof raw.includeIndex === 'boolean' ? raw.includeIndex : defaults.includeIndex,
    gujiStyle: isOneOf(raw.gujiStyle, ['zhusilan', 'wusilan', 'lanyin'] as const) ? raw.gujiStyle : defaults.gujiStyle,
    gujiFont: isOneOf(raw.gujiFont, ['fangsong', 'songti', 'kaiti'] as const) ? raw.gujiFont : defaults.gujiFont,
    gujiPunct: isOneOf(raw.gujiPunct, ['zhudian', 'ink'] as const) ? raw.gujiPunct : defaults.gujiPunct,
    gujiPaper: isOneOf(raw.gujiPaper, ['a4', 'b5'] as const) ? raw.gujiPaper : defaults.gujiPaper,
    gujiPaperTone: isOneOf(raw.gujiPaperTone, ['white', 'xuan', 'bamboo'] as const)
      ? raw.gujiPaperTone
      : defaults.gujiPaperTone,
    gujiLayoutMode: isOneOf(raw.gujiLayoutMode, ['spread', 'single'] as const)
      ? raw.gujiLayoutMode
      : defaults.gujiLayoutMode,
    showFishTail: typeof raw.showFishTail === 'boolean' ? raw.showFishTail : defaults.showFishTail,
    inlineJiazhu: typeof raw.inlineJiazhu === 'boolean' ? raw.inlineJiazhu : defaults.inlineJiazhu,
    gujiFoldGuide: typeof raw.gujiFoldGuide === 'boolean' ? raw.gujiFoldGuide : defaults.gujiFoldGuide,
    sealText: typeof raw.sealText === 'string' ? raw.sealText.slice(0, 6) : defaults.sealText,
  }
}

export function normalizeBookExportConfig(input: unknown): BookExportConfig {
  const defaults = createDefaultBookExportConfig()
  if (!input || typeof input !== 'object') return defaults
  const raw = input as Partial<Record<keyof BookExportConfig, unknown>>
  return {
    version: 1,
    marriedOutMode: isOneOf(raw.marriedOutMode, ['stop-at-daughter', 'appendix', 'inline'] as const)
      ? raw.marriedOutMode
      : defaults.marriedOutMode,
    layout: normalizeBookLayoutOptions(raw.layout),
    textRules: normalizeBookTextRules(raw.textRules),
    sections: normalizeBookSections(raw.sections),
    personOverrides: normalizePersonOverrides(raw.personOverrides),
    frontMatterOverrides: normalizeFrontMatterOverrides(raw.frontMatterOverrides),
  }
}

export function isBookSectionEnabled(sections: BookSectionConfig[] | undefined, id: BookSectionId): boolean {
  if (!sections) return true
  const found = sections.find(item => item.id === id)
  return found ? found.enabled : true
}

export function orderedEnabledSectionIds(
  sections: BookSectionConfig[] | undefined,
  fallback: BookSectionId[] = DEFAULT_BOOK_SECTION_ORDER,
): BookSectionId[] {
  const list = sections ?? fallback.map(id => ({ id, enabled: true }))
  return list.filter(item => item.enabled).map(item => item.id)
}
