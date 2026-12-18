import type {
  ChildRelationType,
  FamilyUnit,
  FamilyBranchMode,
  Gender,
  Person,
  PublicationData,
  PublicationOperationPayload,
  PublicationOperationResult,
  ValidationIssue,
} from '../../types/family'
import { findFamilyEntryPersonId } from '../../lib/familyBranchMode'
import { suggestLineageNote } from '../../lib/lineageLabels'
import { validatePublicationData } from '../validation/draftSchema'

export type RelationshipAction =
  | { type: 'add-spouse'; personId: string }
  | { type: 'add-remarriage-spouse'; personId: string }
  | { type: 'add-child'; personId: string; gender: Gender; familyId?: string }
  | {
      type: 'add-children-batch'
      personId: string
      familyId?: string
      children: Array<{ name: string; gender: Gender }>
    }
  | {
      type: 'reparent-person'
      personId: string
      targetParentPersonId: string
      targetFamilyId?: string
      relationType?: ChildRelationType
    }
  | { type: 'link-existing-spouse'; personId: string; spousePersonId: string; remarried?: boolean }
  | { type: 'merge-people'; targetPersonId: string; sourcePersonId: string }
  | { type: 'add-parents'; personId: string }
  | { type: 'focus-branch'; personId: string }
  | { type: 'set-branch-mode'; personId: string; branchMode: FamilyBranchMode }
  | { type: 'swap-partners'; personId: string }
  | { type: 'move-child'; parentPersonId: string; childId: string; direction: -1 | 1 }
  | { type: 'set-child-relation'; parentPersonId: string; childId: string; relationType: ChildRelationType }
  | {
      type: 'link-adoptive-child'
      parentPersonId: string
      childId: string
      relationType: Exclude<ChildRelationType, 'biological'>
    }
  | { type: 'set-primary-parent-family'; personId: string; familyId: string }
  | { type: 'remove-spouse'; personId: string }
  | { type: 'remove-parents'; personId: string }
  | { type: 'delete-person'; personId: string }

export interface DeleteImpactSummary {
  spouseNames: string[]
  parentNames: string[]
  childNames: string[]
  removedFamilyIds: string[]
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function issue(path: string, message: string): ValidationIssue {
  return {
    code: 'operation-conflict',
    path,
    message,
  }
}

function fail(path: string, message: string): PublicationOperationResult {
  return {
    ok: false,
    issues: [issue(path, message)],
  }
}

function succeed(payload: PublicationOperationPayload): PublicationOperationResult {
  return {
    ok: true,
    value: payload,
  }
}

function listFamilies(publication: PublicationData): FamilyUnit[] {
  return Object.values(publication.families)
}

function isPersonId(value: string | undefined): value is string {
  return typeof value === 'string' && value.length > 0
}

function getPersonName(publication: PublicationData, personId: string): string {
  return publication.people[personId]?.name ?? personId
}

function getNextEntityId(publication: PublicationData, prefix: 'p' | 'f'): string {
  const collection = prefix === 'p' ? Object.keys(publication.people) : Object.keys(publication.families)
  let maxId = 0

  collection.forEach(id => {
    if (!id.startsWith(prefix)) {
      return
    }

    const numeric = Number(id.slice(1))
    if (Number.isFinite(numeric)) {
      maxId = Math.max(maxId, numeric)
    }
  })

  return `${prefix}${maxId + 1}`
}

function createPerson(publication: PublicationData, input: { name: string; gender: Gender; note?: string }): Person {
  const id = getNextEntityId(publication, 'p')
  const person: Person = {
    id,
    name: input.name,
    gender: input.gender,
    note: input.note,
  }

  publication.people[id] = person
  return person
}

function findAdultFamilyIdForPerson(publication: PublicationData, personId: string): string | undefined {
  return listFamilies(publication).find(family => family.adults.includes(personId))?.id
}

function findParentFamilyIdForPerson(publication: PublicationData, personId: string): string | undefined {
  return listFamilies(publication).find(family => family.children.includes(personId))?.id
}

function ensureAdultFamily(publication: PublicationData, personId: string): FamilyUnit {
  const existingFamilyId = findAdultFamilyIdForPerson(publication, personId)
  if (existingFamilyId) {
    return publication.families[existingFamilyId]
  }

  const familyId = getNextEntityId(publication, 'f')
  const family: FamilyUnit = {
    id: familyId,
    adults: [personId],
    children: [],
  }

  publication.families[familyId] = family
  return family
}

function familyForAdult(publication: PublicationData, personId: string, familyId?: string): FamilyUnit | undefined {
  if (familyId !== undefined) {
    const family = publication.families[familyId]
    return family?.adults.includes(personId) ? family : undefined
  }
  return ensureAdultFamily(publication, personId)
}

function setChildRelation(family: FamilyUnit, childId: string, relation: ChildRelationType = 'biological') {
  const relations = { ...(family.childRelations ?? {}) }
  if (relation === 'biological') {
    delete relations[childId]
  } else {
    relations[childId] = relation
  }
  family.childRelations = Object.keys(relations).length > 0 ? relations : undefined
}

function primaryParentFamilyId(publication: PublicationData, personId: string): string | undefined {
  const explicit = publication.people[personId]?.primaryParentFamilyId
  if (explicit && publication.families[explicit]?.children.includes(personId)) return explicit
  const parents = listFamilies(publication).filter(family => family.children.includes(personId))
  return (
    parents.find(family => !family.childRelations?.[personId] || family.childRelations[personId] === 'biological')
      ?.id ?? parents[0]?.id
  )
}

function descendantIds(publication: PublicationData, personId: string): Set<string> {
  const childrenByAdult = new Map<string, string[]>()
  for (const family of listFamilies(publication)) {
    for (const adultId of family.adults) {
      const children = childrenByAdult.get(adultId) ?? []
      children.push(...family.children)
      childrenByAdult.set(adultId, children)
    }
  }

  const pending = [personId]
  const seen = new Set<string>()
  while (pending.length > 0) {
    const currentId = pending.pop()
    if (!currentId || seen.has(currentId)) continue
    seen.add(currentId)
    pending.push(...(childrenByAdult.get(currentId) ?? []))
  }
  return seen
}

function remapRelations<T extends string>(
  relations: Record<string, T> | undefined,
  sourceId: string,
  targetId: string,
): Record<string, T> | undefined {
  if (!relations) return undefined
  const remapped = { ...relations }
  if (sourceId in remapped) {
    if (!(targetId in remapped)) remapped[targetId] = remapped[sourceId]
    delete remapped[sourceId]
  }
  return Object.keys(remapped).length > 0 ? remapped : undefined
}

function cleanFamilyRelations(family: FamilyUnit) {
  const childRelations = Object.fromEntries(
    Object.entries(family.childRelations ?? {}).filter(([id]) => family.children.includes(id)),
  )
  family.childRelations = Object.keys(childRelations).length > 0 ? childRelations : undefined
  const adultRelations = Object.fromEntries(
    Object.entries(family.adultRelations ?? {}).filter(([id]) => family.adults.includes(id)),
  )
  family.adultRelations = Object.keys(adultRelations).length > 0 ? adultRelations : undefined
}

function mergePersonFields(target: Person, source: Person) {
  const protectedFields = new Set<keyof Person>(['id', 'dbId', 'rowVersion', 'primaryParentFamilyId', 'note'])
  for (const [field, value] of Object.entries(source) as Array<[keyof Person, Person[keyof Person]]>) {
    if (protectedFields.has(field)) continue
    const current = target[field]
    if (
      current === undefined ||
      current === null ||
      (typeof current === 'string' && (!current.trim() || (field === 'gender' && current === 'unknown')))
    ) {
      if (value !== undefined && value !== null && !(typeof value === 'string' && !value.trim())) {
        Object.assign(target, { [field]: value })
      }
    }
  }
  const targetNote = target.note?.trim()
  const sourceNote = source.note?.trim()
  if (sourceNote && !targetNote?.split('\n').includes(sourceNote)) {
    target.note = targetNote ? `${targetNote}\n${sourceNote}` : sourceNote
  }
}

function mergeFamilyReferences(publication: PublicationData, sourceId: string, targetId: string) {
  for (const family of listFamilies(publication)) {
    family.adults = family.adults.map(id => (id === sourceId ? targetId : id))
    family.children = family.children.map(id => (id === sourceId ? targetId : id))
    family.childRelations = remapRelations(family.childRelations, sourceId, targetId)
    family.adultRelations = remapRelations(family.adultRelations, sourceId, targetId)
    normalizeFamilyMembers(publication, family)
    cleanFamilyRelations(family)
  }

  // Two records can describe the same couple. Keep their ordered children and
  // repoint explicit parent-family references when consolidating that couple.
  const families = listFamilies(publication)
  for (const [index, family] of families.entries()) {
    if (!publication.families[family.id] || family.adults.length < 2) continue
    for (const duplicate of families.slice(index + 1)) {
      if (!publication.families[duplicate.id] || duplicate.adults.length !== family.adults.length) continue
      if (!duplicate.adults.every(id => family.adults.includes(id))) continue
      if (family.branchMode && duplicate.branchMode && family.branchMode !== duplicate.branchMode) continue
      if (
        Object.entries(duplicate.childRelations ?? {}).some(
          ([id, relation]) =>
            family.children.includes(id) && (family.childRelations?.[id] ?? 'biological') !== relation,
        )
      )
        continue
      if (
        Object.entries(duplicate.adultRelations ?? {}).some(
          ([id, relation]) => family.adultRelations?.[id] && family.adultRelations[id] !== relation,
        )
      )
        continue

      family.children = [...new Set([...family.children, ...duplicate.children])]
      family.childRelations = { ...duplicate.childRelations, ...family.childRelations }
      family.adultRelations = { ...duplicate.adultRelations, ...family.adultRelations }
      family.branchMode ??= duplicate.branchMode
      for (const person of Object.values(publication.people)) {
        if (person.primaryParentFamilyId === duplicate.id) person.primaryParentFamilyId = family.id
      }
      if (publication.focusFamilyId === duplicate.id) publication.focusFamilyId = family.id
      delete publication.families[duplicate.id]
      cleanFamilyRelations(family)
    }
  }

  for (const family of listFamilies(publication)) {
    if (family.adults.length !== 1 || family.children.length > 0) continue
    const replacement = listFamilies(publication).find(
      other => other.id !== family.id && other.adults.includes(family.adults[0]),
    )
    if (!replacement) continue
    if (publication.focusFamilyId === family.id) publication.focusFamilyId = replacement.id
    delete publication.families[family.id]
  }

  for (const person of Object.values(publication.people)) {
    const explicit = person.primaryParentFamilyId
    if (explicit && !publication.families[explicit]?.children.includes(person.id)) {
      person.primaryParentFamilyId = primaryParentFamilyId(publication, person.id)
    }
  }
}

function normalizeFamilyMembers(publication: PublicationData, family: FamilyUnit) {
  const normalizedAdults: string[] = []
  family.adults.forEach(adultId => {
    if (isPersonId(adultId) && publication.people[adultId] && !normalizedAdults.includes(adultId)) {
      normalizedAdults.push(adultId)
    }
  })

  const normalizedChildren: string[] = []
  family.children.forEach(childId => {
    if (publication.people[childId] && !normalizedAdults.includes(childId) && !normalizedChildren.includes(childId)) {
      normalizedChildren.push(childId)
    }
  })

  family.adults = normalizedAdults
  family.children = normalizedChildren
}

function ensureVisibleFamilyForPerson(publication: PublicationData, personId: string): string | undefined {
  if (!publication.people[personId]) {
    return undefined
  }

  const familyId = findAdultFamilyIdForPerson(publication, personId)
  if (familyId) {
    return familyId
  }

  return ensureAdultFamily(publication, personId).id
}

function pruneFamilies(publication: PublicationData) {
  Object.values(publication.families).forEach(family => {
    normalizeFamilyMembers(publication, family)
  })

  Object.values(publication.families)
    .filter(family => family.adults.length === 0)
    .forEach(family => {
      const orphanChildIds = [...family.children]
      delete publication.families[family.id]

      orphanChildIds.forEach(childId => {
        ensureVisibleFamilyForPerson(publication, childId)
      })
    })

  Object.values(publication.families).forEach(family => {
    normalizeFamilyMembers(publication, family)
  })
}

function syncSelectionAndFocus(
  publication: PublicationData,
  input: {
    focusCandidates?: Array<string | undefined>
    selectionCandidates?: Array<string | undefined>
  } = {},
): { focusFamilyId: string; selectedPersonId: string } {
  const focusFamilyId =
    [...(input.focusCandidates ?? []), publication.focusFamilyId, Object.keys(publication.families)[0]].find(
      (familyId): familyId is string => Boolean(familyId && publication.families[familyId]),
    ) ?? ''

  const selectedPersonId =
    [...(input.selectionCandidates ?? []), Object.keys(publication.people)[0]].find((personId): personId is string =>
      Boolean(personId && publication.people[personId]),
    ) ?? ''

  publication.focusFamilyId = focusFamilyId

  return {
    focusFamilyId,
    selectedPersonId,
  }
}

function validateOperationResult(publication: PublicationData): ValidationIssue[] {
  return validatePublicationData(publication)
}

function resolveSpouses(publication: PublicationData, personId: string): Person[] {
  const spouseIds = new Set(
    listFamilies(publication)
      .filter(family => family.adults.includes(personId))
      .flatMap(family => family.adults.filter(adultId => adultId !== personId)),
  )
  return [...spouseIds].map(id => publication.people[id]).filter((person): person is Person => Boolean(person))
}

function resolveChildren(publication: PublicationData, personId: string): Person[] {
  const childIds = new Set(
    listFamilies(publication)
      .filter(family => family.adults.includes(personId))
      .flatMap(family => family.children),
  )
  return [...childIds].map(id => publication.people[id]).filter((person): person is Person => Boolean(person))
}

function resolveParents(publication: PublicationData, personId: string): Person[] {
  const parentIds = new Set(
    listFamilies(publication)
      .filter(family => family.children.includes(personId))
      .flatMap(family => family.adults),
  )
  return [...parentIds].map(id => publication.people[id]).filter((person): person is Person => Boolean(person))
}

export function summarizeDeleteImpact(publication: PublicationData, personId: string): DeleteImpactSummary | null {
  const person = publication.people[personId]
  if (!person) {
    return null
  }

  const spouseNames = resolveSpouses(publication, personId).map(spouse => spouse.name)
  const parentNames = resolveParents(publication, personId).map(parent => parent.name)
  const childNames = resolveChildren(publication, personId).map(child => child.name)

  const nextPublication = cloneJson(publication)
  Object.values(nextPublication.families).forEach(family => {
    family.adults = family.adults.filter(adultId => adultId !== personId)
    family.children = family.children.filter(childId => childId !== personId)
  })
  delete nextPublication.people[personId]

  const beforeFamilyIds = new Set(Object.keys(publication.families))
  pruneFamilies(nextPublication)
  const afterFamilyIds = new Set(Object.keys(nextPublication.families))
  const removedFamilyIds = [...beforeFamilyIds].filter(familyId => !afterFamilyIds.has(familyId))

  return {
    spouseNames,
    parentNames,
    childNames,
    removedFamilyIds,
  }
}

export function applyRelationshipAction(
  publication: PublicationData,
  action: RelationshipAction,
): PublicationOperationResult {
  const nextPublication = cloneJson(publication)
  const publicationIssues = validatePublicationData(nextPublication)
  if (publicationIssues.length > 0) {
    return {
      ok: false,
      issues: publicationIssues,
    }
  }

  const primaryPersonId =
    'personId' in action ? action.personId : 'parentPersonId' in action ? action.parentPersonId : action.targetPersonId
  const primaryPerson = nextPublication.people[primaryPersonId]

  if (!primaryPerson) {
    return fail('personId', '目标人物不存在。')
  }

  let focusCandidates: Array<string | undefined> = []
  let selectionCandidates: Array<string | undefined>
  let historyLabel: string

  switch (action.type) {
    case 'add-spouse': {
      const family = ensureAdultFamily(nextPublication, action.personId)
      if (family.adults.filter(isPersonId).length >= 2) {
        return fail('personId', `${primaryPerson.name} 已有配偶关系。`)
      }

      const spouseGender: Gender =
        primaryPerson.gender === 'male' ? 'female' : primaryPerson.gender === 'female' ? 'male' : 'unknown'
      const spouse = createPerson(nextPublication, {
        name: '待命名配偶',
        gender: spouseGender,
        note: '配偶',
      })

      family.adults = [action.personId, spouse.id]
      selectionCandidates = [spouse.id]
      historyLabel = `新增配偶 · ${primaryPerson.name}`
      break
    }

    case 'add-remarriage-spouse': {
      const spouseGender: Gender =
        primaryPerson.gender === 'male' ? 'female' : primaryPerson.gender === 'female' ? 'male' : 'unknown'
      const spouse = createPerson(nextPublication, {
        name: '待命名继室',
        gender: spouseGender,
        note: '再婚配偶',
      })
      const familyId = getNextEntityId(nextPublication, 'f')
      nextPublication.families[familyId] = {
        id: familyId,
        adults: [action.personId, spouse.id],
        children: [],
        adultRelations: { [spouse.id]: 'remarried' },
      }
      focusCandidates = [familyId]
      selectionCandidates = [spouse.id]
      historyLabel = `新增再婚配偶 · ${primaryPerson.name}`
      break
    }

    case 'add-child': {
      const family = familyForAdult(nextPublication, action.personId, action.familyId)
      if (!family) return fail('familyId', '指定的父母家庭无效。')
      const isDaughter = action.gender === 'female'
      const child = createPerson(nextPublication, {
        name: isDaughter ? '待命名女儿' : '待命名儿子',
        gender: action.gender,
      })

      family.children = [...family.children, child.id]
      child.note = suggestLineageNote(nextPublication, child.id) || (isDaughter ? '女儿' : '儿子')
      if (primaryPerson.gender === 'female' || action.familyId) {
        focusCandidates = [family.id]
      }
      selectionCandidates = [child.id]
      historyLabel = `${isDaughter ? '新增女儿' : '新增儿子'} · ${primaryPerson.name}`
      break
    }

    case 'add-children-batch': {
      if (action.children.length === 0) return fail('children', '请至少输入一名子女。')
      const family = familyForAdult(nextPublication, action.personId, action.familyId)
      if (!family) return fail('familyId', '指定的父母家庭无效。')
      if (action.children.some(child => !child.name.trim() || !['male', 'female', 'unknown'].includes(child.gender))) {
        return fail('children', '子女姓名或性别无效。')
      }
      const newChildren = action.children.map(input => {
        const child = createPerson(nextPublication, { name: input.name.trim(), gender: input.gender })
        family.children.push(child.id)
        child.note = suggestLineageNote(nextPublication, child.id) || '子女'
        return child
      })
      selectionCandidates = [newChildren.at(-1)?.id]
      focusCandidates = [family.id]
      historyLabel = `批量新增子女 ${newChildren.length} 人 · ${primaryPerson.name}`
      break
    }

    case 'reparent-person': {
      const targetParent = nextPublication.people[action.targetParentPersonId]
      if (!targetParent) return fail('targetParentPersonId', '目标父母不存在。')
      const descendants = descendantIds(nextPublication, action.personId)
      if (descendants.has(targetParent.id)) {
        return fail('targetParentPersonId', '不能将人物移至其自身或后代名下。')
      }
      const family = familyForAdult(nextPublication, targetParent.id, action.targetFamilyId)
      if (!family) return fail('targetFamilyId', '指定的目标父母家庭无效。')
      if (family.adults.some(id => descendants.has(id))) {
        return fail('targetParentPersonId', '不能将人物移至其自身或后代名下。')
      }

      const oldPrimaryId = primaryParentFamilyId(nextPublication, action.personId)
      if (oldPrimaryId && oldPrimaryId !== family.id) {
        const oldFamily = nextPublication.families[oldPrimaryId]
        oldFamily.children = oldFamily.children.filter(id => id !== action.personId)
        setChildRelation(oldFamily, action.personId)
      }
      if (!family.children.includes(action.personId)) family.children.push(action.personId)
      setChildRelation(family, action.personId, action.relationType)
      primaryPerson.primaryParentFamilyId = family.id
      focusCandidates = [family.id]
      selectionCandidates = [action.personId]
      historyLabel = `调整父母家庭 · ${primaryPerson.name}`
      break
    }

    case 'link-existing-spouse': {
      const spouse = nextPublication.people[action.spousePersonId]
      if (!spouse) return fail('spousePersonId', '目标配偶不存在。')
      if (spouse.id === action.personId) return fail('spousePersonId', '不能将自己关联为配偶。')
      if (
        listFamilies(nextPublication).some(
          family => family.adults.includes(action.personId) && family.adults.includes(spouse.id),
        )
      )
        return fail('spousePersonId', '两人已存在配偶关系。')

      const hasSpouse = listFamilies(nextPublication).some(
        family => family.adults.includes(action.personId) && family.adults.some(id => id !== action.personId),
      )
      let family: FamilyUnit
      if (action.remarried || hasSpouse) {
        const id = getNextEntityId(nextPublication, 'f')
        family = {
          id,
          adults: [action.personId, spouse.id],
          children: [],
          adultRelations: { [spouse.id]: 'remarried' },
        }
        nextPublication.families[id] = family
      } else {
        family =
          listFamilies(nextPublication).find(
            item => item.adults.includes(action.personId) && item.adults.length === 1,
          ) ?? ensureAdultFamily(nextPublication, action.personId)
        family.adults.push(spouse.id)
      }
      for (const redundant of listFamilies(nextPublication)) {
        if (
          redundant.id !== family.id &&
          redundant.adults.length === 1 &&
          redundant.adults[0] === spouse.id &&
          redundant.children.length === 0
        ) {
          if (nextPublication.focusFamilyId === redundant.id) nextPublication.focusFamilyId = family.id
          delete nextPublication.families[redundant.id]
        }
      }
      focusCandidates = [family.id]
      selectionCandidates = [spouse.id]
      historyLabel = `关联已有配偶 · ${primaryPerson.name}`
      break
    }

    case 'merge-people': {
      if (action.targetPersonId === action.sourcePersonId) return fail('sourcePersonId', '不能合并同一人物。')
      const source = nextPublication.people[action.sourcePersonId]
      if (!source) return fail('sourcePersonId', '来源人物不存在。')
      mergePersonFields(primaryPerson, source)
      if (!primaryPerson.primaryParentFamilyId) primaryPerson.primaryParentFamilyId = source.primaryParentFamilyId
      mergeFamilyReferences(nextPublication, source.id, primaryPerson.id)
      delete nextPublication.people[source.id]
      focusCandidates = [nextPublication.focusFamilyId, findAdultFamilyIdForPerson(nextPublication, primaryPerson.id)]
      selectionCandidates = [primaryPerson.id]
      historyLabel = `合并重复人物 · ${primaryPerson.name}`
      break
    }

    case 'add-parents': {
      const parentFamilyId = findParentFamilyIdForPerson(nextPublication, action.personId)
      if (!parentFamilyId) {
        const father = createPerson(nextPublication, { name: '待命名父亲', gender: 'male', note: '父亲' })
        const mother = createPerson(nextPublication, { name: '待命名母亲', gender: 'female', note: '母亲' })
        const familyId = getNextEntityId(nextPublication, 'f')

        nextPublication.families[familyId] = {
          id: familyId,
          adults: [father.id, mother.id],
          children: [action.personId],
        }
        focusCandidates = [familyId]
        selectionCandidates = [father.id]
        historyLabel = `新增父母 · ${primaryPerson.name}`
        break
      }

      const family = nextPublication.families[parentFamilyId]
      const existingParentIds = family.adults.filter(isPersonId)
      if (existingParentIds.length >= 2) {
        return fail('personId', `${primaryPerson.name} 已有完整父母关系。`)
      }

      if (existingParentIds.length === 0) {
        const father = createPerson(nextPublication, { name: '待命名父亲', gender: 'male', note: '父亲' })
        const mother = createPerson(nextPublication, { name: '待命名母亲', gender: 'female', note: '母亲' })
        family.adults = [father.id, mother.id]
        focusCandidates = [family.id]
        selectionCandidates = [father.id]
        historyLabel = `新增父母 · ${primaryPerson.name}`
        break
      }

      const existingParent = nextPublication.people[existingParentIds[0]]
      const parentGender: Gender =
        existingParent?.gender === 'male' ? 'female' : existingParent?.gender === 'female' ? 'male' : 'unknown'
      const parent = createPerson(nextPublication, {
        name: parentGender === 'male' ? '待命名父亲' : parentGender === 'female' ? '待命名母亲' : '待命名父母',
        gender: parentGender,
        note: parentGender === 'male' ? '父亲' : parentGender === 'female' ? '母亲' : '父母',
      })

      family.adults = parentGender === 'male' ? [parent.id, ...existingParentIds] : [...existingParentIds, parent.id]
      focusCandidates = [family.id]
      selectionCandidates = [parent.id]
      historyLabel = `新增父母 · ${primaryPerson.name}`
      break
    }

    case 'focus-branch': {
      const family = ensureAdultFamily(nextPublication, action.personId)
      if (family.adults[0] !== action.personId) {
        family.adults = [action.personId, ...family.adults.filter(adultId => adultId !== action.personId)]
      }

      focusCandidates = [family.id]
      selectionCandidates = [action.personId]
      historyLabel = `设为当前宗支 · ${primaryPerson.name}`
      break
    }

    case 'set-branch-mode': {
      const familyId = findAdultFamilyIdForPerson(nextPublication, action.personId)
      if (!familyId) {
        return fail('personId', `${primaryPerson.name} 暂无可设置的婚配归属。`)
      }

      const entryPersonId = findFamilyEntryPersonId(nextPublication, familyId)
      const entryPerson = entryPersonId ? nextPublication.people[entryPersonId] : null
      if (entryPerson?.gender !== 'female') {
        return fail('personId', '只有女性承支家庭需要区分外嫁或招婿。')
      }

      nextPublication.families[familyId].branchMode = action.branchMode
      focusCandidates = [familyId]
      selectionCandidates = [action.personId]
      historyLabel = `${action.branchMode === 'uxorilocal' ? '设为招婿支' : '设为外嫁支'} · ${entryPerson.name}`
      break
    }

    case 'swap-partners': {
      const familyId = findAdultFamilyIdForPerson(nextPublication, action.personId)
      if (!familyId) {
        return fail('personId', `${primaryPerson.name} 暂无可切换的配偶关系。`)
      }

      const family = nextPublication.families[familyId]
      if (family.adults.filter(isPersonId).length < 2) {
        return fail('personId', `${primaryPerson.name} 暂无可切换的配偶关系。`)
      }

      family.adults = [...family.adults].reverse()
      selectionCandidates = [action.personId]
      focusCandidates = [family.id]
      historyLabel = '切换夫妻位置'
      break
    }

    case 'move-child': {
      const familyId = findAdultFamilyIdForPerson(nextPublication, action.parentPersonId)
      if (!familyId) {
        return fail('parentPersonId', `${primaryPerson.name} 暂无子女排序可调整。`)
      }

      const family = nextPublication.families[familyId]
      const currentIndex = family.children.indexOf(action.childId)
      const nextIndex = currentIndex + action.direction
      if (currentIndex < 0 || nextIndex < 0 || nextIndex >= family.children.length) {
        return fail('childId', '子女顺序调整目标无效。')
      }

      const nextChildren = [...family.children]
      ;[nextChildren[currentIndex], nextChildren[nextIndex]] = [nextChildren[nextIndex], nextChildren[currentIndex]]
      family.children = nextChildren
      selectionCandidates = [action.parentPersonId]
      focusCandidates = [family.id]
      historyLabel = `调整子女顺序 · ${getPersonName(nextPublication, action.childId)}`
      break
    }

    case 'set-child-relation': {
      const familyId = findAdultFamilyIdForPerson(nextPublication, action.parentPersonId)
      if (!familyId) {
        return fail('parentPersonId', `${primaryPerson.name} 暂无家庭关系。`)
      }
      const family = nextPublication.families[familyId]
      if (!family.children.includes(action.childId)) {
        return fail('childId', '该人物不是当前家庭的子女。')
      }
      const nextRelations = { ...(family.childRelations ?? {}) }
      if (action.relationType === 'biological') {
        delete nextRelations[action.childId]
      } else {
        nextRelations[action.childId] = action.relationType
      }
      family.childRelations = Object.keys(nextRelations).length > 0 ? nextRelations : undefined
      selectionCandidates = [action.parentPersonId]
      focusCandidates = [family.id]
      historyLabel = `标记子女关系 · ${getPersonName(nextPublication, action.childId)}`
      break
    }

    case 'link-adoptive-child': {
      const child = nextPublication.people[action.childId]
      if (!child) {
        return fail('childId', '目标人物不存在。')
      }
      if (action.childId === action.parentPersonId) {
        return fail('childId', '不能将自己关联为子女。')
      }
      const family = ensureAdultFamily(nextPublication, action.parentPersonId)
      if (family.adults.includes(action.childId) || family.children.includes(action.childId)) {
        return fail('childId', `${child.name} 已在当前家庭中。`)
      }
      family.children = [...family.children, action.childId]
      family.childRelations = {
        ...(family.childRelations ?? {}),
        [action.childId]: action.relationType,
      }
      selectionCandidates = [action.parentPersonId]
      focusCandidates = [family.id]
      historyLabel = `关联嗣/养子女 · ${child.name}`
      break
    }

    case 'set-primary-parent-family': {
      const family = nextPublication.families[action.familyId]
      if (!family?.children.includes(action.personId)) {
        return fail('familyId', '指定的主父母家庭无效。')
      }
      primaryPerson.primaryParentFamilyId = action.familyId
      selectionCandidates = [action.personId]
      focusCandidates = [action.familyId]
      historyLabel = `设置主父母家庭 · ${primaryPerson.name}`
      break
    }

    case 'remove-spouse': {
      const familyId = findAdultFamilyIdForPerson(nextPublication, action.personId)
      if (!familyId) {
        return fail('personId', `${primaryPerson.name} 当前没有配偶关系。`)
      }

      const family = nextPublication.families[familyId]
      const spouseId = family.adults.find(adultId => adultId !== action.personId)
      if (!spouseId) {
        return fail('personId', `${primaryPerson.name} 当前没有配偶关系。`)
      }

      family.adults = family.adults.filter(adultId => adultId !== spouseId)
      ensureVisibleFamilyForPerson(nextPublication, spouseId)
      pruneFamilies(nextPublication)
      focusCandidates = [nextPublication.focusFamilyId, family.id]
      selectionCandidates = [action.personId, spouseId]
      historyLabel = `解除配偶关系 · ${primaryPerson.name}`
      break
    }

    case 'remove-parents': {
      const familyId = findParentFamilyIdForPerson(nextPublication, action.personId)
      if (!familyId) {
        return fail('personId', `${primaryPerson.name} 当前没有父母关系。`)
      }

      const family = nextPublication.families[familyId]
      family.children = family.children.filter(childId => childId !== action.personId)
      const ownFamilyId = ensureVisibleFamilyForPerson(nextPublication, action.personId)
      pruneFamilies(nextPublication)
      focusCandidates = [ownFamilyId, nextPublication.focusFamilyId, family.id]
      selectionCandidates = [action.personId]
      historyLabel = `解除父母关系 · ${primaryPerson.name}`
      break
    }

    case 'delete-person': {
      const spouseIds = resolveSpouses(nextPublication, action.personId).map(spouse => spouse.id)
      const childIds = resolveChildren(nextPublication, action.personId).map(child => child.id)
      const parentIds = resolveParents(nextPublication, action.personId).map(parent => parent.id)
      const adultFamilyId = findAdultFamilyIdForPerson(nextPublication, action.personId)
      const parentFamilyId = findParentFamilyIdForPerson(nextPublication, action.personId)

      Object.values(nextPublication.families).forEach(family => {
        family.adults = family.adults.filter(adultId => adultId !== action.personId)
        family.children = family.children.filter(childId => childId !== action.personId)
      })
      delete nextPublication.people[action.personId]

      pruneFamilies(nextPublication)

      const childBranchFamilyIds = childIds.map(childId => findAdultFamilyIdForPerson(nextPublication, childId))
      focusCandidates = [nextPublication.focusFamilyId, adultFamilyId, ...childBranchFamilyIds, parentFamilyId]
      selectionCandidates = [...spouseIds, ...childIds, ...parentIds]
      historyLabel = `删除人物 · ${primaryPerson.name}`
      break
    }

    default:
      return fail('type', '未知编辑操作。')
  }

  const nextSelection = syncSelectionAndFocus(nextPublication, {
    focusCandidates,
    selectionCandidates,
  })

  const issues = validateOperationResult(nextPublication)
  if (issues.length > 0) {
    return {
      ok: false,
      issues,
    }
  }

  return succeed({
    publication: nextPublication,
    selectedPersonId: nextSelection.selectedPersonId,
    focusFamilyId: nextSelection.focusFamilyId,
    historyLabel,
  })
}
