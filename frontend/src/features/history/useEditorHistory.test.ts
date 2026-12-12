import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { blankPublication, defaultSettings } from '../../data/sampleFamily'
import { cloneJson, serializeTrackedSnapshot, type EditorSnapshot } from './historyCore'
import { useEditorHistory } from './useEditorHistory'

function createHarness() {
  let snapshot: EditorSnapshot = {
    publication: cloneJson(blankPublication),
    settings: cloneJson(defaultSettings),
    selectedPersonId: 'p1',
  }
  const initial = cloneJson(snapshot)
  const restoreSnapshot = vi.fn((next: EditorSnapshot) => {
    const selectedPersonId = next.publication.people[next.selectedPersonId]
      ? next.selectedPersonId
      : snapshot.selectedPersonId
    // 模拟页面直接采用恢复结果，以检验历史基线不会与可编辑对象共享引用。
    snapshot = { ...next, selectedPersonId }
  })
  const history = useEditorHistory({ createSnapshot: () => snapshot, restoreSnapshot })
  history.initializeHistoryBaseline()
  return { history, initial, restoreSnapshot, current: () => snapshot }
}

function commit(history: ReturnType<typeof useEditorHistory>) {
  history.scheduleHistoryCommit()
  vi.advanceTimersByTime(420)
}

function finishRestore() {
  vi.advanceTimersByTime(0)
}

describe('useEditorHistory', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('commits after 420ms and round trips person, family, settings and metadata changes', () => {
    const { history, current, initial, restoreSnapshot } = createHarness()
    const publication = current().publication
    publication.people.p1 = { ...publication.people.p1, name: '修改姓名' }
    publication.people.p2 = { id: 'p2', name: '新增人物', gender: 'female' }
    publication.families.f1 = { ...publication.families.f1, children: ['p2'] }
    publication.title = '修订标题'
    publication.info = { hallName: '新堂号' }
    current().settings.cardWidth += 25
    history.scheduleHistoryCommit()

    vi.advanceTimersByTime(419)
    expect(history.historyPast.value).toHaveLength(0)
    vi.advanceTimersByTime(1)
    expect(history.historyPast.value).toHaveLength(1)
    expect(history.historyPast.value[0]).not.toHaveProperty('snapshot')
    expect(Object.keys(history.historyPast.value[0].delta.peopleChanges).sort()).toEqual(['p1', 'p2'])
    expect(Object.keys(history.historyPast.value[0].delta.familyChanges)).toEqual(['f1'])
    const edited = cloneJson(current())

    history.undoChange()
    expect(current()).toEqual(initial)
    expect(history.canRedo.value).toBe(true)
    finishRestore()
    history.redoChange()
    expect(current()).toEqual(edited)
    expect(restoreSnapshot).toHaveBeenCalledTimes(2)
    expect(history.canUndo.value).toBe(true)
    history.disposeHistory()
  })

  it('handles edit A → edit B → undo B → undo A → redo A → edit C, clearing future', () => {
    const { history, current, initial } = createHarness()
    current().publication.people.p1 = { ...current().publication.people.p1, name: 'A' }
    commit(history)
    current().publication.people.p2 = { id: 'p2', name: 'B', gender: 'male' }
    commit(history)
    expect(history.historyPast.value).toHaveLength(2)

    history.undoChange()
    expect(current().publication.people.p2).toBeUndefined()
    finishRestore()
    history.undoChange()
    expect(current()).toEqual(initial)
    finishRestore()
    history.redoChange()
    expect(current().publication.people.p1.name).toBe('A')
    expect(history.historyFuture.value).toHaveLength(1)
    finishRestore()

    current().publication.title = 'C'
    commit(history)
    expect(history.historyFuture.value).toHaveLength(0)
    history.undoChange()
    expect(current().publication.title).toBe(initial.publication.title)
    finishRestore()
    history.undoChange()
    expect(current()).toEqual(initial)
    history.disposeHistory()
  })

  it('restores the selected person when selection changes between history actions', () => {
    const { history, current } = createHarness()
    current().publication.people.p2 = { id: 'p2', name: '乙', gender: 'female' }
    commit(history)
    current().publication.title = '标题 A'
    commit(history)
    current().selectedPersonId = 'p2'

    history.undoChange()
    expect(current().publication.title).toBe(blankPublication.title)
    expect(current().selectedPersonId).toBe('p1')
    expect(history.historyFuture.value[0].delta.selectedPersonAfter).toBe('p2')
    finishRestore()
    current().selectedPersonId = 'p2'
    history.redoChange()
    expect(current().publication.title).toBe('标题 A')
    expect(current().selectedPersonId).toBe('p2')
    finishRestore()
    current().selectedPersonId = 'p1'
    history.undoChange()
    expect(current().selectedPersonId).toBe('p2')
    history.disposeHistory()
  })

  it('ignores only rowVersion, zoom, revision and selection changes, and preserves live zoom on undo', () => {
    const { history, current } = createHarness()
    current().publication.people.p1.rowVersion = 7
    current().publication.revision = 9
    current().settings.zoom = 2
    current().selectedPersonId = 'missing'
    commit(history)
    expect(history.historyPast.value).toHaveLength(0)

    current().publication.people.p1.note = '真正的编辑'
    commit(history)
    expect(history.historyPast.value).toHaveLength(1)
    expect(history.historyPast.value[0].delta.settingsBefore).toBeUndefined()
    history.undoChange()
    expect(current().publication.people.p1.note).toBe(blankPublication.people.p1.note)
    expect(current().settings.zoom).toBe(2)
    expect(current().publication.revision).toBe(9)
    history.disposeHistory()
  })

  it('keeps a detached baseline after restore when a person is later edited in place', () => {
    const { history, current } = createHarness()
    current().publication.people.p1 = { ...current().publication.people.p1, name: 'A' }
    commit(history)
    current().publication.people.p1 = { ...current().publication.people.p1, name: 'B' }
    commit(history)

    history.undoChange()
    expect(current().publication.people.p1.name).toBe('A')
    finishRestore()
    current().publication.people.p1.name = 'C'
    commit(history)
    history.undoChange()
    expect(current().publication.people.p1.name).toBe('A')
    history.disposeHistory()
  })

  it('materializes a deferred baseline only when the first edit is committed', () => {
    const { history, current } = createHarness()
    const baseline = cloneJson(current())
    const createSnapshot = vi.fn(() => baseline)
    history.initializeHistoryBaseline({
      createSnapshot,
      trackedStateSerialized: serializeTrackedSnapshot(baseline),
    })
    expect(createSnapshot).not.toHaveBeenCalled()
    current().publication.people.p1 = { ...current().publication.people.p1, name: '延迟编辑' }
    commit(history)
    expect(createSnapshot).toHaveBeenCalledOnce()
    expect(history.historyPast.value[0].delta.peopleChanges.p1?.before?.name).toBe('待录始祖')
    history.disposeHistory()
  })

  it('retains only the last 80 changes and can undo and redo all retained entries', () => {
    const { history, current } = createHarness()
    for (let index = 1; index <= 83; index++) {
      current().publication.title = `标题 ${index}`
      commit(history)
    }
    expect(history.historyPast.value).toHaveLength(80)
    for (let index = 0; index < 80; index++) {
      history.undoChange()
      finishRestore()
    }
    expect(current().publication.title).toBe('标题 3')
    for (let index = 0; index < 80; index++) {
      history.redoChange()
      finishRestore()
    }
    expect(current().publication.title).toBe('标题 83')
    history.disposeHistory()
  })
})
