import { describe, expect, it } from 'vitest'
import type { ParsedActivity } from '../../api/publication'
import { buildBookDiffSummary } from './bookDiffModel'

describe('buildBookDiffSummary', () => {
  it('folds multiple edits on the same field into earliest old -> latest new', () => {
    const activities: ParsedActivity[] = [
      {
        id: 2,
        username: '编修乙',
        action: '修改人物',
        detail: '',
        createdAt: '2026-12-29T10:10:00Z',
        parsedDetail: [
          {
            personId: 'p1',
            personName: '张明',
            changes: [{ field: 'birth', fieldLabel: '出生日期', old: '1952', new: '1953' }],
          },
        ],
      },
      {
        id: 1,
        username: '编修甲',
        action: '修改人物',
        detail: '',
        createdAt: '2026-12-29T10:00:00Z',
        parsedDetail: [
          {
            personId: 'p1',
            personName: '张明',
            changes: [{ field: 'birth', fieldLabel: '出生日期', old: '1951', new: '1952' }],
          },
        ],
      },
    ]

    const summary = buildBookDiffSummary(activities)
    expect(summary.totalChanged).toBe(1)
    expect(summary.modifiedCount).toBe(1)
    expect(summary.byPersonId.p1.changes).toEqual([
      { field: 'birth', fieldLabel: '出生日期', old: '1951', new: '1953' },
    ])
    expect(summary.byPersonId.p1.lastEditedBy).toBe('编修乙')
  })

  it('tracks added and deleted members cleanly', () => {
    const activities: ParsedActivity[] = [
      {
        id: 1,
        username: 'admin',
        action: '新增人物',
        detail: '',
        createdAt: '2026-12-29T09:00:00Z',
        parsedDetail: [{ personId: 'p2', personName: '张新', changes: [] }],
      },
      {
        id: 2,
        username: 'admin',
        action: '删除人物',
        detail: '',
        createdAt: '2026-12-29T09:05:00Z',
        parsedDetail: [{ personId: 'p3', personName: '张旧', changes: [] }],
      },
    ]

    const summary = buildBookDiffSummary(activities)
    expect(summary.addedCount).toBe(1)
    expect(summary.deletedCount).toBe(1)
    expect(summary.deletedEntries[0].personName).toBe('张旧')
  })
})
