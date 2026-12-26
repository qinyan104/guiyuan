/**
 * 亲戚称谓推算器 (Chinese Kinship Term Calculator)
 */

import type { PublicationData, Gender } from '../types/family'

export interface KinshipTerm {
  term: string
  description: string
  generationGap: number
  isElder: boolean
}

export interface KinshipTermGroup {
  label: string
  terms: string[]
}

import {
  areSiblings,
  buildRelationshipPath,
  findAncestors,
  findLowestCommonAncestor,
  findParentFamily,
  getCachedGraph,
  isOlderSibling,
  isOlderSiblingInFamily,
  type KinshipGraph,
  type KinshipPath,
} from './kinshipGraph'
export type { KinshipPath } from './kinshipGraph'
import {
  BIAO_COUSIN,
  DIRECT_ELDER_MATRI,
  DIRECT_ELDER_PATRI,
  DIRECT_YOUNGER_MATRI,
  DIRECT_YOUNGER_PATRI,
  ELDER_1_BIAO,
  ELDER_1_TANG,
  ELDER_2,
  MATERNAL_ELDER_1,
  PATERNAL_ELDER_1,
  SIBLING,
  TANG_COUSIN,
  type TermEntry,
  YOUNGER_1,
  YOUNGER_1_BIAO,
  YOUNGER_1_TANG,
} from './kinshipTerms'

function resolveDirectLine(generationGap: number, alterGender: Gender, isMatrilineal: boolean): KinshipTerm | null {
  if (generationGap < 0) {
    const gap = Math.abs(generationGap)
    if (gap > 9)
      return {
        term: isMatrilineal ? '外远祖' : '远祖',
        description: isMatrilineal ? '外远祖' : '远祖',
        generationGap,
        isElder: true,
      }
    const key = `${alterGender}_${gap}`
    const table = isMatrilineal ? DIRECT_ELDER_MATRI : DIRECT_ELDER_PATRI
    const entry = table[key]
    if (entry)
      return { term: entry.term, description: entry.description, generationGap: Math.abs(generationGap), isElder: true }
  } else if (generationGap > 0) {
    if (generationGap > 9)
      return {
        term: isMatrilineal ? '外远孙' : '远孙',
        description: isMatrilineal ? '外远孙' : '远孙',
        generationGap,
        isElder: false,
      }
    const key = `${alterGender}_${generationGap}`
    const table = isMatrilineal ? DIRECT_YOUNGER_MATRI : DIRECT_YOUNGER_PATRI
    const entry = table[key]
    if (entry)
      return {
        term: entry.term,
        description: entry.description,
        generationGap: -Math.abs(generationGap),
        isElder: false,
      }
  }
  return null
}

function resolveSpecialParentTerm(publication: PublicationData, childId: string, parentId: string): KinshipTerm | null {
  const gender = publication.people[parentId]?.gender
  if (gender !== 'male' && gender !== 'female') return null
  const family = Object.values(publication.families).find(
    candidate => candidate.children.includes(childId) && candidate.adults.includes(parentId),
  )
  if (!family) return null

  const relation = family.childRelations?.[childId] ?? 'biological'
  let prefix: string
  if (relation === 'adoptive') prefix = '嗣'
  else if (relation === 'co_heir') prefix = '兼祧'
  else if (relation === 'foster') prefix = '养'
  else {
    const primaryId = publication.people[childId]?.primaryParentFamilyId
    if (!primaryId || primaryId === family.id || !publication.families[primaryId]?.children.includes(childId))
      return null
    prefix = '本生'
  }

  const term = `${prefix}${gender === 'male' ? '父' : '母'}`
  return { term, description: term, generationGap: 1, isElder: true }
}

function resolveSameGeneration(
  graph: KinshipGraph,
  personAId: string,
  personBId: string,
  alterGender: Gender,
): KinshipTerm | null {
  if (areSiblings(graph, personAId, personBId)) {
    const older = isOlderSibling(graph, personAId, personBId)
    let ageKey: string
    if (older === true) ageKey = 'younger'
    else if (older === false) ageKey = 'older'
    else ageKey = 'unknown'
    const key = `${alterGender}_${ageKey}`
    const entry = SIBLING[key]
    if (entry) return { term: entry.term, description: entry.description, generationGap: 0, isElder: older === false }
  }
  return null
}

function resolveSameGenerationCollateral(
  graph: KinshipGraph,
  personAId: string,
  personBId: string,
  alterGender: Gender,
  isPatrilineal: boolean,
): KinshipTerm {
  const older = isOlderSibling(graph, personAId, personBId)
  let ageKey: string
  if (older === true) ageKey = 'younger'
  else if (older === false) ageKey = 'older'
  else ageKey = 'unknown'
  const table = isPatrilineal ? TANG_COUSIN : BIAO_COUSIN
  const lookupKey = `${alterGender}_${ageKey}`
  const entry = table[lookupKey]
  if (entry) {
    return { term: entry.term, description: entry.description, generationGap: 0, isElder: older === false }
  }
  const prefix = isPatrilineal ? '堂' : '表'
  const suffix = alterGender === 'male' ? '兄弟' : '姐妹'
  return { term: `${prefix}${suffix}`, description: `${prefix}${suffix}`, generationGap: 0, isElder: older === false }
}

function resolveElderOneGeneration(
  graph: KinshipGraph,
  publication: PublicationData,
  personAId: string,
  isPatrilineal: boolean,
  alterConnectorGender: Gender,
  alterConnectorId: string | null,
): KinshipTerm {
  // 堂亲长辈（爷爷兄弟的儿子/女儿）：堂伯/堂叔/堂姑
  if (isPatrilineal && alterConnectorGender === 'male') {
    // Check if it's a direct uncle (父亲的亲兄弟) or 堂伯/堂叔
    const egoParentFamily = findParentFamily(graph, publication, personAId)
    if (egoParentFamily && alterConnectorId && egoParentFamily.adults.length > 0) {
      // Check if alterConnector is a sibling of ego's parent
      for (const egoParentId of egoParentFamily.adults) {
        if (areSiblings(graph, egoParentId, alterConnectorId)) {
          // 亲兄弟 → 伯父/叔叔
          const older = isOlderSiblingInFamily(graph, egoParentId, alterConnectorId)
          if (older === true) return { term: '叔叔', description: '父亲的弟弟', generationGap: 1, isElder: true }
          if (older === false) return { term: '伯父', description: '父亲的哥哥', generationGap: 1, isElder: true }
          return { term: '伯叔', description: '父亲的兄弟', generationGap: 1, isElder: true }
        }
      }
      // Not a direct sibling → 堂伯/堂叔
      const older = isOlderSibling(graph, personAId, alterConnectorId ?? '')
      if (older === true) return { term: '堂叔', description: '父亲的堂弟', generationGap: 1, isElder: true }
      if (older === false) return { term: '堂伯', description: '父亲的堂兄', generationGap: 1, isElder: true }
      return { term: '堂伯叔', description: '父亲的堂兄弟', generationGap: 1, isElder: true }
    }
    // Fallback
    const older2 = isOlderSibling(graph, personAId, alterConnectorId ?? '')
    if (older2 === true) return { term: '叔叔', description: '父亲的弟弟', generationGap: 1, isElder: true }
    if (older2 === false) return { term: '伯父', description: '父亲的哥哥', generationGap: 1, isElder: true }
    return { term: '伯叔', description: '父亲的兄弟', generationGap: 1, isElder: true }
  }
  if (isPatrilineal && alterConnectorGender === 'female') {
    // Check if it's a direct aunt (父亲的亲姐妹) or 堂姑
    const egoParentFamily = findParentFamily(graph, publication, personAId)
    if (egoParentFamily && alterConnectorId && egoParentFamily.adults.length > 0) {
      for (const egoParentId of egoParentFamily.adults) {
        if (areSiblings(graph, egoParentId, alterConnectorId)) {
          return { term: '姑姑', description: '父亲的姐妹', generationGap: 1, isElder: true }
        }
      }
      // Not a direct sibling → 堂姑
      const entry = ELDER_1_TANG.female
      if (entry) return { term: entry.term, description: entry.description, generationGap: 1, isElder: true }
    }
    return { term: '姑姑', description: '父亲的姐妹', generationGap: 1, isElder: true }
  }
  if (!isPatrilineal && alterConnectorGender === 'male') {
    // 母系男性长辈：舅舅 or 表舅
    const egoParentFamily = findParentFamily(graph, publication, personAId)
    if (egoParentFamily && alterConnectorId && egoParentFamily.adults.length > 0) {
      // Check if alterConnector is a sibling of ego's parent
      for (const egoParentId of egoParentFamily.adults) {
        if (areSiblings(graph, egoParentId, alterConnectorId)) {
          return { term: '舅舅', description: '母亲的兄弟', generationGap: 1, isElder: true }
        }
      }
      // Not a direct sibling → 表舅
      const entry = ELDER_1_BIAO.male
      if (entry) return { term: entry.term, description: entry.description, generationGap: 1, isElder: true }
    }
    return { term: '舅舅', description: '母亲的兄弟', generationGap: 1, isElder: true }
  }
  if (!isPatrilineal && alterConnectorGender === 'female') {
    // 母系女性长辈：姨妈 or 表姨
    const egoParentFamily = findParentFamily(graph, publication, personAId)
    if (egoParentFamily && alterConnectorId && egoParentFamily.adults.length > 0) {
      for (const egoParentId of egoParentFamily.adults) {
        if (areSiblings(graph, egoParentId, alterConnectorId)) {
          return { term: '姨妈', description: '母亲的姐妹', generationGap: 1, isElder: true }
        }
      }
      // Not a direct sibling → 表姨
      const entry = ELDER_1_BIAO.female
      if (entry) return { term: entry.term, description: entry.description, generationGap: 1, isElder: true }
    }
    return { term: '姨妈', description: '母亲的姐妹', generationGap: 1, isElder: true }
  }
  const lineLabel = isPatrilineal ? '父系' : '母系'
  return { term: `${lineLabel}长辈`, description: `${lineLabel}长辈，长一辈`, generationGap: 1, isElder: true }
}

function resolveYoungerOneGeneration(
  graph: KinshipGraph,
  personAId: string,
  alterGender: Gender,
  isEgoLinePatrilineal: boolean,
  alterConnectorGender: Gender,
  alterConnectorId: string | null,
  isPatrilineal: boolean,
): KinshipTerm | null {
  // 亲兄弟姐妹的孩子：侄子/侄女/外甥/外甥女（优先级最高）
  if (alterConnectorId && areSiblings(graph, personAId, alterConnectorId)) {
    const line = alterConnectorGender === 'male' ? 'patrilineal' : 'matrilineal'
    const key = `${alterGender}_${line}`
    const entry = YOUNGER_1[key]
    if (entry) return { ...entry, generationGap: -1, isElder: false }
  }

  // 堂亲晚辈：ego 的堂兄弟的孩子 → 堂侄/堂侄女
  if (isPatrilineal) {
    const key = `${alterGender}`
    const entry = YOUNGER_1_TANG[key]
    if (entry) return { ...entry, generationGap: -1, isElder: false }
  }

  // 表亲晚辈：ego 的表兄弟的孩子 → 表侄/表侄女（非堂亲）
  if (!isPatrilineal && !isEgoLinePatrilineal) {
    const key = `${alterGender}`
    const entry = YOUNGER_1_BIAO[key]
    if (entry) return { ...entry, generationGap: -1, isElder: false }
  }

  return null
}

function resolveElderMultiGeneration(
  graph: KinshipGraph,
  path: KinshipPath,
  generationGap: number,
  alterGender: Gender,
  isMatrilineal: boolean,
): KinshipTerm {
  const gap = Math.abs(generationGap)
  if (gap >= 2) {
    if (gap === 2 && !isMatrilineal && alterGender === 'male' && path.egoConnectorId && path.alterConnectorId) {
      const older = isOlderSiblingInFamily(graph, path.egoConnectorId, path.alterConnectorId)
      if (older === true) return { term: '叔祖父', description: '祖父的弟弟', generationGap: gap, isElder: true }
      if (older === false) return { term: '伯祖父', description: '祖父的哥哥', generationGap: gap, isElder: true }
    }
    const line = isMatrilineal ? 'maternal' : 'paternal'
    const key = `${line}_${alterGender}`
    const entry = ELDER_2[key]
    if (entry) return { ...entry, generationGap: Math.abs(generationGap), isElder: true }
  }
  const lineLabel = isMatrilineal ? '外' : '堂'
  return { term: `${lineLabel}祖辈`, description: `${lineLabel}祖辈`, generationGap, isElder: true }
}

function resolveYoungerMultiGeneration(generationGap: number, isMatrilineal: boolean): KinshipTerm {
  const lineLabel = isMatrilineal ? '外' : ''
  return { term: `${lineLabel}远孙`, description: `${lineLabel}远孙`, generationGap, isElder: false }
}

export function findRelationshipPath(
  publication: PublicationData,
  personAId: string,
  personBId: string,
): KinshipPath | null {
  if (personAId === personBId) return null
  const graph = getCachedGraph(publication)
  if (!graph.people.has(personAId) || !graph.people.has(personBId)) return null
  const ancestorsA = findAncestors(graph, personAId)
  const ancestorsB = findAncestors(graph, personBId)
  const lca = findLowestCommonAncestor(ancestorsA, ancestorsB)
  if (!lca) return null
  return buildRelationshipPath(personAId, personBId, lca)
}

export function resolveKinshipTerm(
  publication: PublicationData,
  personAId: string,
  personBId: string,
): KinshipTerm | null {
  if (personAId === personBId) {
    return { term: '本人', description: '自己', generationGap: 0, isElder: false }
  }

  const graph = getCachedGraph(publication)
  const path = findRelationshipPath(publication, personAId, personBId)
  if (!path) return null

  const { generationGap, isPatrilineal, isEgoLinePatrilineal, alterConnectorGender, alterConnectorId } = path
  const personB = publication.people[personBId]
  const alterGender = personB?.gender ?? 'unknown'

  // Direct parent terms depend on the child's role in this particular family.
  if (path.upSteps === 1 && path.downSteps === 0) {
    const specialParent = resolveSpecialParentTerm(publication, personAId, personBId)
    if (specialParent) return specialParent
  }

  // Direct line: check if matrilineal (path goes through female connector)
  // For upward paths: egoConnector tells us ego's parent gender
  // For downward paths: alterConnector tells us the child's gender on the path
  const isDirectMatrilineal = path.egoConnectorGender === 'female' || path.alterConnectorGender === 'female'

  // Direct line (generationGap != 0, path length is direct)
  if (generationGap !== 0 && (path.upSteps === 0 || path.downSteps === 0)) {
    const direct = resolveDirectLine(generationGap, alterGender, isDirectMatrilineal)
    if (direct) return direct
  }

  // Same generation (generationGap == 0)
  if (generationGap === 0) {
    // Check if siblings first
    const sibling = resolveSameGeneration(graph, personAId, personBId, alterGender)
    if (sibling) return sibling

    // Cousins
    return resolveSameGenerationCollateral(graph, personAId, personBId, alterGender, isPatrilineal)
  }

  // One generation younger (nephew/niece)
  if (generationGap === 1) {
    const younger = resolveYoungerOneGeneration(
      graph,
      personAId,
      alterGender,
      isEgoLinePatrilineal,
      alterConnectorGender,
      alterConnectorId,
      isPatrilineal,
    )
    if (younger) return younger
  }

  // One generation elder (uncle/aunt)
  if (generationGap === -1) {
    return resolveElderOneGeneration(
      graph,
      publication,
      personAId,
      isPatrilineal,
      alterConnectorGender,
      alterConnectorId,
    )
  }

  // Multi-generational younger
  if (generationGap >= 2) {
    return resolveYoungerMultiGeneration(generationGap, isDirectMatrilineal)
  }

  // Multi-generational elder
  if (generationGap <= -2) {
    return resolveElderMultiGeneration(graph, path, generationGap, alterGender, isDirectMatrilineal)
  }

  return null
}

// ═══════════════════════════════════════════
// 姻亲关系推算 (In-Law Kinship)
// ═══════════════════════════════════════════

type EdgeType = 'parent' | 'child' | 'spouse'

interface BfsStep {
  personId: string
  edge: EdgeType
  path: { personId: string; edge: EdgeType }[]
}

/** BFS traversing parents + children + spouses to find any connection */
function findAnyConnection(
  publication: PublicationData,
  fromId: string,
  toId: string,
): { path: string[]; edges: EdgeType[]; spousesUsed: string[] } | null {
  if (fromId === toId) return { path: [fromId], edges: [], spousesUsed: [] }
  const graph = getCachedGraph(publication)
  const visited = new Set<string>()
  const queue: BfsStep[] = [{ personId: fromId, edge: 'parent', path: [] }]
  let head = 0

  while (queue.length > 0) {
    const cur = queue[head++]
    if (visited.has(cur.personId)) continue
    visited.add(cur.personId)
    const newPath = [...cur.path, { personId: cur.personId, edge: cur.edge }]

    if (cur.personId === toId && newPath.length > 1) {
      const edges = newPath.slice(1).map(s => s.edge)
      const spousesUsed = newPath.filter(s => s.edge === 'spouse').map(s => s.personId)
      return { path: newPath.map(s => s.personId), edges, spousesUsed }
    }

    for (const pid of graph.parents.get(cur.personId) ?? []) {
      if (!visited.has(pid)) queue.push({ personId: pid, edge: 'parent', path: newPath })
    }
    for (const cid of graph.children.get(cur.personId) ?? []) {
      if (!visited.has(cid)) queue.push({ personId: cid, edge: 'child', path: newPath })
    }
    for (const sid of graph.spouses.get(cur.personId) ?? []) {
      if (!visited.has(sid)) queue.push({ personId: sid, edge: 'spouse', path: newPath })
    }
  }
  return null
}

/** Female-relative husband term map */
const FEMALE_HUSBAND: Record<string, string> = {
  姐姐: '姐夫',
  妹妹: '妹夫',
  姑姑: '姑父',
  堂姑: '堂姑父',
  姨妈: '姨父',
  表姨: '表姨父',
  姨: '姨父',
  女儿: '女婿',
  堂姐: '堂姐夫',
  堂妹: '堂妹夫',
  表姐: '表姐夫',
  表妹: '表妹夫',
  侄女: '侄女婿',
  外甥女: '外甥女婿',
  堂侄女: '堂侄女婿',
  表侄女: '表侄女婿',
  孙女: '孙女婿',
  外孙女: '外孙女婿',
  曾孙女: '曾孙女婿',
  外曾孙女: '外曾孙女婿',
  玄孙女: '玄孙女婿',
  外玄孙女: '外玄孙女婿',
  来孙女: '来孙女婿',
  外来孙女: '外来孙女婿',
  晜孙女: '晜孙女婿',
  外晜孙女: '外晜孙女婿',
  仍孙女: '仍孙女婿',
  外仍孙女: '外仍孙女婿',
  云孙女: '云孙女婿',
  外云孙女: '外云孙女婿',
  耳孙女: '耳孙女婿',
  外耳孙女: '外耳孙女婿',
  姑奶奶: '姑爷爷',
  姨奶奶: '姨爷爷',
}

/** Male-relative wife term map */
const MALE_WIFE: Record<string, string> = {
  哥哥: '嫂子',
  弟弟: '弟媳',
  叔叔: '婶婶',
  舅舅: '舅妈',
  表舅: '表舅妈',
  儿子: '儿媳',
  侄子: '侄媳',
  外甥: '外甥媳',
  孙子: '孙媳',
  外孙: '外孙媳',
  曾孙: '曾孙媳',
  外曾孙: '外曾孙媳',
  玄孙: '玄孙媳',
  外玄孙: '外玄孙媳',
  来孙: '来孙媳',
  外来孙: '外来孙媳',
  晜孙: '晜孙媳',
  外晜孙: '外晜孙媳',
  仍孙: '仍孙媳',
  外仍孙: '外仍孙媳',
  云孙: '云孙媳',
  外云孙: '外云孙媳',
  耳孙: '耳孙媳',
  外耳孙: '外耳孙媳',
  伯父: '伯母',
  伯: '伯母',
  堂伯叔: '堂伯母',
  堂伯: '堂伯母',
  堂叔: '堂婶',
  堂哥: '堂嫂',
  堂弟: '堂弟媳',
  表哥: '表嫂',
  表弟: '表弟媳',
  堂侄: '堂侄媳',
  表侄: '表侄媳',
  伯祖父: '伯祖母',
  叔祖父: '叔祖母',
  舅公: '舅婆',
}

/** Classify in-law relationship */
function classifyInLaw(
  publication: PublicationData,
  personAId: string,
  personBId: string,
  graph: KinshipGraph,
): KinshipTerm | null {
  const personA = publication.people[personAId]
  const personB = publication.people[personBId]
  const bGender = personB?.gender ?? 'unknown'

  // Direct spouse?
  if (graph.spouses.get(personAId)?.includes(personBId)) {
    if (bGender === 'male') return { term: '丈夫', description: '配偶', generationGap: 0, isElder: false }
    if (bGender === 'female') return { term: '妻子', description: '配偶', generationGap: 0, isElder: false }
    return { term: '配偶', description: '配偶', generationGap: 0, isElder: false }
  }

  // Case 1: B is the spouse of A blood relative
  for (const spouseId of graph.spouses.get(personBId) ?? []) {
    const bloodTerm = resolveKinshipTerm(publication, personAId, spouseId)
    if (!bloodTerm) continue
    const spouse = publication.people[spouseId]
    if (spouse?.gender === 'female') {
      const m = FEMALE_HUSBAND[bloodTerm.term]
      return {
        term: m ?? `${bloodTerm.term}夫`,
        description: `${bloodTerm.term}的丈夫`,
        generationGap: bloodTerm.generationGap,
        isElder: bloodTerm.isElder,
      }
    }
    if (spouse?.gender === 'male') {
      const remarriedSpouse =
        bGender === 'female' &&
        (bloodTerm.term === '爸爸' || bloodTerm.term === '本生父') &&
        Object.values(publication.families).some(
          family => family.adults.includes(spouseId) && family.adultRelations?.[personBId] === 'remarried',
        )
      if (remarriedSpouse) {
        return { term: '继母', description: '父亲的继室', generationGap: 1, isElder: true }
      }
      const m = MALE_WIFE[bloodTerm.term]
      return {
        term: m ?? `${bloodTerm.term}妻`,
        description: `${bloodTerm.term}的妻子`,
        generationGap: bloodTerm.generationGap,
        isElder: bloodTerm.isElder,
      }
    }
  }

  // Case 2: B is a blood relative of A spouse
  for (const spouseId of graph.spouses.get(personAId) ?? []) {
    const relTerm = resolveKinshipTerm(publication, spouseId, personBId)
    if (!relTerm) continue
    const egoGender = personA?.gender ?? 'unknown'
    const isWoman = egoGender === 'female'

    if (relTerm.term === '爸爸' || relTerm.term === '父亲')
      return {
        term: isWoman ? '公公' : '岳父',
        description: `${isWoman ? '丈夫' : '妻子'}的父亲`,
        generationGap: 1,
        isElder: true,
      }
    if (relTerm.term === '妈妈' || relTerm.term === '母亲')
      return {
        term: isWoman ? '婆婆' : '岳母',
        description: `${isWoman ? '丈夫' : '妻子'}的母亲`,
        generationGap: 1,
        isElder: true,
      }

    // Sibling-in-law
    const SIB_MAP: Record<string, { f: string; m: string }> = {
      哥哥: { f: '大伯', m: '大舅子' },
      弟弟: { f: '小叔', m: '小舅子' },
      姐姐: { f: '大姑子', m: '大姨子' },
      妹妹: { f: '小姑子', m: '小姨子' },
    }
    const sb = SIB_MAP[relTerm.term]
    if (sb)
      return {
        term: isWoman ? sb.f : sb.m,
        description: relTerm.description,
        generationGap: 0,
        isElder: relTerm.isElder,
      }

    // Generic
    return {
      term: relTerm.term,
      description: `${isWoman ? '夫家' : '妻家'}的${relTerm.term}`,
      generationGap: relTerm.generationGap,
      isElder: relTerm.isElder,
    }
  }

  // Case 3: 连襟 (wife's sister's husband) / 妯娌 (brother's wife each other)
  // A and B are both spouses of siblings
  for (const aSpouseId of graph.spouses.get(personAId) ?? []) {
    for (const bSpouseId of graph.spouses.get(personBId) ?? []) {
      if (areSiblings(graph, aSpouseId, bSpouseId)) {
        const egoGender = personA?.gender ?? 'unknown'
        const alterGender = personB?.gender ?? 'unknown'
        if (egoGender === 'male' && alterGender === 'male') {
          return { term: '连襟', description: '妻子的姐妹的丈夫', generationGap: 0, isElder: false }
        }
        if (egoGender === 'female' && alterGender === 'female') {
          return { term: '妯娌', description: '丈夫的兄弟的妻子', generationGap: 0, isElder: false }
        }
      }
    }
  }

  // Case 4: 亲家 (children's spouse's parents)
  for (const aChildId of graph.children.get(personAId) ?? []) {
    for (const bChildId of graph.children.get(personBId) ?? []) {
      if (graph.spouses.get(aChildId)?.includes(bChildId) || graph.spouses.get(bChildId)?.includes(aChildId)) {
        const egoGender = personA?.gender ?? 'unknown'
        const alterGender = personB?.gender ?? 'unknown'
        if (egoGender === 'male' && alterGender === 'male')
          return { term: '亲家公', description: '子女配偶的父亲', generationGap: 0, isElder: false }
        if (egoGender === 'female' && alterGender === 'female')
          return { term: '亲家母', description: '子女配偶的母亲', generationGap: 0, isElder: false }
        return { term: '亲家', description: '子女配偶的家长', generationGap: 0, isElder: false }
      }
    }
  }

  const connection = findAnyConnection(publication, personAId, personBId)
  if (connection?.spousesUsed.length) {
    return { term: '姻亲', description: '姻亲关系', generationGap: 0, isElder: false }
  }
  return null
}

/** Extended relationship resolver: blood first, then in-law */
export function resolveKinshipTermExtended(
  publication: PublicationData,
  personAId: string,
  personBId: string,
): KinshipTerm | null {
  if (personAId === personBId) return { term: '本人', description: '自己', generationGap: 0, isElder: false }
  const blood = resolveKinshipTerm(publication, personAId, personBId)
  if (blood) return blood
  const graph = getCachedGraph(publication)
  return classifyInLaw(publication, personAId, personBId, graph)
}

/** Extended path finder */
export function findRelationshipPathExtended(
  publication: PublicationData,
  personAId: string,
  personBId: string,
): { isInLaw: boolean; bloodPath?: KinshipPath; inLawPath?: { path: string[]; spousesUsed: string[] } } | null {
  if (personAId === personBId) return null
  const bp = findRelationshipPath(publication, personAId, personBId)
  if (bp) return { isInLaw: false, bloodPath: bp }
  const conn = findAnyConnection(publication, personAId, personBId)
  if (conn && conn.spousesUsed.length > 0)
    return { isInLaw: true, inLawPath: { path: conn.path, spousesUsed: conn.spousesUsed } }
  return null
}

function uniqueTerms(terms: string[]): string[] {
  return Array.from(new Set(terms.filter(Boolean)))
}

function tableTerms(table: Record<string, TermEntry>): string[] {
  return Object.values(table).map(entry => entry.term)
}

function termGroup(label: string, terms: string[]): KinshipTermGroup {
  return { label, terms: uniqueTerms(terms) }
}

export function getSupportedKinshipTermGroups(): KinshipTermGroup[] {
  return [
    termGroup('直系长辈', [
      ...tableTerms(DIRECT_ELDER_PATRI),
      ...tableTerms(DIRECT_ELDER_MATRI),
      '远祖',
      '外远祖',
      '嗣父',
      '嗣母',
      '本生父',
      '本生母',
      '兼祧父',
      '兼祧母',
      '养父',
      '养母',
    ]),
    termGroup('直系晚辈', [...tableTerms(DIRECT_YOUNGER_PATRI), ...tableTerms(DIRECT_YOUNGER_MATRI), '远孙', '外远孙']),
    termGroup('旁系长辈', [
      ...tableTerms(PATERNAL_ELDER_1),
      ...tableTerms(MATERNAL_ELDER_1),
      ...tableTerms(ELDER_2),
      ...tableTerms(ELDER_1_TANG),
      ...tableTerms(ELDER_1_BIAO),
      '伯父',
      '叔叔',
      '叔祖父',
      '堂伯',
      '堂叔',
      '堂伯叔',
      '父系长辈',
      '母系长辈',
      '堂祖辈',
      '外祖辈',
    ]),
    termGroup('旁系同辈', [...tableTerms(SIBLING), ...tableTerms(TANG_COUSIN), ...tableTerms(BIAO_COUSIN)]),
    termGroup('旁系晚辈', [...tableTerms(YOUNGER_1), ...tableTerms(YOUNGER_1_TANG), ...tableTerms(YOUNGER_1_BIAO)]),
    termGroup('姻亲称谓', [
      ...Object.values(FEMALE_HUSBAND),
      ...Object.values(MALE_WIFE),
      '丈夫',
      '妻子',
      '配偶',
      '公公',
      '婆婆',
      '岳父',
      '岳母',
      '大伯',
      '小叔',
      '大姑子',
      '小姑子',
      '大舅子',
      '小舅子',
      '大姨子',
      '小姨子',
      '连襟',
      '妯娌',
      '亲家公',
      '亲家母',
      '亲家',
      '姻亲',
      '继母',
    ]),
    termGroup('自身', ['本人']),
  ]
}

export function getSupportedKinshipTerms(): string[] {
  return uniqueTerms(getSupportedKinshipTermGroups().flatMap(group => group.terms))
}

export function getKinshipLabel(publication: PublicationData, personAId: string, personBId: string): string {
  const result = resolveKinshipTerm(publication, personAId, personBId)
  return result?.term ?? '未知关系'
}
export function getKinshipLabelExtended(publication: PublicationData, personAId: string, personBId: string): string {
  const result = resolveKinshipTermExtended(publication, personAId, personBId)
  return result?.term ?? '未知关系'
}
