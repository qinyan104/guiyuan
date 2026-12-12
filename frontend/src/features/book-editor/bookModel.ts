import { findFamilyEntryPersonId, resolveFamilyBranchMode } from '../../lib/familyBranchMode'
import type { ChildRelationType, FamilyBranchMode, Person, PublicationData } from '../../types/family'

/** All display text is normalized plain text. Escaping belongs to each renderer. */
export interface BookPrefaceModel {
  description?: string
  ancestralOrigin?: string
  hallName?: string
  familyMotto?: string
  identitySentence?: string
  revisionNotes?: string
}

export interface BookPersonEntry {
  personId: string
  name: string
  recordName: string
  generation: number | null
  generationLabel: string
  titleName?: string
  clan?: string
  lifeClauses: string[]
  spouses: string[]
  childrenClause?: string
  extraParentClauses: string[]
  note?: string
}

export interface BookGenerationSection {
  generation: number
  chineseLabel: string
  entries: BookPersonEntry[]
}

export interface PublicationBookModel {
  title: string
  subtitle?: string
  revision: number
  totalPeopleCount: number
  preface: BookPrefaceModel | null
  generations: BookGenerationSection[]
  otherEntries: BookPersonEntry[]
}

interface LineageNode {
  personId: string
  generation: number
}

interface ChildReference {
  personId: string
  familyId: string
  branchMode?: FamilyBranchMode
  mainLine: boolean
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

function genealogyDate(value: string): string {
  const clean = normalizeText(value)
  const dateParts = clean.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/)
  if (dateParts)
    return `${chineseYear(dateParts[1])}年${formatChineseNumber(Number(dateParts[2]))}月${formatChineseNumber(Number(dateParts[3]))}日`
  return clean.replace(/\d{4}(?=年)/g, chineseYear).replace(/\d+(?=[月日])/g, part => formatChineseNumber(Number(part)))
}

function genealogyAge(value: string): string {
  const clean = normalizeText(value)
  const age = clean.match(/^(\d+)(岁)?$/)
  return age ? `${formatChineseNumber(Number(age[1]))}${age[2] || ''}` : clean
}

function normalizeText(value: string): string {
  return value.trim().replace(/[\r\n]+/g, ' ')
}

function personName(person?: Person): string {
  return normalizeText(person?.name || '未命名')
}

function recordName(person: Person): string {
  const name = personName(person)
  if (person.gender === 'male') return `${name}公`
  if (person.gender === 'female' && !name.endsWith('氏')) return `${name}氏`
  return name
}

function spouseName(person: Person): string {
  const name = personName(person)
  if (person.gender === 'female' && !name.endsWith('氏')) return `${name}氏`
  if (person.gender === 'male') return `${name}公`
  return name
}

function isMainLineChild(adults: string[], personId: string, branchMode?: FamilyBranchMode): boolean {
  const adultIndex = adults.indexOf(personId)
  if (adultIndex === 0) return branchMode !== 'married-out'
  if (adultIndex === 1) return branchMode !== 'uxorilocal'
  return true
}

function allChildIds(data: PublicationData): ReadonlySet<string> {
  return new Set(Object.values(data.families).flatMap(family => family.children))
}

function familyChildrenFor(
  personId: string,
  data: PublicationData,
  childPersonIds: ReadonlySet<string>,
): ChildReference[] {
  const references = Object.values(data.families).flatMap(family =>
    family.adults.includes(personId)
      ? family.children
          .filter(childId => Boolean(data.people[childId]))
          .map(childId => ({
            personId: childId,
            familyId: family.id,
            branchMode: resolveFamilyBranchMode(data, family.id, childPersonIds),
            relationType: family.childRelations?.[childId],
            mainLine: isMainLineChild(
              family.adults,
              personId,
              resolveFamilyBranchMode(data, family.id, childPersonIds),
            ),
          }))
      : [],
  )
  const unique = new Map<string, ChildReference>()
  references.forEach(reference => {
    unique.set(reference.personId, unique.get(reference.personId) || reference)
  })
  return [...unique.values()]
}

function childIdsFor(personId: string, data: PublicationData, childPersonIds: ReadonlySet<string>): string[] {
  return familyChildrenFor(personId, data, childPersonIds)
    .filter(reference => reference.mainLine)
    .map(reference => reference.personId)
}

function parentFamiliesFor(personId: string, data: PublicationData): string[] {
  return Object.values(data.families)
    .filter(family => family.children.includes(personId))
    .map(family => family.id)
}

/** 多父母家庭时优先使用主家庭，其次取第一个有效家庭，避免把合法数据判为冲突。 */
function primaryParentFamilyFor(personId: string, data: PublicationData): string | null {
  const candidates = parentFamiliesFor(personId, data)
  if (candidates.length === 0) return null
  const declared = data.people[personId]?.primaryParentFamilyId
  if (declared && candidates.includes(declared)) return declared
  return candidates[0]
}

function generationFor(personId: string, data: PublicationData, childPersonIds: ReadonlySet<string>): number {
  let current = personId
  let generation = 0
  const seen = new Set<string>()
  while (true) {
    if (seen.has(current)) throw new Error(`世系关系存在循环：${data.people[personId]?.name || personId}`)
    seen.add(current)
    const familyId = primaryParentFamilyFor(current, data)
    if (!familyId) return generation
    const family = data.families[familyId]
    const branchMode = resolveFamilyBranchMode(data, family.id, childPersonIds)
    const parentId = branchMode === 'married-out' ? family.adults[1] : family.adults[0]
    if (!parentId || !data.people[parentId])
      throw new Error(`世系关系不完整：无法确定 ${data.people[current]?.name || current} 的承系长辈`)
    current = parentId
    generation += 1
  }
}

function rootIds(data: PublicationData, childPersonIds: ReadonlySet<string>): string[] {
  const focusFamily = data.families[data.focusFamilyId]
  const focusEntry = focusFamily ? findFamilyEntryPersonId(data, focusFamily.id, childPersonIds) : undefined
  const focusRoot = focusEntry || focusFamily?.adults.find(id => Boolean(data.people[id]))
  if (focusRoot) return [focusRoot]

  const roots = Object.keys(data.people).filter(id => !childPersonIds.has(id))
  return roots.length > 0 ? roots : Object.keys(data.people)
}

function buildLineage(data: PublicationData, childPersonIds: ReadonlySet<string>): LineageNode[] {
  const result: LineageNode[] = []
  const generations = new Map<string, number>()
  const queue = rootIds(data, childPersonIds).map(personId => ({
    personId,
    generation: generationFor(personId, data, childPersonIds),
  }))
  let cursor = 0

  while (cursor < queue.length) {
    const next = queue[cursor++]
    const knownGeneration = generations.get(next.personId)
    if (knownGeneration !== undefined) {
      if (knownGeneration !== next.generation)
        throw new Error(`世系关系冲突：${data.people[next.personId]?.name || next.personId} 世代不一致`)
      continue
    }
    generations.set(next.personId, next.generation)
    result.push(next)
    queue.push(
      ...childIdsFor(next.personId, data, childPersonIds).map(personId => ({
        personId,
        generation: next.generation + 1,
      })),
    )
  }

  return result
}

function spouseNames(personId: string, data: PublicationData): string[] {
  return [
    ...new Set(
      Object.values(data.families)
        .filter(family => family.adults.includes(personId))
        .flatMap(family =>
          family.adults.filter(id => id !== personId && data.people[id]).map(id => spouseName(data.people[id])),
        ),
    ),
  ]
}

function childLabel(person: Person, index: number): string {
  const ordinal = index === 0 ? '长' : index === 1 ? '次' : formatChineseNumber(index + 1)
  if (person.gender === 'male') return `${ordinal}子`
  if (person.gender === 'female') return `${ordinal}女`
  return `${ordinal}子女`
}

function childClause(personId: string, data: PublicationData, childPersonIds: ReadonlySet<string>): string | null {
  const children = familyChildrenFor(personId, data, childPersonIds)
  if (children.length === 0) return null

  const genders = new Set(children.map(reference => data.people[reference.personId].gender))
  const label =
    genders.size === 1 && genders.has('male') ? '子' : genders.size === 1 && genders.has('female') ? '女' : '子女'
  const names = children.map((reference, index) => {
    const branch =
      reference.branchMode === 'married-out' ? '（外嫁支）' : reference.branchMode === 'uxorilocal' ? '（招婿支）' : ''
    const relation = reference.relationType ? CHILD_RELATION_LABELS[reference.relationType] : ''
    const prefix = relation ? `${relation}` : ''
    return `${prefix}${childLabel(data.people[reference.personId], index)}${personName(data.people[reference.personId])}${branch}`
  })
  return `生${label}${formatChineseNumber(children.length)}：${names.join('、')}`
}

function lifeClauses(person: Person): string[] {
  const clauses: string[] = []
  if (person.birth) clauses.push(`生于${genealogyDate(person.birth)}`)
  if (person.death) clauses.push(`卒于${genealogyDate(person.death)}`)
  else if (person.deceased) clauses.push('卒年未详')
  if (person.age) clauses.push(`享年${genealogyAge(person.age)}`)
  return clauses
}

/** 多父母家庭中，除主家庭外的其他父母关系用附记表达，不改变正文世系。 */
function extraParentClauses(personId: string, data: PublicationData): string[] {
  const families = parentFamiliesFor(personId, data)
  if (families.length <= 1) return []
  const primary = primaryParentFamilyFor(personId, data)
  return families
    .filter(familyId => familyId !== primary)
    .flatMap(familyId => {
      const family = data.families[familyId]
      const parents = family.adults
        .filter(id => id !== personId && data.people[id])
        .map(id => personName(data.people[id]))
      if (parents.length === 0) return []
      const relation = family.childRelations?.[personId]
      const relationLabel = relation ? `（${CHILD_RELATION_LABELS[relation] || '另系'}）` : '（另系）'
      return [`又系${parents.join('、')}名下${relationLabel}`]
    })
}

function buildPersonEntry(
  node: LineageNode | { personId: string },
  data: PublicationData,
  childPersonIds: ReadonlySet<string>,
): BookPersonEntry {
  const person = data.people[node.personId]
  const generation = 'generation' in node ? node.generation + 1 : null
  return {
    personId: node.personId,
    name: personName(person),
    recordName: recordName(person),
    generation,
    generationLabel: generation === null ? '世次不详' : `${formatChineseNumber(generation)}世`,
    titleName: person.titleName ? normalizeText(person.titleName) : undefined,
    clan: person.clan ? normalizeText(person.clan) : undefined,
    lifeClauses: lifeClauses(person),
    spouses: spouseNames(node.personId, data),
    childrenClause: childClause(node.personId, data, childPersonIds) ?? undefined,
    extraParentClauses: extraParentClauses(node.personId, data),
    note: person.note?.trim() ? normalizeText(person.note) : undefined,
  }
}

function buildPreface(data: PublicationData): BookPrefaceModel | null {
  const info = data.info
  if (!info) return null
  const preface: BookPrefaceModel = {
    description: info.description?.trim() ? normalizeText(info.description) : undefined,
    ancestralOrigin: info.ancestralOrigin ? normalizeText(info.ancestralOrigin) : undefined,
    hallName: info.hallName ? normalizeText(info.hallName) : undefined,
    familyMotto: info.familyMotto ? normalizeText(info.familyMotto) : undefined,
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

export function buildPublicationBookModel(data: PublicationData): PublicationBookModel {
  const childPersonIds = allChildIds(data)
  const lineage = buildLineage(data, childPersonIds)
  const coveredIds = new Set(
    lineage.flatMap(node => [
      node.personId,
      ...Object.values(data.families)
        .filter(family => family.adults.includes(node.personId))
        .flatMap(family => family.adults),
    ]),
  )
  const generations: BookGenerationSection[] = []
  for (const node of lineage) {
    const generation = node.generation + 1
    let section = generations[generations.length - 1]
    if (!section || section.generation !== generation) {
      section = { generation, chineseLabel: `${formatChineseNumber(generation)}世`, entries: [] }
      generations.push(section)
    }
    section.entries.push(buildPersonEntry(node, data, childPersonIds))
  }
  return {
    title: normalizeText(data.title || '未命名族谱'),
    subtitle: data.subtitle?.trim() ? normalizeText(data.subtitle) : undefined,
    revision: data.revision ?? 0,
    totalPeopleCount: Object.keys(data.people).length,
    preface: buildPreface(data),
    generations,
    otherEntries: Object.keys(data.people)
      .filter(personId => !coveredIds.has(personId))
      .map(personId => buildPersonEntry({ personId }, data, childPersonIds)),
  }
}
