import { computed, shallowRef } from 'vue'

import {
  applyHistoryDelta,
  cloneJson,
  computeHistoryDelta,
  formatHistoryTime,
  hasTrackedHistoryChanges,
  inferHistoryLabel,
  serializeTrackedSnapshot,
  type EditorSnapshot,
  type HistoryDelta,
  type HistoryEntry,
} from './historyCore'

const MAX_HISTORY_ENTRIES = 80

export function useEditorHistory(input: {
  createSnapshot: () => EditorSnapshot
  restoreSnapshot: (snapshot: EditorSnapshot) => void
}) {
  const historyPast = shallowRef<HistoryEntry[]>([])
  const historyFuture = shallowRef<HistoryEntry[]>([])
  const canUndo = computed(() => historyPast.value.length > 0)
  const canRedo = computed(() => historyFuture.value.length > 0)
  const visibleHistoryEntries = computed(() => [...historyPast.value].reverse().slice(0, 10))

  let historyTimer: number | undefined
  let historyIdSeed = 0
  let isRestoringHistory = false
  let pendingHistoryLabel = ''
  let pendingTrackedStateSerialized = ''
  let currentTrackedState: EditorSnapshot | null = null
  let createBaselineSnapshot: (() => EditorSnapshot) | null = null
  let lastTrackedStateSerialized = ''

  function initializeHistoryBaseline(baseline?: {
    createSnapshot: () => EditorSnapshot
    trackedStateSerialized: string
  }) {
    createBaselineSnapshot = baseline?.createSnapshot ?? null
    if (historyTimer !== undefined) {
      window.clearTimeout(historyTimer)
      historyTimer = undefined
    }
    if (baseline) {
      currentTrackedState = null
      lastTrackedStateSerialized = baseline.trackedStateSerialized
    } else {
      currentTrackedState = cloneJson(input.createSnapshot())
      lastTrackedStateSerialized = serializeTrackedSnapshot(currentTrackedState)
    }
    historyPast.value = []
    historyFuture.value = []
    pendingHistoryLabel = ''
    pendingTrackedStateSerialized = ''
  }

  function materializeCurrentTrackedState() {
    if (!currentTrackedState && createBaselineSnapshot) {
      // 延迟到第一笔编辑才创建唯一一份独立基线；后续提交只拷贝发生变化的实体。
      currentTrackedState = cloneJson(createBaselineSnapshot())
      createBaselineSnapshot = null
    }
    return currentTrackedState
  }

  function commitHistory(label = pendingHistoryLabel, trackedStateSerialized = '') {
    if (isRestoringHistory) return
    const previousSnapshot = materializeCurrentTrackedState()
    if (!previousSnapshot) return

    if (trackedStateSerialized && trackedStateSerialized === lastTrackedStateSerialized) {
      pendingHistoryLabel = ''
      pendingTrackedStateSerialized = ''
      return
    }

    const currentSnapshot = input.createSnapshot()
    const delta = computeHistoryDelta(previousSnapshot, currentSnapshot)
    if (!hasTrackedHistoryChanges(delta)) {
      pendingHistoryLabel = ''
      pendingTrackedStateSerialized = ''
      return
    }

    const entry: HistoryEntry = {
      id: `h${Date.now()}-${historyIdSeed++}`,
      label: label || inferHistoryLabel(previousSnapshot, currentSnapshot, pendingHistoryLabel),
      time: formatHistoryTime(),
      delta,
    }

    historyPast.value = [...historyPast.value, entry].slice(-MAX_HISTORY_ENTRIES)
    historyFuture.value = []
    currentTrackedState = applyHistoryDelta(previousSnapshot, delta, 'redo')
    // 没有调用方传入序列化结果时，不为每次提交再序列化整棵树。
    lastTrackedStateSerialized = trackedStateSerialized
    pendingHistoryLabel = ''
    pendingTrackedStateSerialized = ''
  }

  function flushPendingHistory() {
    if (historyTimer !== undefined) {
      window.clearTimeout(historyTimer)
      historyTimer = undefined
    }

    commitHistory(pendingHistoryLabel, pendingTrackedStateSerialized)
  }

  function scheduleHistoryCommit(trackedStateSerialized = '') {
    if (isRestoringHistory) {
      return
    }

    if (trackedStateSerialized && trackedStateSerialized === lastTrackedStateSerialized) {
      if (historyTimer !== undefined) {
        window.clearTimeout(historyTimer)
        historyTimer = undefined
      }
      pendingHistoryLabel = ''
      pendingTrackedStateSerialized = ''
      return
    }

    if (historyTimer !== undefined) {
      window.clearTimeout(historyTimer)
    }
    pendingTrackedStateSerialized = trackedStateSerialized

    historyTimer = window.setTimeout(() => {
      historyTimer = undefined
      commitHistory(pendingHistoryLabel, pendingTrackedStateSerialized)
    }, 420)
  }

  function markHistory(label: string) {
    flushPendingHistory()
    pendingHistoryLabel = label
  }

  function restoreHistoryDelta(delta: HistoryDelta, direction: 'undo' | 'redo') {
    const trackedState = materializeCurrentTrackedState()
    if (!trackedState) return
    // 先恢复当前文档的未追踪字段（zoom / revision / 未变人物的版本号），
    // 再单独推进不可变基线，避免把基线里的实体引用暴露给可编辑的页面。
    const restored = applyHistoryDelta(input.createSnapshot(), delta, direction)
    const nextTrackedState = applyHistoryDelta(trackedState, delta, direction)
    // 即使这一步没有改变选择，撤销也要恢复入栈时的选择；重做则恢复撤销前的选择。
    restored.selectedPersonId = nextTrackedState.selectedPersonId
    isRestoringHistory = true
    input.restoreSnapshot(restored)
    currentTrackedState = { ...nextTrackedState, selectedPersonId: input.createSnapshot().selectedPersonId }
    lastTrackedStateSerialized = ''
    window.setTimeout(() => {
      isRestoringHistory = false
    }, 0)
  }

  function undoChange() {
    flushPendingHistory()
    const entry = historyPast.value[historyPast.value.length - 1]
    if (!entry) return

    historyPast.value = historyPast.value.slice(0, -1)
    const delta = { ...entry.delta, selectedPersonAfter: input.createSnapshot().selectedPersonId }
    historyFuture.value = [{ ...entry, delta }, ...historyFuture.value]
    restoreHistoryDelta(delta, 'undo')
  }

  function redoChange() {
    flushPendingHistory()
    const entry = historyFuture.value[0]
    if (!entry) return

    historyFuture.value = historyFuture.value.slice(1)
    const delta = { ...entry.delta, selectedPersonBefore: input.createSnapshot().selectedPersonId }
    historyPast.value = [...historyPast.value, { ...entry, delta }].slice(-MAX_HISTORY_ENTRIES)
    restoreHistoryDelta(delta, 'redo')
  }

  function disposeHistory() {
    if (historyTimer !== undefined) {
      window.clearTimeout(historyTimer)
    }
    createBaselineSnapshot = null
  }

  return {
    historyPast,
    historyFuture,
    canUndo,
    canRedo,
    visibleHistoryEntries,
    initializeHistoryBaseline,
    scheduleHistoryCommit,
    markHistory,
    undoChange,
    redoChange,
    disposeHistory,
  }
}

export type EditorHistory = ReturnType<typeof useEditorHistory>
