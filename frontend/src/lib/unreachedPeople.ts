import type { FamilyUnit, PublicationData } from '../types/family'

export interface UnreachedPeopleResult {
  unreachedPersonIds: string[]
  disconnectedRootFamilyIds: string[]
  isolatedPersonIds: string[]
}

export function findUnreachedPeople(data: PublicationData): UnreachedPeopleResult {
  const families = Object.values(data.families)
  const adultFamilies = new Map<string, FamilyUnit[]>()
  const parentFamilies = new Map<string, FamilyUnit[]>()
  const memberIds = new Set<string>()

  for (const family of families) {
    for (const adultId of family.adults) {
      if (!data.people[adultId]) continue
      memberIds.add(adultId)
      const list = adultFamilies.get(adultId) ?? []
      list.push(family)
      adultFamilies.set(adultId, list)
    }
    for (const childId of family.children) {
      if (!data.people[childId]) continue
      memberIds.add(childId)
      const list = parentFamilies.get(childId) ?? []
      list.push(family)
      parentFamilies.set(childId, list)
    }
  }

  for (const [adultId, list] of adultFamilies) {
    list.sort((first, second) => {
      const remarried = (family: FamilyUnit) =>
        family.adults.some(id => id !== adultId && family.adultRelations?.[id] === 'remarried') ? 1 : 0
      return remarried(first) - remarried(second)
    })
  }

  function primaryParentFamilyId(personId: string): string | undefined {
    const explicit = data.people[personId]?.primaryParentFamilyId
    if (explicit && data.families[explicit]?.children.includes(personId)) return explicit
    const parents = parentFamilies.get(personId) ?? []
    return (
      parents.find(family => !family.childRelations?.[personId] || family.childRelations[personId] === 'biological')
        ?.id ?? parents[0]?.id
    )
  }

  type Visit =
    | { kind: 'family'; familyId: string; entryPersonId?: string }
    | { kind: 'child'; childId: string; parentFamilyId: string }

  function visitFamilies(rootId: string | undefined, visitedFamilies: Set<string>, reachedPeople?: Set<string>) {
    const stack: Visit[] = rootId ? [{ kind: 'family', familyId: rootId }] : []
    while (stack.length > 0) {
      const next = stack.pop()
      if (!next) break
      if (next.kind === 'child') {
        if (primaryParentFamilyId(next.childId) !== next.parentFamilyId) continue
        // Match layout.ts: select an unvisited marriage when visiting the child,
        // after earlier siblings have had a chance to visit shared families.
        const family = adultFamilies.get(next.childId)?.find(candidate => !visitedFamilies.has(candidate.id))
        if (family) stack.push({ kind: 'family', familyId: family.id, entryPersonId: next.childId })
        continue
      }
      const { familyId, entryPersonId } = next
      const family = data.families[familyId]
      if (!family || visitedFamilies.has(familyId)) continue

      const focalAdult = entryPersonId ?? family.adults.find(id => Boolean(data.people[id]))
      const attached = [family]
      visitedFamilies.add(familyId)
      for (const extra of adultFamilies.get(focalAdult ?? '') ?? []) {
        if (visitedFamilies.has(extra.id)) continue
        visitedFamilies.add(extra.id)
        attached.push(extra)
      }

      const children: Visit[] = []
      for (const attachedFamily of attached) {
        for (const adultId of attachedFamily.adults) {
          if (data.people[adultId]) reachedPeople?.add(adultId)
        }
        for (const childId of attachedFamily.children) {
          if (!data.people[childId]) continue
          reachedPeople?.add(childId)
          children.push({ kind: 'child', childId, parentFamilyId: attachedFamily.id })
        }
      }
      for (let index = children.length - 1; index >= 0; index -= 1) stack.push(children[index])
    }
  }

  const visitedFamilies = new Set<string>()
  const reachedPeople = new Set<string>()
  const rootId = data.families[data.focusFamilyId] ? data.focusFamilyId : families[0]?.id
  visitFamilies(rootId, visitedFamilies, reachedPeople)

  const unreachedPersonIds = Object.keys(data.people).filter(id => !reachedPeople.has(id))
  const rootCandidates = families
    .filter(family => !visitedFamilies.has(family.id))
    .filter(family =>
      family.adults.some(
        adultId => !(parentFamilies.get(adultId) ?? []).some(parent => !visitedFamilies.has(parent.id)),
      ),
    )
  const coveredFamilies = new Set(visitedFamilies)
  const disconnectedRootFamilyIds: string[] = []
  for (const family of [...rootCandidates, ...families]) {
    if (coveredFamilies.has(family.id)) continue
    disconnectedRootFamilyIds.push(family.id)
    visitFamilies(family.id, coveredFamilies)
  }

  return {
    unreachedPersonIds,
    disconnectedRootFamilyIds,
    isolatedPersonIds: unreachedPersonIds.filter(id => !memberIds.has(id)),
  }
}
