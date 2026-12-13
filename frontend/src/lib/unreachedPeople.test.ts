import { describe, expect, it } from 'vitest'
import type { PublicationData } from '../types/family'
import { createAdversarialChineseGenealogy } from '../test-utils/adversarialChineseGenealogy'
import { findUnreachedPeople } from './unreachedPeople'

describe('findUnreachedPeople', () => {
  it('finds the disconnected family while following both marriages and primary descendants', () => {
    const publication = createAdversarialChineseGenealogy()
    expect(findUnreachedPeople(publication)).toEqual({
      unreachedPersonIds: ['p17', 'p18', 'p19'],
      disconnectedRootFamilyIds: ['f10'],
      isolatedPersonIds: [],
    })
  })

  it('distinguishes an unconnected person from a family branch', () => {
    const publication = createAdversarialChineseGenealogy()
    publication.people.pIsolated = { id: 'pIsolated', name: '独立记录', gender: 'unknown' }
    expect(findUnreachedPeople(publication)).toEqual({
      unreachedPersonIds: ['p17', 'p18', 'p19', 'pIsolated'],
      disconnectedRootFamilyIds: ['f10'],
      isolatedPersonIds: ['pIsolated'],
    })
  })

  it('starts from the selected family and keeps another marriage attached to its focal adult', () => {
    const publication = createAdversarialChineseGenealogy()
    publication.focusFamilyId = 'f3'
    const result = findUnreachedPeople(publication)
    expect(result.unreachedPersonIds).toContain('p17')
    expect(result.unreachedPersonIds).not.toContain('p3') // the focal adult p2 also has marriage f2
    expect(result.unreachedPersonIds).not.toContain('p6w2') // the p6 branch is reached through f2
  })

  it('visits a later marriage when an earlier sibling already reached their shared marriage', () => {
    const publication: PublicationData = {
      title: '后续婚姻',
      subtitle: '',
      focusFamilyId: 'f1',
      people: Object.fromEntries(
        ['p1', 'p2', 'p3', 'p4', 'p5'].map(id => [id, { id, name: id, gender: 'unknown' as const }]),
      ),
      families: {
        f1: { id: 'f1', adults: ['p1'], children: ['p2', 'p3'] },
        f2: { id: 'f2', adults: ['p2', 'p3'], children: [] },
        f3: { id: 'f3', adults: ['p3', 'p4'], children: ['p5'] },
      },
    }
    expect(findUnreachedPeople(publication)).toEqual({
      unreachedPersonIds: [],
      disconnectedRootFamilyIds: [],
      isolatedPersonIds: [],
    })
  })

  it('reports one root for detached remarriage families reached from the same focal adult', () => {
    const publication = createAdversarialChineseGenealogy()
    publication.people.p200 = { id: 'p200', name: '新配偶', gender: 'female' }
    publication.people.p201 = { id: 'p201', name: '子女', gender: 'unknown' }
    publication.families.f200 = { id: 'f200', adults: ['p17', 'p200'], children: ['p201'] }
    expect(findUnreachedPeople(publication)).toEqual({
      unreachedPersonIds: ['p17', 'p18', 'p19', 'p200', 'p201'],
      disconnectedRootFamilyIds: ['f10'],
      isolatedPersonIds: [],
    })
  })

  it('does not expand a secondary adoptive child branch when its primary parent is outside the focus', () => {
    const publication = createAdversarialChineseGenealogy()
    publication.focusFamilyId = 'f4'
    publication.people.p7.primaryParentFamilyId = 'f2'
    const result = findUnreachedPeople(publication)
    expect(result.unreachedPersonIds).not.toContain('p7') // p7 still appears as a child in f4
    expect(result.unreachedPersonIds).toContain('p12') // p7's own family f8 belongs under its primary f2
  })
})
