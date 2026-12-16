import type { PublicationData } from '../types/family'

/**
 * Reorders only emperor entries in `people` while keeping every person id stable.
 *
 * Object key order is the publication's display/chronology order for rulers.
 * Built-in dynasty samples use it as the source of imperial succession so the
 * canvas can draw a continuous thread without persisting a second sequence field.
 */
export function reorderEmperorsByChronology(
  people: PublicationData['people'],
  orderedEmperorIds: string[],
): PublicationData['people'] {
  const emperorIds = Object.keys(people).filter(personId => people[personId]?.highlightRole === 'emperor')
  if (emperorIds.length < 2) return people

  const seen = new Set<string>()
  const sequence: string[] = []
  for (const personId of orderedEmperorIds) {
    if (!people[personId] || people[personId]?.highlightRole !== 'emperor' || seen.has(personId)) continue
    seen.add(personId)
    sequence.push(personId)
  }
  for (const personId of emperorIds) {
    if (seen.has(personId)) continue
    seen.add(personId)
    sequence.push(personId)
  }

  let sequenceIndex = 0
  const entries = Object.entries(people).map(([personId, person]) => {
    if (person.highlightRole !== 'emperor') return [personId, person] as const
    const nextPersonId = sequence[sequenceIndex]
    sequenceIndex += 1
    return [nextPersonId, people[nextPersonId]] as const
  })
  return Object.fromEntries(entries)
}
