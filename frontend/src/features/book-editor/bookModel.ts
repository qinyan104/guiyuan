import { findFamilyEntryPersonId, resolveFamilyBranchMode } from '../../lib/familyBranchMode'
import type { ChildRelationType, FamilyBranchMode, FamilyUnit, Person, PublicationData } from '../../types/family'
import {
  type BookFrontMatterOverrides,
  type BookSectionConfig,
  type BookTextRules,
  createDefaultBookSections,
  createDefaultBookTextRules,
  normalizeBookSections,
  normalizeBookTextRules,
  normalizeFrontMatterOverrides,
  normalizePersonOverrides,
} from './bookConfig'

export type MarriedOutMode = 'stop-at-daughter' | 'appendix' | 'inline'

export interface BookModelOptions {
  marriedOutMode?: MarriedOutMode
  textRules?: BookTextRules
  sections?: BookSectionConfig[]
  personOverrides?: Record<string, string>
  frontMatterOverrides?: BookFrontMatterOverrides
}

/** All display text is normalized plain text. Escaping belongs to each renderer. */
export interface BookPrefaceModel {
  description?: string
  ancestralOrigin?: string
  hallName?: string
  familyMotto?: string
  identitySentence?: string
  revisionNotes?: string
}

export interface BookMarriageRecord {
  familyId: string
  relationLabel: string
  branchMode?: FamilyBranchMode
  spouseName?: string
  spouseSummary?: string
  childrenClause?: string
}

export interface BookPersonEntry {
  personId: string
  name: string
  recordName: string
  generation: number | null
  generationLabel: string
  isMarriedOutBranch: boolean
  parentClause?: string
  titleName?: string
  clan?: string
  lifeClauses: string[]
  marriages: BookMarriageRecord[]
  spouses: string[]
  childrenClause?: string
  extraParentClauses: string[]
  mountClause?: string
  note?: string
  /** 是否存在人工精修覆盖传文 */
  isOverridden?: boolean
}

export interface BookGenerationSection {
  generation: number
  chineseLabel: string
  entries: BookPersonEntry[]
}

export interface BookLineageRow {
  personId: string
  generationLabel: string
  name: string
  branchTag?: string
  parentClause?: string
  spouses: string[]
  childrenClause?: string
}

export interface PublicationBookModel {
  title: string
  subtitle?: string
  revision: number
  totalPeopleCount: number
  marriedOutMode: MarriedOutMode
  omittedMarriedOutCount: number
  preface: BookPrefaceModel | null
  editorialNotes: string[]
  generations: BookGenerationSection[]
  marriedOutGenerations: BookGenerationSection[]
  otherEntries: BookPersonEntry[]
  lineageRows: BookLineageRow[]
  textRules: BookTextRules
  sections: BookSectionConfig[]
  personOverrides: Record<string, string>
  frontMatterOverrides: BookFrontMatterOverrides
}

interface LineageNode {
  personId: string
  generation: number
  isMarriedOutBranch: boolean
}

interface ChildReference {
  personId: string
  familyId: string
  branchMode?: FamilyBranchMode
  relationType?: ChildRelationType
}

const CHILD_RELATION_LABELS: Record<ChildRelationType, string> = {
  biological: '',
  adoptive: '嗣',
  foster: '养',
  co_heir: '兼祧',
}

const CHINESE_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九']
const CHINESE_UNITS = ['', '十', '百', '千', '万', '十万', '百万', '千万', '亿']
const CHINESE_YEAR_DIGITS = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九']

export function formatChineseNumber(value: number): string {
  if (!Number.isFinite(value)) return ''
  if (value < 1) return String(value)
  if (value >= 1e9) return String(Math.floor(value))
  const digits: string[] = []
  let remaining = Math.floor(value)
  let unit = 0
  let zeroPending = false

  while (remaining > 0) {
    const digit = remaining % 10
    if (digit === 0) {
      if (digits.length > 0) zeroPending = true
    } else {
      if (zeroPending) digits.unshift('零')
      const omitOne = digit === 1 && unit === 1 && remaining === digit
      digits.unshift(`${omitOne ? '' : CHINESE_DIGITS[digit]}${CHINESE_UNITS[unit] || ''}`)
      zeroPending = false
    }
    remaining = Math.floor(remaining / 10)
    unit += 1
  }

  return digits.join('')
}

function chineseYear(value: string): string {
  return value
    .split('')
    .map(digit => CHINESE_YEAR_DIGITS[Number(digit)] || digit)
    .join('')
}

function genealogyDate(value: string, dateFormat: BookTextRules['dateFormat'] = 'chinese'): string {
  const clean = normalizeText(value)
  if (dateFormat === 'arabic') {
    const dateParts = clean.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/)
    if (dateParts) return `${dateParts[1]}年${Number(dateParts[2])}月${Number(dateParts[3])}日`
    if (/^\d{4}$/.test(clean)) return `${clean}年`
    return clean
  }
  const dateParts = clean.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/)
  if (dateParts)
    return `${chineseYear(dateParts[1])}年${formatChineseNumber(Number(dateParts[2]))}月${formatChineseNumber(Number(dateParts[3]))}日`
  if (/^\d{4}$/.test(clean)) return `${chineseYear(clean)}年`
  return clean.replace(/\d{4}(?=年)/g, chineseYear).replace(/\d+(?=[月日])/g, part => formatChineseNumber(Number(part)))
}

function genealogyAge(value: string, dateFormat: BookTextRules['dateFormat'] = 'chinese'): string {
  const clean = normalizeText(value)
  const age = clean.match(/^(\d+)(岁)?$/)
  if (!age) return clean
  return dateFormat === 'arabic'
    ? `${Number(age[1])}${age[2] || ''}`
    : `${formatChineseNumber(Number(age[1]))}${age[2] || ''}`
}

function normalizeText(value: string): string {
  return value.trim().replace(/[\r\n]+/g, ' ')
}

function isLivingPerson(person?: Person): boolean {
  if (!person) return false
  if (person.deceased) return false
  if (person.death?.trim()) return false
  if (typeof person.deathYear === 'number' && Number.isFinite(person.deathYear)) return false
  return true
}

function maskLivingName(rawName: string): string {
  const chars = Array.from(rawName)
  if (chars.length <= 1) return rawName
  return `${chars[0]}${'某'.repeat(chars.length - 1)}`
}

function personName(person?: Person, rules?: BookTextRules): string {
  const base = normalizeText(person?.name || '未命名')
  if (rules?.privacyMode === 'mask-living-name' && isLivingPerson(person)) {
    return maskLivingName(base)
  }
  return base
}

/**
 * 人物正名：遵循 textRules 称谓规则（默认男性加「公」、单字姓女性补「氏」）。
 */
function recordName(person: Person, rules?: BookTextRules): string {
  const name = personName(person, rules)
  const maleSuffix = rules?.maleSuffix ?? 'gong'
  const femaleSuffix = rules?.femaleSuffix ?? 'shi-single'
  if (person.gender === 'male') {
    if (maleSuffix === 'none') return name
    return name.endsWith('公') ? name : `${name}公`
  }
  if (person.gender === 'female') {
    if (femaleSuffix === 'none') return name
    if (name.endsWith('氏')) return name
    if (femaleSuffix === 'shi-all') return `${name}氏`
    return Array.from(name).length === 1 ? `${name}氏` : name
  }
  return name
}

function spouseDisplayName(person: Person, rules?: BookTextRules): string {
  return recordName(person, rules)
}

interface BookFamilyIndex {
  adultFamiliesByPerson: Map<string, FamilyUnit[]>
  parentFamiliesByChild: Map<string, FamilyUnit[]>
  childPersonIds: Set<string>
  childOrderByOwner: Map<string, Record<'male' | 'female' | 'unknown', Map<string, number>>>
}

function buildFamilyIndex(data: PublicationData): BookFamilyIndex {
  const index: BookFamilyIndex = {
    adultFamiliesByPerson: new Map(),
    parentFamiliesByChild: new Map(),
    childPersonIds: new Set(),
    childOrderByOwner: new Map(),
  }
  for (const family of Object.values(data.families)) {
    for (const adultId of family.adults) {
      const families = index.adultFamiliesByPerson.get(adultId) ?? []
      families.push(family)
      index.adultFamiliesByPerson.set(adultId, families)
    }
    for (const childId of family.children) {
      index.childPersonIds.add(childId)
      const families = index.parentFamiliesByChild.get(childId) ?? []
      families.push(family)
      index.parentFamiliesByChild.set(childId, families)
    }
  }
  for (const [personId, families] of index.adultFamiliesByPerson) {
    families.sort((a, b) => {
      const remarried = (family: FamilyUnit) =>
        family.adults.some(id => id !== personId && family.adultRelations?.[id] === 'remarried') ? 1 : 0
      return remarried(a) - remarried(b)
    })
    const orders = {
      male: new Map<string, number>(),
      female: new Map<string, number>(),
      unknown: new Map<string, number>(),
    }
    for (const family of families) {
      if (findFamilyLineageAdult(data, family.id, index.childPersonIds) !== personId) continue
      for (const childId of family.children) {
        const gender = data.people[childId]?.gender
        if (gender && !orders[gender].has(childId)) orders[gender].set(childId, orders[gender].size)
      }
    }
    index.childOrderByOwner.set(personId, orders)
  }
  return index
}

function parentFamiliesFor(personId: string, index: BookFamilyIndex): string[] {
  return (index.parentFamiliesByChild.get(personId) ?? []).map(family => family.id)
}

/** 多父母家庭时优先使用主家庭，其次取第一个有效家庭，避免把合法数据判为冲突。 */
function primaryParentFamilyFor(personId: string, data: PublicationData, index: BookFamilyIndex): string | null {
  const candidates = index.parentFamiliesByChild.get(personId)
  if (!candidates?.length) return null
  const declared = data.people[personId]?.primaryParentFamilyId
  if (declared && candidates.some(family => family.id === declared)) return declared
  return candidates[0].id
}

/** 识别家庭中属于本谱承系脉络的核心成年人（兼容 adults 顺序任意排列）。 */
function findFamilyLineageAdult(
  data: PublicationData,
  familyId: string,
  childPersonIds: ReadonlySet<string>,
): string | undefined {
  const family = data.families[familyId]
  if (!family) return undefined
  const entry = findFamilyEntryPersonId(data, familyId, childPersonIds)
  if (entry && data.people[entry]) return entry

  const validAdults = family.adults.filter(id => Boolean(data.people[id]))
  if (validAdults.length === 0) return undefined

  const branchMode = resolveFamilyBranchMode(data, familyId, childPersonIds)
  if (branchMode === 'married-out' || branchMode === 'uxorilocal') {
    const female = validAdults.find(id => data.people[id]?.gender === 'female')
    if (female) return female
    return validAdults[1] ?? validAdults[0]
  }
  return validAdults[0]
}

function isLineageOwnerOfFamily(
  personId: string,
  family: FamilyUnit,
  data: PublicationData,
  childPersonIds: ReadonlySet<string>,
): boolean {
  if (!family.adults.includes(personId)) return false
  const owner = findFamilyLineageAdult(data, family.id, childPersonIds)
  return owner === personId
}

/** 按原配优先、继配在后的顺序列出某人的婚姻家庭。 */
function orderedFamiliesForPerson(
  personId: string,
  data: PublicationData,
  index: BookFamilyIndex,
  requireOwner: boolean,
): FamilyUnit[] {
  const matched = index.adultFamiliesByPerson.get(personId) ?? []
  return requireOwner
    ? matched.filter(family => isLineageOwnerOfFamily(personId, family, data, index.childPersonIds))
    : matched
}

function ordinalPrefix(index: number): string {
  if (index === 0) return '长'
  if (index === 1) return '次'
  return formatChineseNumber(index + 1)
}

/**
 * 将家庭子女按「先男后女」分组并各自独立计序（长子、次子；长女、次女）。
 */
function partitionFamilyChildren(family: FamilyUnit, data: PublicationData) {
  const validIds = [...new Set(family.children.filter(id => Boolean(data.people[id])))]
  const sons: string[] = []
  const daughters: string[] = []
  const unknowns: string[] = []
  for (const id of validIds) {
    const gender = data.people[id].gender
    if (gender === 'male') sons.push(id)
    else if (gender === 'female') daughters.push(id)
    else unknowns.push(id)
  }
  return { sons, daughters, unknowns, allOrdered: [...sons, ...daughters, ...unknowns] }
}

function formatChildEntry(
  childId: string,
  indexInGroup: number,
  suffix: '子' | '女' | '子女',
  family: FamilyUnit,
  data: PublicationData,
  branchTag: string,
  rules: BookTextRules,
): string {
  const relation = family.childRelations?.[childId]
  const relationPrefix = relation ? CHILD_RELATION_LABELS[relation] : ''
  return `${relationPrefix}${ordinalPrefix(indexInGroup)}${suffix}${personName(data.people[childId], rules)}${branchTag}`
}

function formatChildrenClauseForFamily(
  family: FamilyUnit,
  data: PublicationData,
  branchMode: FamilyBranchMode | undefined,
  marriedOutMode: MarriedOutMode,
  rules: BookTextRules,
): string | null {
  const { sons, daughters, unknowns } = partitionFamilyChildren(family, data)
  if (sons.length === 0 && daughters.length === 0 && unknowns.length === 0) return null

  const branchTag =
    branchMode === 'married-out' && marriedOutMode === 'appendix'
      ? '（详外嫁支录）'
      : branchMode === 'uxorilocal'
        ? '（招婿支）'
        : ''

  const formatCount = (n: number) => (rules.dateFormat === 'arabic' ? String(n) : formatChineseNumber(n))
  const parts: string[] = []
  if (sons.length > 0) {
    const list = sons.map((id, idx) => formatChildEntry(id, idx, '子', family, data, branchTag, rules))
    parts.push(`生子${formatCount(sons.length)}：${list.join('、')}`)
  }
  if (daughters.length > 0) {
    const list = daughters.map((id, idx) => formatChildEntry(id, idx, '女', family, data, branchTag, rules))
    parts.push(`生女${formatCount(daughters.length)}：${list.join('、')}`)
  }
  if (unknowns.length > 0) {
    const list = unknowns.map((id, idx) => formatChildEntry(id, idx, '子女', family, data, branchTag, rules))
    parts.push(`${parts.length > 0 ? '子女' : '生子女'}${formatCount(unknowns.length)}：${list.join('、')}`)
  }
  return parts.join('；')
}

function formatCalendarPrefix(calendar: Person['birthCalendar'], text: string): string {
  if (calendar === 'lunar' && !/农历|阴历/.test(text)) return '农历'
  return ''
}

function lifeClauses(person: Person, rules: BookTextRules): string[] {
  if (!rules.includeLifeClauses) return []
  const hideLivingBirth =
    (rules.privacyMode === 'hide-living-dates' || rules.privacyMode === 'mask-living-name') && isLivingPerson(person)
  const clauses: string[] = []
  if (!hideLivingBirth) {
    const birthRaw = person.birth?.trim()
    if (birthRaw) {
      const formatted = genealogyDate(birthRaw, rules.dateFormat)
      clauses.push(`生于${formatCalendarPrefix(person.birthCalendar, formatted)}${formatted}`)
    } else if (typeof person.birthYear === 'number' && Number.isFinite(person.birthYear)) {
      const yearStr = String(Math.trunc(person.birthYear))
      const formatted = rules.dateFormat === 'arabic' ? `${yearStr}年` : `${chineseYear(yearStr)}年`
      clauses.push(`生于${formatCalendarPrefix(person.birthCalendar, formatted)}${formatted}`)
    }
  } else {
    clauses.push('今健在（生年已隐去）')
  }

  const deathRaw = person.death?.trim()
  if (deathRaw === '不详' || deathRaw === '未详' || deathRaw === '卒年未详') {
    clauses.push('卒年未详')
  } else if (deathRaw) {
    const formatted = genealogyDate(deathRaw, rules.dateFormat)
    clauses.push(`卒于${formatCalendarPrefix(person.deathCalendar, formatted)}${formatted}`)
  } else if (typeof person.deathYear === 'number' && Number.isFinite(person.deathYear)) {
    const yearStr = String(Math.trunc(person.deathYear))
    const formatted = rules.dateFormat === 'arabic' ? `${yearStr}年` : `${chineseYear(yearStr)}年`
    clauses.push(`卒于${formatCalendarPrefix(person.deathCalendar, formatted)}${formatted}`)
  } else if (person.deceased) {
    clauses.push('卒年未详')
  }

  if (person.age?.trim()) clauses.push(`享年${genealogyAge(person.age, rules.dateFormat)}`)
  return clauses
}

function buildSpouseSummary(spouse: Person, rules: BookTextRules): string | undefined {
  const parts = [
    ...(rules.includeTitleName && spouse.titleName?.trim() ? [`字（号）${normalizeText(spouse.titleName)}`] : []),
    ...(rules.includeClan && spouse.clan?.trim() ? [`系${normalizeText(spouse.clan)}`] : []),
    ...lifeClauses(spouse, rules),
    ...(rules.includeNotes && spouse.note?.trim() ? [`附记：${normalizeText(spouse.note)}`] : []),
  ]
  return parts.length > 0 ? parts.join('，') : undefined
}

function buildMarriagesForPerson(
  personId: string,
  data: PublicationData,
  index: BookFamilyIndex,
  marriedOutMode: MarriedOutMode,
  requireOwner: boolean,
  rules: BookTextRules,
): BookMarriageRecord[] {
  if (!rules.includeMarriages) return []
  const families = orderedFamiliesForPerson(personId, data, index, requireOwner)
  if (families.length === 0) return []
  const self = data.people[personId]

  const records: BookMarriageRecord[] = []
  const spouseFamiliesCount = families.filter(f =>
    f.adults.some(id => id !== personId && Boolean(data.people[id])),
  ).length
  let spouseFamilySeq = 0

  for (const family of families) {
    const branchMode = resolveFamilyBranchMode(data, family.id, index.childPersonIds)
    const spouseIds = family.adults.filter(id => id !== personId && Boolean(data.people[id]))
    const childrenClause = formatChildrenClauseForFamily(family, data, branchMode, marriedOutMode, rules) ?? undefined

    if (spouseIds.length === 0) {
      if (childrenClause) {
        records.push({ familyId: family.id, relationLabel: '', branchMode, childrenClause })
      }
      continue
    }

    const seq = spouseFamilySeq++
    const isMulti = spouseFamiliesCount > 1
    const isFemaleSelf = self?.gender === 'female'
    let relationLabel: string
    if (branchMode === 'married-out' && isFemaleSelf) {
      relationLabel = isMulti ? (seq === 0 ? '初适' : '再适') : '适'
    } else if (branchMode === 'uxorilocal' && isFemaleSelf) {
      relationLabel = isMulti ? (seq === 0 ? '初赘' : '再赘') : '招赘'
    } else {
      relationLabel = isMulti ? (seq === 0 ? '元配' : '继配') : '配'
    }

    const spouseNamesList = spouseIds.map(id => spouseDisplayName(data.people[id], rules))
    const spouseSummaries = spouseIds
      .map(id => buildSpouseSummary(data.people[id], rules))
      .filter((summary): summary is string => Boolean(summary))

    records.push({
      familyId: family.id,
      relationLabel,
      branchMode,
      spouseName: spouseNamesList.join('、'),
      spouseSummary: spouseSummaries.length > 0 ? spouseSummaries.join('；') : undefined,
      childrenClause,
    })
  }

  return records
}

function buildParentClause(
  personId: string,
  data: PublicationData,
  index: BookFamilyIndex,
  rules: BookTextRules,
): string | undefined {
  const familyId = primaryParentFamilyFor(personId, data, index)
  if (!familyId) return undefined
  const family = data.families[familyId]
  if (!family) return undefined

  const self = data.people[personId]
  const owner = findFamilyLineageAdult(data, familyId, index.childPersonIds)
  const orders = owner ? index.childOrderByOwner.get(owner) : undefined
  let ordinalLabel: string
  if (self.gender === 'male') {
    ordinalLabel = `${ordinalPrefix(orders?.male.get(personId) ?? 0)}子`
  } else if (self.gender === 'female') {
    ordinalLabel = `${ordinalPrefix(orders?.female.get(personId) ?? 0)}女`
  } else {
    ordinalLabel = `${ordinalPrefix(orders?.unknown.get(personId) ?? 0)}子女`
  }

  const relation = family.childRelations?.[personId]
  const relationPrefix = relation ? CHILD_RELATION_LABELS[relation] : ''
  const branchMode = resolveFamilyBranchMode(data, familyId, index.childPersonIds)
  const validAdults = family.adults.filter(id => Boolean(data.people[id]))
  if (validAdults.length === 0) return undefined

  let parentLabel: string
  if (branchMode === 'married-out') {
    // 外嫁支子女清晰列出双亲（父、母），避免仅看母亲或仅看外婿造成断线
    parentLabel = validAdults.map(id => recordName(data.people[id], rules)).join('、')
  } else {
    parentLabel = recordName(data.people[owner ?? validAdults[0]], rules)
  }

  return `${parentLabel}${relationPrefix}${ordinalLabel}`
}

/** 多父母家庭中，除主家庭外的其他父母关系用附记表达，不改变正文世系。 */
function extraParentClauses(
  personId: string,
  data: PublicationData,
  index: BookFamilyIndex,
  rules: BookTextRules,
): string[] {
  const families = parentFamiliesFor(personId, index)
  if (families.length <= 1) return []
  const primary = primaryParentFamilyFor(personId, data, index)
  return families
    .filter(familyId => familyId !== primary)
    .flatMap(familyId => {
      const family = data.families[familyId]
      const parents = family.adults
        .filter(id => id !== personId && data.people[id])
        .map(id => recordName(data.people[id], rules))
      if (parents.length === 0) return []
      const relation = family.childRelations?.[personId]
      const relationLabel = relation ? `（${CHILD_RELATION_LABELS[relation] || '另系'}）` : '（另系）'
      return [`又系${parents.join('、')}名下${relationLabel}`]
    })
}

function buildMountClause(person: Person): string | undefined {
  if (!person.isMountPoint || !person.mountPointTarget) return undefined
  const targetTitle = person.mountPointTarget.publicationTitle?.trim()
  const count = person.mountPointTarget.mountSummary?.personCount
  const countText = typeof count === 'number' && count > 0 ? `（凡${formatChineseNumber(count)}人）` : ''
  if (targetTitle) return `下接支谱《${normalizeText(targetTitle)}》${countText}`
  return `下接挂载支谱${countText}`
}

function walkUpToRoot(startId: string, data: PublicationData, index: BookFamilyIndex): string {
  let current = startId
  const seen = new Set<string>()
  while (true) {
    if (seen.has(current)) throw new Error(`世系关系存在循环：${data.people[startId]?.name || startId}`)
    seen.add(current)
    const familyId = primaryParentFamilyFor(current, data, index)
    if (!familyId) return current
    const parentId = findFamilyLineageAdult(data, familyId, index.childPersonIds)
    if (!parentId || !data.people[parentId]) {
      throw new Error(`世系关系不完整：无法确定 ${data.people[current]?.name || current} 的承系长辈`)
    }
    current = parentId
  }
}

function generationFor(personId: string, data: PublicationData, index: BookFamilyIndex): number {
  let current = personId
  let generation = 0
  const seen = new Set<string>()
  while (true) {
    if (seen.has(current)) throw new Error(`世系关系存在循环：${data.people[personId]?.name || personId}`)
    seen.add(current)
    const familyId = primaryParentFamilyFor(current, data, index)
    if (!familyId) return generation
    const parentId = findFamilyLineageAdult(data, familyId, index.childPersonIds)
    if (!parentId || !data.people[parentId]) {
      throw new Error(`世系关系不完整：无法确定 ${data.people[current]?.name || current} 的承系长辈`)
    }
    current = parentId
    generation += 1
  }
}

function rootIds(data: PublicationData, index: BookFamilyIndex): string[] {
  const focusFamily = data.families[data.focusFamilyId]
  const focusAdult = focusFamily ? findFamilyLineageAdult(data, focusFamily.id, index.childPersonIds) : undefined
  if (focusAdult) {
    return [walkUpToRoot(focusAdult, data, index)]
  }

  const roots = Object.keys(data.people).filter(id => !index.childPersonIds.has(id))
  return roots.length > 0 ? roots : Object.keys(data.people)
}

function ownedChildrenFor(personId: string, data: PublicationData, index: BookFamilyIndex): ChildReference[] {
  const families = orderedFamiliesForPerson(personId, data, index, true)
  const unique = new Map<string, ChildReference>()
  for (const family of families) {
    const branchMode = resolveFamilyBranchMode(data, family.id, index.childPersonIds)
    const { allOrdered } = partitionFamilyChildren(family, data)
    for (const childId of allOrdered) {
      if (!unique.has(childId)) {
        unique.set(childId, {
          personId: childId,
          familyId: family.id,
          branchMode,
          relationType: family.childRelations?.[childId],
        })
      }
    }
  }
  return [...unique.values()]
}

function buildLineageGraph(data: PublicationData, index: BookFamilyIndex) {
  const mainNodes: LineageNode[] = []
  const marriedOutNodes: LineageNode[] = []
  const mainGenerations = new Map<string, number>()
  const marriedOutSeeds: LineageNode[] = []

  const mainQueue: LineageNode[] = rootIds(data, index).map(personId => ({
    personId,
    generation: generationFor(personId, data, index),
    isMarriedOutBranch: false,
  }))

  let cursor = 0
  while (cursor < mainQueue.length) {
    const next = mainQueue[cursor++]
    const known = mainGenerations.get(next.personId)
    if (known !== undefined) continue
    mainGenerations.set(next.personId, next.generation)
    mainNodes.push(next)

    for (const child of ownedChildrenFor(next.personId, data, index)) {
      if (primaryParentFamilyFor(child.personId, data, index) !== child.familyId) continue
      if (child.branchMode === 'married-out') {
        marriedOutSeeds.push({
          personId: child.personId,
          generation: next.generation + 1,
          isMarriedOutBranch: true,
        })
      } else {
        mainQueue.push({
          personId: child.personId,
          generation: next.generation + 1,
          isMarriedOutBranch: false,
        })
      }
    }
  }

  // An unmarked biological second parent at a different generation is
  // contradictory data. Adoption, fostering and co-heir links are valid
  // additional parents and retain the primary family's generation.
  for (const [childId, families] of index.parentFamiliesByChild) {
    if (families.length < 2) continue
    const childGeneration = mainGenerations.get(childId)
    const primaryId = primaryParentFamilyFor(childId, data, index)
    const primaryRelation = primaryId ? data.families[primaryId]?.childRelations?.[childId] : undefined
    if (childGeneration === undefined || (primaryRelation && primaryRelation !== 'biological')) continue
    for (const family of families) {
      if (family.id === primaryId) continue
      const relation = family.childRelations?.[childId]
      if (relation && relation !== 'biological') continue
      const parentId = findFamilyLineageAdult(data, family.id, index.childPersonIds)
      const parentGeneration = parentId ? mainGenerations.get(parentId) : undefined
      if (parentGeneration !== undefined && parentGeneration + 1 !== childGeneration) {
        throw new Error(`世系关系冲突：${data.people[childId]?.name || childId} 世代不一致`)
      }
    }
  }

  const marriedOutGenerations = new Map<string, number>()
  let moCursor = 0
  while (moCursor < marriedOutSeeds.length) {
    const next = marriedOutSeeds[moCursor++]
    if (mainGenerations.has(next.personId)) continue
    const known = marriedOutGenerations.get(next.personId)
    if (known !== undefined) continue
    marriedOutGenerations.set(next.personId, next.generation)
    marriedOutNodes.push(next)

    for (const child of ownedChildrenFor(next.personId, data, index)) {
      if (primaryParentFamilyFor(child.personId, data, index) !== child.familyId) continue
      if (!mainGenerations.has(child.personId)) {
        marriedOutSeeds.push({
          personId: child.personId,
          generation: next.generation + 1,
          isMarriedOutBranch: true,
        })
      }
    }
  }

  return { mainNodes, marriedOutNodes }
}

function buildPersonEntry(
  node: LineageNode | { personId: string; isMarriedOutBranch: false },
  data: PublicationData,
  index: BookFamilyIndex,
  marriedOutMode: MarriedOutMode,
  requireOwner: boolean,
  rules: BookTextRules,
): BookPersonEntry {
  const person = data.people[node.personId]
  const generation = 'generation' in node ? node.generation + 1 : null
  const marriages = buildMarriagesForPerson(node.personId, data, index, marriedOutMode, requireOwner, rules)
  const spouses = marriages.map(m => m.spouseName).filter((name): name is string => Boolean(name))
  const combinedChildren = marriages
    .map(m => m.childrenClause)
    .filter((clause): clause is string => Boolean(clause))
    .join('；')

  return {
    personId: node.personId,
    name: personName(person, rules),
    recordName: recordName(person, rules),
    generation,
    generationLabel: generation === null ? '世次不详' : `${formatChineseNumber(generation)}世`,
    isMarriedOutBranch: node.isMarriedOutBranch,
    parentClause:
      generation !== null && generation > 1 ? buildParentClause(node.personId, data, index, rules) : undefined,
    titleName: rules.includeTitleName && person.titleName?.trim() ? normalizeText(person.titleName) : undefined,
    clan: rules.includeClan && person.clan?.trim() ? normalizeText(person.clan) : undefined,
    lifeClauses: lifeClauses(person, rules),
    marriages,
    spouses,
    childrenClause: combinedChildren || undefined,
    extraParentClauses: rules.includeNotes ? extraParentClauses(node.personId, data, index, rules) : [],
    mountClause: rules.includeNotes ? buildMountClause(person) : undefined,
    note: rules.includeNotes && person.note?.trim() ? normalizeText(person.note) : undefined,
  }
}

function groupByGeneration(
  nodes: LineageNode[],
  data: PublicationData,
  index: BookFamilyIndex,
  marriedOutMode: MarriedOutMode,
  rules: BookTextRules,
): BookGenerationSection[] {
  const map = new Map<number, BookGenerationSection>()
  const sorted = [...nodes].sort((a, b) => a.generation - b.generation)
  for (const node of sorted) {
    const gen = node.generation + 1
    let section = map.get(gen)
    if (!section) {
      section = { generation: gen, chineseLabel: `${formatChineseNumber(gen)}世`, entries: [] }
      map.set(gen, section)
    }
    section.entries.push(buildPersonEntry(node, data, index, marriedOutMode, true, rules))
  }
  return [...map.values()].sort((a, b) => a.generation - b.generation)
}

function buildPreface(data: PublicationData): BookPrefaceModel | null {
  const info = data.info
  if (!info) return null
  const preface: BookPrefaceModel = {
    description: info.description?.trim() ? normalizeText(info.description) : undefined,
    ancestralOrigin: info.ancestralOrigin?.trim() ? normalizeText(info.ancestralOrigin) : undefined,
    hallName: info.hallName?.trim() ? normalizeText(info.hallName) : undefined,
    familyMotto: info.familyMotto?.trim() ? normalizeText(info.familyMotto) : undefined,
    revisionNotes: info.revisionNotes?.trim() ? normalizeText(info.revisionNotes) : undefined,
  }
  const identity = [
    preface.ancestralOrigin !== undefined ? `原籍${preface.ancestralOrigin}` : '',
    preface.hallName !== undefined ? `堂号${preface.hallName}` : '',
    preface.familyMotto !== undefined ? `家训为“${preface.familyMotto}”` : '',
  ].filter(Boolean)
  if (identity.length > 0) preface.identitySentence = `${identity.join('，')}。`
  return preface.description || preface.identitySentence || preface.revisionNotes ? preface : null
}

/** 供 Markdown / Typst / 现代谱书 / 古籍竖排共享的标准人物传文拼装（支持自定义句式顺序与单人精修覆盖）。 */
export function formatBookPersonBiography(
  entry: BookPersonEntry,
  options: {
    includeIdentityInProse?: boolean
    clauseOrder?: BookTextRules['clauseOrder']
    overrides?: Record<string, string>
    ignoreOverride?: boolean
  } = {},
): string {
  if (!options.ignoreOverride) {
    const custom = options.overrides?.[entry.personId]?.trim()
    if (custom) return custom
  }
  const includeIdentity = options.includeIdentityInProse !== false
  const order = options.clauseOrder ?? ['parent', 'identity', 'life', 'marriage']
  const clauses: string[] = []

  if (entry.generation === null) clauses.push('世次不详')
  if (entry.isMarriedOutBranch) clauses.push('外嫁支')

  for (const slot of order) {
    if (slot === 'parent') {
      if (entry.parentClause) clauses.push(entry.parentClause)
    } else if (slot === 'identity') {
      if (includeIdentity && entry.titleName !== undefined) clauses.push(`字（号）${entry.titleName}`)
      if (includeIdentity && entry.clan !== undefined) clauses.push(`系${entry.clan}`)
    } else if (slot === 'life') {
      clauses.push(...entry.lifeClauses)
    } else if (slot === 'marriage') {
      if (entry.marriages.length > 0) {
        const marriageSegments = entry.marriages
          .map(marriage => {
            const spousePart = marriage.spouseName
              ? `${marriage.relationLabel}${marriage.spouseName}${marriage.spouseSummary ? `（${marriage.spouseSummary}）` : ''}`
              : ''
            return [spousePart, marriage.childrenClause].filter(Boolean).join('，')
          })
          .filter(Boolean)
        if (marriageSegments.length > 0) {
          clauses.push(marriageSegments.join('；'))
        }
      } else {
        if (entry.spouses.length > 0) clauses.push(`配${entry.spouses.join('、')}`)
        if (entry.childrenClause) clauses.push(entry.childrenClause)
      }
    }
  }

  return `${entry.recordName}${clauses.length > 0 ? `，${clauses.join('，')}` : ''}。`
}

/** 供所有渲染器共享的人物附记与另系归属列表。 */
export function formatBookPersonNotes(entry: BookPersonEntry): string[] {
  return [
    ...entry.extraParentClauses.map(clause => `另系归属：${clause}。`),
    ...(entry.mountClause ? [`支谱衔接：${entry.mountClause}。`] : []),
    ...(entry.note ? [`附记：${entry.note}`] : []),
  ]
}

export function buildPublicationBookModel(data: PublicationData, options: BookModelOptions = {}): PublicationBookModel {
  const marriedOutMode: MarriedOutMode =
    options.marriedOutMode === 'appendix' || options.marriedOutMode === 'inline'
      ? options.marriedOutMode
      : 'stop-at-daughter'
  const textRules = options.textRules ? normalizeBookTextRules(options.textRules) : createDefaultBookTextRules()
  const sections = options.sections ? normalizeBookSections(options.sections) : createDefaultBookSections()
  const personOverrides = options.personOverrides ? normalizePersonOverrides(options.personOverrides) : {}
  const frontMatterOverrides = options.frontMatterOverrides
    ? normalizeFrontMatterOverrides(options.frontMatterOverrides)
    : {}

  const index = buildFamilyIndex(data)
  const { mainNodes, marriedOutNodes } = buildLineageGraph(data, index)

  const allReachedIds = [...mainNodes, ...marriedOutNodes].map(node => node.personId)
  const coveredIds = new Set(
    allReachedIds.flatMap(personId => [
      personId,
      ...(index.adultFamiliesByPerson.get(personId) ?? []).flatMap(family => family.adults),
    ]),
  )

  const generations =
    marriedOutMode === 'inline'
      ? groupByGeneration([...mainNodes, ...marriedOutNodes], data, index, marriedOutMode, textRules)
      : groupByGeneration(mainNodes, data, index, marriedOutMode, textRules)

  const marriedOutGenerations =
    marriedOutMode === 'appendix' ? groupByGeneration(marriedOutNodes, data, index, marriedOutMode, textRules) : []

  const omittedMarriedOutCount = marriedOutMode === 'stop-at-daughter' ? marriedOutNodes.length : 0
  const otherEntries = Object.keys(data.people)
    .filter(personId => !coveredIds.has(personId))
    .map(personId =>
      buildPersonEntry({ personId, isMarriedOutBranch: false }, data, index, marriedOutMode, false, textRules),
    )
  const totalPeopleCount = Object.keys(data.people).length
  const revision = data.revision ?? 0

  const markOverrides = (entries: BookPersonEntry[]) => {
    for (const entry of entries) {
      if (personOverrides[entry.personId]) entry.isOverridden = true
    }
  }
  for (const section of generations) markOverrides(section.entries)
  for (const section of marriedOutGenerations) markOverrides(section.entries)
  markOverrides(otherEntries)

  const basePreface = buildPreface(data)
  const mergedPreface: BookPrefaceModel = {
    description: frontMatterOverrides.description ?? basePreface?.description,
    ancestralOrigin: frontMatterOverrides.ancestralOrigin ?? basePreface?.ancestralOrigin,
    hallName: frontMatterOverrides.hallName ?? basePreface?.hallName,
    familyMotto: frontMatterOverrides.familyMotto ?? basePreface?.familyMotto,
    revisionNotes: frontMatterOverrides.revisionNotes ?? basePreface?.revisionNotes,
  }
  const mergedIdentity = [
    mergedPreface.ancestralOrigin !== undefined ? `原籍${mergedPreface.ancestralOrigin}` : '',
    mergedPreface.hallName !== undefined ? `堂号${mergedPreface.hallName}` : '',
    mergedPreface.familyMotto !== undefined ? `家训为“${mergedPreface.familyMotto}”` : '',
  ].filter(Boolean)
  if (mergedIdentity.length > 0) mergedPreface.identitySentence = `${mergedIdentity.join('，')}。`
  const finalPreface =
    mergedPreface.description || mergedPreface.identitySentence || mergedPreface.revisionNotes ? mergedPreface : null

  const model: PublicationBookModel = {
    title: frontMatterOverrides.title
      ? normalizeText(frontMatterOverrides.title)
      : normalizeText(data.title || '未命名族谱'),
    subtitle:
      frontMatterOverrides.subtitle !== undefined
        ? frontMatterOverrides.subtitle
          ? normalizeText(frontMatterOverrides.subtitle)
          : undefined
        : data.subtitle?.trim()
          ? normalizeText(data.subtitle)
          : undefined,
    revision,
    totalPeopleCount,
    marriedOutMode,
    omittedMarriedOutCount,
    preface: finalPreface,
    editorialNotes: [],
    generations,
    marriedOutGenerations,
    otherEntries,
    lineageRows: [],
    textRules,
    sections,
    personOverrides,
    frontMatterOverrides,
  }

  model.lineageRows = buildLineageRows(model)
  model.editorialNotes =
    frontMatterOverrides.editorialNotes && frontMatterOverrides.editorialNotes.length > 0
      ? frontMatterOverrides.editorialNotes
      : buildEditorialNotes(model)
  return model
}

function buildLineageRows(model: PublicationBookModel): BookLineageRow[] {
  const toRow = (entry: BookPersonEntry, branchTag?: string): BookLineageRow => ({
    personId: entry.personId,
    generationLabel: entry.generationLabel,
    name: entry.name,
    branchTag: branchTag ?? (entry.isMarriedOutBranch ? '外嫁支' : undefined),
    parentClause: entry.parentClause,
    spouses: entry.spouses,
    childrenClause: entry.childrenClause,
  })
  return [
    ...model.generations.flatMap(section => section.entries.map(entry => toRow(entry))),
    ...model.marriedOutGenerations.flatMap(section => section.entries.map(entry => toRow(entry, '外嫁支'))),
    ...model.otherEntries.map(entry => toRow(entry, '世次不详')),
  ]
}

function buildEditorialNotes(model: PublicationBookModel): string[] {
  if (model.totalPeopleCount === 0) return []
  const revisionText = model.revision > 0 ? `第${formatChineseNumber(model.revision)}修` : '初修本'
  const notes: string[] = [
    `本谱世次依承系脉络自上而下编排，共${formatChineseNumber(model.generations.length)}世，入谱${formatChineseNumber(model.totalPeopleCount)}人（${revisionText}）。`,
    '生卒纪年除注明农历者外均用公元纪年，正文以汉字书写；世次不详者另列于后。',
  ]
  if (model.marriedOutMode === 'stop-at-daughter') {
    notes.push('女儿记「适某」及所生子女，外孙及以下不另立传。')
    if (model.omittedMarriedOutCount > 0) {
      notes.push(`按本谱体例，未续立外嫁后裔凡${formatChineseNumber(model.omittedMarriedOutCount)}人。`)
    }
  } else if (model.marriedOutMode === 'appendix') {
    notes.push('主世系只录本宗（含招婿支），外嫁后裔另列《外嫁支录》。')
  } else {
    notes.push('外嫁后裔按世次并入正文，并逐条标注「外嫁支」。')
  }
  notes.push(
    '配偶依原配、继配、招赘、外嫁分别称配、元配、继配、招赘、适；兼祧、嗣养等另系关系以主家庭承系，其余列入附记。',
  )
  notes.push('书末附人名索引，按世次列名，便于检索。')
  return notes
}
