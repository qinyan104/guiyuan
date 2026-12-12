import { describe, expect, it } from 'vitest'

import { blankPublication, defaultSettings, samplePublication } from '../../data/sampleFamily'
import {
  applyHistoryDelta,
  computeHistoryDelta,
  hasTrackedHistoryChanges,
  inferHistoryLabel,
  serializeTrackedSnapshot,
  type EditorSnapshot,
} from './historyCore'

function createSnapshot(overrides: Partial<EditorSnapshot> = {}): EditorSnapshot {
  return {
    publication: JSON.parse(JSON.stringify(samplePublication)),
    settings: JSON.parse(JSON.stringify(defaultSettings)),
    selectedPersonId: 'p1',
    ...overrides,
  }
}

describe('historyCore', () => {
  it('ignores zoom when serializing tracked snapshot', () => {
    const left = createSnapshot()
    const right = createSnapshot({
      settings: {
        ...defaultSettings,
        zoom: defaultSettings.zoom + 0.2,
      },
    })

    expect(serializeTrackedSnapshot(left)).toBe(serializeTrackedSnapshot(right))
  })

  it('round trips added, updated and deleted people, relationships, settings, metadata and selection', () => {
    const before = createSnapshot()
    const after = createSnapshot()
    after.publication.people.p1.note = '增补注记'
    delete after.publication.people.p2
    after.publication.people.new = { id: 'new', name: '新人', gender: 'female' }
    after.publication.families.f1.children.push('new')
    after.publication.title = '新标题'
    after.publication.info = { description: '修订说明' }
    after.settings.cardWidth += 20
    after.selectedPersonId = 'new'

    const delta = computeHistoryDelta(before, after)
    expect(Object.keys(delta.peopleChanges).sort()).toEqual(['new', 'p1', 'p2'])
    expect(Object.keys(delta.familyChanges)).toEqual(['f1'])
    expect(delta.peopleChanges.new?.before).toBeUndefined()
    expect(delta.peopleChanges.p2?.after).toBeUndefined()
    expect(delta.metaBefore?.info).toEqual(before.publication.info)
    expect(delta.metaAfter?.info).toEqual({ description: '修订说明' })
    expect(hasTrackedHistoryChanges(delta)).toBe(true)
    expect(applyHistoryDelta(before, delta, 'redo')).toEqual(after)
    expect(applyHistoryDelta(after, delta, 'undo')).toEqual(before)

    after.publication.people.p1.note = '随后修改'
    expect(delta.peopleChanges.p1?.after?.note).toBe('增补注记')
    const restored = applyHistoryDelta(before, delta, 'redo')
    restored.publication.people.p1.note = '又一次修改'
    expect(delta.peopleChanges.p1?.after?.note).toBe('增补注记')
    expect(before.publication.people.p1.note).not.toBe('又一次修改')
  })

  it('ignores sync tokens, revision, zoom and selection-only changes', () => {
    const before = createSnapshot()
    const after = createSnapshot()
    after.publication.people.p1.rowVersion = 7
    after.publication.revision = 8
    after.settings.zoom = 2
    after.selectedPersonId = 'p2'

    const delta = computeHistoryDelta(before, after)
    expect(Object.keys(delta.peopleChanges)).toEqual([])
    expect(Object.keys(delta.familyChanges)).toEqual([])
    expect(delta.metaBefore).toBeUndefined()
    expect(delta.settingsBefore).toBeUndefined()
    expect(delta.selectedPersonBefore).toBe('p1')
    expect(delta.selectedPersonAfter).toBe('p2')
    expect(hasTrackedHistoryChanges(delta)).toBe(false)
    expect(serializeTrackedSnapshot(before)).toBe(serializeTrackedSnapshot(after))
  })

  it('stores exactly one changed person in a 1000-person publication', () => {
    const people = Object.fromEntries(
      Array.from({ length: 1000 }, (_, index) => [
        `p${index}`,
        { id: `p${index}`, name: `人物${index}`, gender: 'male' as const },
      ]),
    )
    const before = createSnapshot({ publication: { ...blankPublication, people } })
    const after = createSnapshot({
      publication: {
        ...before.publication,
        people: { ...people, p500: { ...people.p500, name: '更新人物' } },
      },
    })
    const delta = computeHistoryDelta(before, after)

    expect(Object.keys(delta.peopleChanges)).toEqual(['p500'])
    expect(Object.keys(delta.familyChanges)).toEqual([])
    expect(delta.metaBefore).toBeUndefined()
    expect(delta.settingsBefore).toBeUndefined()
    expect(applyHistoryDelta(before, delta, 'redo').publication.people.p499).toBe(before.publication.people.p499)
  })

  it('prefers a pending history label when provided', () => {
    expect(inferHistoryLabel(createSnapshot(), createSnapshot(), '导入 JSON 草稿')).toBe('导入 JSON 草稿')
  })

  it('falls back to a person-centric label for publication edits', () => {
    const previous = createSnapshot()
    const current = createSnapshot({
      publication: {
        ...samplePublication,
        people: {
          ...samplePublication.people,
          p1: {
            ...samplePublication.people.p1,
            note: '新增注记',
          },
        },
      },
    })

    expect(inferHistoryLabel(previous, current)).toBe('编辑 朱元璋 信息')
  })
})
