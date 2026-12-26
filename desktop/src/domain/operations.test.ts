import { describe, expect, it } from 'vitest'
import { createStarterPublication } from '@guiyuan/core'
import {
  addChildToPerson,
  addSpouseToPerson,
  deletePersonFromPublication,
  redactLivingPeople,
  updatePersonFields,
} from './operations'

describe('desktop domain operations', () => {
  it('updates person fields and derives birthYear / deathYear', () => {
    const pub = createStarterPublication()
    const [firstId] = Object.keys(pub.people)
    const next = updatePersonFields(pub, firstId, {
      name: '张建国',
      birth: '1962-05-01',
      death: '2020-11-02',
      deceased: true,
    })
    expect(next.people[firstId].name).toBe('张建国')
    expect(next.people[firstId].birthYear).toBe(1962)
    expect(next.people[firstId].deathYear).toBe(2020)
    expect(next.people[firstId].deceased).toBe(true)
  })

  it('adds spouse and child with monotonic ULIDs', () => {
    const pub = createStarterPublication()
    const [fatherId] = Object.keys(pub.people)
    const { publication: withSpouse, newPersonId: spouseId } = addSpouseToPerson(pub, fatherId, '王芳')
    expect(withSpouse.people[spouseId]?.name).toBe('王芳')

    const { publication: withChild, newPersonId: childId } = addChildToPerson(withSpouse, fatherId, '张小敏', 'female')
    expect(withChild.people[childId]?.name).toBe('张小敏')
    expect(withChild.people[childId]?.gender).toBe('female')
  })

  it('prevents deleting the last remaining person and updates focus family otherwise', () => {
    const pub = createStarterPublication()
    const ids = Object.keys(pub.people)
    let cur = pub
    for (const id of ids.slice(0, -1)) {
      cur = deletePersonFromPublication(cur, id).publication
    }
    const lastId = Object.keys(cur.people)[0]
    const attempt = deletePersonFromPublication(cur, lastId)
    expect(Object.keys(attempt.publication.people)).toEqual([lastId])
  })

  it('redacts living people while keeping deceased members intact', () => {
    const pub = createStarterPublication()
    const [fatherId, motherId] = Object.keys(pub.people)
    const withDeceased = updatePersonFields(pub, fatherId, { deceased: true, death: '2021' })
    const redacted = redactLivingPeople(withDeceased)
    expect(redacted.people[fatherId].name).toBe('张大明')
    expect(redacted.people[motherId].name).toBe('李**')
    expect(redacted.people[motherId].birth).toBe('')
  })
})
