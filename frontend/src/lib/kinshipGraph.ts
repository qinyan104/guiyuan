import { resolvePersonYear } from './dateUtils'
import type { PublicationData, Person, Gender, FamilyUnit } from '../types/family'

export interface KinshipPath {
  path: string[]
  commonAncestorId: string
  upSteps: number
  downSteps: number
  generationGap: number
  isPatrilineal: boolean
  isEgoLinePatrilineal: boolean
  egoConnectorId: string | null
  alterConnectorId: string | null
  egoConnectorGender: Gender
  alterConnectorGender: Gender
}

export interface AncestorEntry {
  personId: string
  depth: number
  path: { personId: string; gender: Gender }[]
}

export interface ConnectorInfo {
  childId: string
  gender: Gender
}

export interface KinshipGraph {
  parents: Map<string, string[]>
  children: Map<string, string[]>
  spouses: Map<string, string[]>
  siblings: Map<string, { siblingId: string; gender: Gender }[]>
  personFamilies: Map<string, string[]>
  families: Map<string, FamilyUnit>
  people: Map<string, Person>
}

export function buildGraph(publication: PublicationData): KinshipGraph {
  const graph: KinshipGraph = {
    parents: new Map(),
    children: new Map(),
    spouses: new Map(),
    siblings: new Map(),
    personFamilies: new Map(),
    families: new Map(),
    people: new Map(),
  }
  for (const [id, person] of Object.entries(publication.people)) {
    graph.people.set(id, person)
  }
  for (const [id, family] of Object.entries(publication.families)) {
    graph.families.set(id, family)
  }
  for (const family of Object.values(publication.families)) {
    const adults = family.adults.filter(id => graph.people.has(id))
    const children = family.children.filter(id => graph.people.has(id))
    for (const pid of [...adults, ...children]) {
      const existing = graph.personFamilies.get(pid) ?? []
      existing.push(family.id)
      graph.personFamilies.set(pid, existing)
    }
    for (const childId of children) {
      const existingParents = graph.parents.get(childId) ?? []
      graph.parents.set(childId, [...existingParents, ...adults.filter(a => !existingParents.includes(a))])
    }
    for (const adultId of adults) {
      const existingChildren = graph.children.get(adultId) ?? []
      graph.children.set(adultId, [...existingChildren, ...children.filter(c => !existingChildren.includes(c))])
    }
    for (let i = 0; i < adults.length; i++) {
      for (let j = i + 1; j < adults.length; j++) {
        const s1 = graph.spouses.get(adults[i]) ?? []
        s1.push(adults[j])
        graph.spouses.set(adults[i], s1)
        const s2 = graph.spouses.get(adults[j]) ?? []
        s2.push(adults[i])
        graph.spouses.set(adults[j], s2)
      }
    }
    for (let i = 0; i < children.length; i++) {
      for (let j = i + 1; j < children.length; j++) {
        const ci = children[i]
        const cj = children[j]
        const pi = graph.people.get(ci)
        const pj = graph.people.get(cj)
        const sib1 = graph.siblings.get(ci) ?? []
        sib1.push({ siblingId: cj, gender: pj?.gender ?? 'unknown' })
        graph.siblings.set(ci, sib1)
        const sib2 = graph.siblings.get(cj) ?? []
        sib2.push({ siblingId: ci, gender: pi?.gender ?? 'unknown' })
        graph.siblings.set(cj, sib2)
      }
    }
  }
  return graph
}

// Module-level cache: avoids rebuilding the graph on every kinship call.
// Invalidates when the people/families structure changes.
let _cachedGraph: KinshipGraph | null = null
let _cachedFingerprint = ''

export function getDataFingerprint(pub: PublicationData): string {
  const people = Object.entries(pub.people)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, person]) => [id, person.gender ?? '', person.birth ?? ''].join(':'))
    .join(',')
  const families = Object.entries(pub.families)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, family]) => [id, family.adults.join('+'), family.children.join('+')].join(':'))
    .join(',')
  return `${people}|${families}`
}

export function getCachedGraph(publication: PublicationData): KinshipGraph {
  const fp = getDataFingerprint(publication)
  if (_cachedGraph && _cachedFingerprint === fp) return _cachedGraph
  _cachedGraph = buildGraph(publication)
  _cachedFingerprint = fp
  return _cachedGraph
}

export function findAncestors(graph: KinshipGraph, personId: string, maxDepth: number = 50): AncestorEntry[] {
  const result: AncestorEntry[] = []
  const visited = new Set<string>()
  function dfs(currentId: string, depth: number, path: { personId: string; gender: Gender }[]) {
    if (depth > maxDepth || visited.has(currentId)) return
    visited.add(currentId)
    result.push({ personId: currentId, depth, path: [...path] })
    const parents = graph.parents.get(currentId)
    if (parents) {
      for (const parentId of parents) {
        const parent = graph.people.get(parentId)
        dfs(parentId, depth + 1, [...path, { personId: parentId, gender: parent?.gender ?? 'unknown' }])
      }
    }
  }
  const person = graph.people.get(personId)
  dfs(personId, 0, person ? [{ personId, gender: person.gender ?? 'unknown' }] : [])
  return result
}

export function findLowestCommonAncestor(
  ancestorsA: AncestorEntry[],
  ancestorsB: AncestorEntry[],
): {
  ancestor: string
  depthA: number
  depthB: number
  pathA: { personId: string; gender: Gender }[]
  pathB: { personId: string; gender: Gender }[]
} | null {
  const ancestorMapA = new Map<string, AncestorEntry>()
  for (const entry of ancestorsA) {
    const existing = ancestorMapA.get(entry.personId)
    if (!existing || entry.depth < existing.depth) {
      ancestorMapA.set(entry.personId, entry)
    }
  }
  let best: {
    ancestor: string
    depthA: number
    depthB: number
    pathA: { personId: string; gender: Gender }[]
    pathB: { personId: string; gender: Gender }[]
    totalDepth: number
  } | null = null
  for (const entryB of ancestorsB) {
    const entryA = ancestorMapA.get(entryB.personId)
    if (!entryA) continue
    const totalDepth = entryA.depth + entryB.depth
    if (!best || totalDepth < best.totalDepth) {
      best = {
        ancestor: entryB.personId,
        depthA: entryA.depth,
        depthB: entryB.depth,
        pathA: entryA.path,
        pathB: entryB.path,
        totalDepth,
      }
    }
  }
  if (!best) return null
  return { ancestor: best.ancestor, depthA: best.depthA, depthB: best.depthB, pathA: best.pathA, pathB: best.pathB }
}

export function isAllMaleOnPath(path: { personId: string; gender: Gender }[]): boolean {
  return path.every(entry => entry.gender === 'male')
}

export function getConnectorInfo(
  path: { personId: string; gender: Gender }[],
  ancestorId: string,
): ConnectorInfo | null {
  const ancestorIdx = path.findIndex(p => p.personId === ancestorId)
  if (ancestorIdx < 0 || path.length < 2) return null
  const connectorIdx = Math.max(0, ancestorIdx - 1)
  if (connectorIdx >= path.length) return null
  const connector = path[connectorIdx]
  return { childId: connector.personId, gender: connector.gender }
}

export function buildRelationshipPath(
  personAId: string,
  personBId: string,
  lca: {
    ancestor: string
    depthA: number
    depthB: number
    pathA: { personId: string; gender: Gender }[]
    pathB: { personId: string; gender: Gender }[]
  },
): KinshipPath {
  const pathAReverse = lca.pathA
    .filter(p => p.personId !== personAId && p.personId !== lca.ancestor)
    .map(p => p.personId)
    .reverse()
  const pathB = lca.pathB.filter(p => p.personId !== personBId && p.personId !== lca.ancestor).map(p => p.personId)
  const fullPath = [personAId, ...pathAReverse, lca.ancestor, ...pathB, personBId]
  const egoSidePath = lca.pathA.filter(p => p.personId !== lca.ancestor && p.personId !== personAId)
  const alterSidePath = lca.pathB.filter(p => p.personId !== lca.ancestor && p.personId !== personBId)
  const isFullPatrilineal = isAllMaleOnPath(egoSidePath) && isAllMaleOnPath(alterSidePath)
  const isEgoLinePatrilineal = isAllMaleOnPath(egoSidePath)
  const egoConnector = getConnectorInfo(lca.pathA, lca.ancestor)
  const alterConnector = getConnectorInfo(lca.pathB, lca.ancestor)
  const generationGap = lca.depthB - lca.depthA
  return {
    path: fullPath,
    commonAncestorId: lca.ancestor,
    upSteps: lca.depthA,
    downSteps: lca.depthB,
    generationGap,
    isPatrilineal: isFullPatrilineal,
    isEgoLinePatrilineal,
    egoConnectorId: egoConnector?.childId ?? null,
    alterConnectorId: alterConnector?.childId ?? null,
    egoConnectorGender: egoConnector?.gender ?? 'unknown',
    alterConnectorGender: alterConnector?.gender ?? 'unknown',
  }
}

export function extractYear(birthStr?: string): number | null {
  if (!birthStr) return null
  const match = birthStr.match(/(\d{4})/)
  return match ? parseInt(match[1], 10) : null
}

export function isOlderSibling(graph: KinshipGraph, personAId: string, personBId: string): boolean | null {
  for (const family of graph.families.values()) {
    const indexA = family.children.indexOf(personAId)
    const indexB = family.children.indexOf(personBId)
    if (indexA >= 0 && indexB >= 0 && indexA !== indexB) {
      return indexA < indexB
    }
  }

  const personA = graph.people.get(personAId)
  const personB = graph.people.get(personBId)
  if (!personA || !personB) return null
  const yearA = resolvePersonYear(personA.birthYear, personA.birth) ?? extractYear(personA.birth)
  const yearB = resolvePersonYear(personB.birthYear, personB.birth) ?? extractYear(personB.birth)
  if (yearA !== null && yearB !== null) return yearA < yearB
  return null
}

export function isOlderSiblingInFamily(graph: KinshipGraph, personAId: string, personBId: string): boolean | null {
  const siblings = graph.siblings.get(personAId)
  if (!siblings) return null
  const isSibling = siblings.some(s => s.siblingId === personBId)
  if (!isSibling) return null
  return isOlderSibling(graph, personAId, personBId)
}

export function areSiblings(graph: KinshipGraph, personAId: string, personBId: string): boolean {
  if (personAId === personBId) return false
  if (graph.siblings.get(personAId)?.some(sibling => sibling.siblingId === personBId)) return true
  const parentsA = graph.parents.get(personAId) ?? []
  const parentsB = graph.parents.get(personBId) ?? []
  return parentsA.some(parentId => parentsB.includes(parentId))
}

export function findParentFamily(
  graph: KinshipGraph,
  publication: PublicationData,
  personId: string,
): FamilyUnit | null {
  const parents = graph.parents.get(personId)
  if (!parents || parents.length === 0) return null
  // Find the family where these parents are adults
  for (const family of Object.values(publication.families)) {
    if (parents.some(pid => family.adults.includes(pid))) return family
  }
  return null
}
