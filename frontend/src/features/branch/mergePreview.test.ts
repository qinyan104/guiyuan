import { describe, expect, it } from 'vitest'
import type { PublicationData } from '../../types/family'
import { buildBranchMergePreview } from './mergePreview'

const makePublication = (
  people: PublicationData['people'] = {},
  families: PublicationData['families'] = {},
): PublicationData => ({
  title: '测试族谱',
  subtitle: '',
  focusFamilyId: 'root',
  people,
  families,
})

function makePreview(master: PublicationData) {
  const target = makePublication(
    {
      root: { id: 'root', dbId: 10, name: '合并人物', gender: 'male' },
      child: { id: 'child', name: '后代', gender: 'male' },
    },
    { family: { id: 'family', adults: ['root'], children: ['child'] } },
  )
  return buildBranchMergePreview(master, 'mount', target, 7, 10)
}

const mountPerson = { id: 'mount', dbId: 42, name: '合并人物', gender: 'male' as const, isMountPoint: true }

function makeMaster(people: PublicationData['people'] = {}, families: PublicationData['families'] = {}) {
  return makePublication({ mount: mountPerson, ...people }, families)
}

describe('buildBranchMergePreview prefix allocation', () => {
  it('uses the mount point prefix when the base prefix is occupied by a person ID', () => {
    const preview = makePreview(
      makeMaster({ merged_7_existing: { id: 'merged_7_existing', name: '占位', gender: 'unknown' } }),
    )

    expect(preview?.blockers).toEqual([])
    expect(preview?.publication.people['merged_7_42_child']).toBeDefined()
    expect(preview?.publication.families['merged_7_42_family']).toBeDefined()
  })

  it('checks families when escalating and uses a suffix if the mount point prefix is occupied', () => {
    const preview = makePreview(
      makeMaster(
        {},
        {
          merged_7_existing: { id: 'merged_7_existing', adults: [], children: [] },
          merged_7_42_existing: { id: 'merged_7_42_existing', adults: [], children: [] },
        },
      ),
    )

    expect(preview?.blockers).toEqual([])
    expect(preview?.publication.people['merged_7_42_2_child']).toBeDefined()
    expect(preview?.publication.families['merged_7_42_2_family']).toBeDefined()
  })

  it('uses the mount point prefix when the base prefix is occupied by a family ID', () => {
    const preview = makePreview(
      makeMaster({}, { merged_7_existing: { id: 'merged_7_existing', adults: [], children: [] } }),
    )

    expect(preview?.blockers).toEqual([])
    expect(preview?.publication.families['merged_7_42_family']).toBeDefined()
  })
})
