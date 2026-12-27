<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import { getPublication, listPublications } from '../api/publication'
import { isDesktopMode } from '../api/desktopMode'
import { getUserErrorMessage } from '../api/http'
import { listClaims } from '../api/claim'
import { getUsername } from '../api/tokenStore'
import PersonConflictDialog from '../components/PersonConflictDialog.vue'
import { useFeedback } from '../composables/useFeedback'
import { usePublicationLoading } from '../composables/usePublicationLoading'
import { usePublicationPersistence } from '../composables/usePublicationPersistence'
import { usePublicationState } from '../composables/usePublicationState'
import { useHistoryShortcuts } from '../composables/useHistoryShortcuts'
import { defaultSettings } from '../data/sampleFamily'
import {
  clearConflictDraft,
  clearRecoveryDraft,
  getConflictDraft,
  getRecoveryDraft,
  saveConflictDraft,
  type ConflictDraft,
} from '../features/conflict/conflictDraft'
import { useEditorHistory } from '../features/history/useEditorHistory'
import { serializeTrackedState, type EditorSnapshot } from '../features/history/historyCore'
import {
  PUBLICATION_CONTEXT_KEY,
  type PublicationAccessRole,
  type PublicationData,
  type PublicationSettings,
} from '../types/family'
import { createLayoutWorkerClient } from '../lib/layoutWorkerClient'
import { createPublicationOpenTimings, type PublicationOpenStage } from '../lib/publicationOpenPerformance'
import { loadCanvasViewport, saveCanvasViewport } from '../features/canvas/viewportMemory'
import { useActivePublicationStore } from '../stores/activePublication'
import BaseButton from '../components/BaseButton.vue'

const route = useRoute()
const router = useRouter()
const activePublicationStore = useActivePublicationStore()
const publicationId = computed(() => Number(route.params.id))

watch(
  publicationId,
  id => {
    if (Number.isInteger(id) && id > 0) {
      activePublicationStore.setActivePublication(id)
    }
  },
  { immediate: true },
)

const loading = ref(true)
const loadError = ref('')
const serverPublicationId = ref<number | null>(null)
const serverRevision = ref<number | null>(null)
const baselineReady = ref(false)
// 详情接口不返回角色，角色从族谱列表接口补齐；未知时按最保守的只读处理。
const currentAccessRole = ref<PublicationAccessRole | null>(null)
const isReadOnly = computed(() => currentAccessRole.value === null || currentAccessRole.value === 'VIEWER')

// Viewport state to persist camera across views and sessions
const viewportPan = ref({ x: 0, y: 0 })
let viewportSaveTimer: ReturnType<typeof setTimeout> | null = null

function flushViewportSave() {
  if (viewportSaveTimer) {
    clearTimeout(viewportSaveTimer)
    viewportSaveTimer = null
  }
  const pubId = serverPublicationId.value
  if (!pubId || loading.value) return
  saveCanvasViewport(pubId, {
    zoom: pub.settings.zoom,
    panX: viewportPan.value.x,
    panY: viewportPan.value.y,
  })
}

function scheduleViewportSave() {
  if (!serverPublicationId.value || loading.value) return
  if (viewportSaveTimer) clearTimeout(viewportSaveTimer)
  viewportSaveTimer = setTimeout(flushViewportSave, 200)
}

const feedback = useFeedback()

// NOTE: Start empty so the UI does not flash sample data before the real payload loads.
const viewerPersonId = ref<string | null>(null)
const pub = usePublicationState(
  { title: '', subtitle: '', people: {}, families: {}, focusFamilyId: '' },
  defaultSettings,
  viewerPersonId.value,
)

function createEditorSnapshot(): EditorSnapshot {
  // 只提供临时视图：历史模块独立持有一份基线，并只克隆发生变化的实体。
  // 这里不再为每次提交或撤销深拷贝整棵族谱。
  return {
    publication: pub.publication as unknown as PublicationData,
    settings: pub.settings as PublicationSettings,
    selectedPersonId: pub.selectedPersonId.value,
  }
}

function restoreEditorSnapshot(snapshot: EditorSnapshot) {
  pub.replaceReactiveObject(pub.publication, snapshot.publication)
  pub.replaceReactiveObject(pub.settings, snapshot.settings)
  if (pub.publication.people[snapshot.selectedPersonId]) {
    pub.selectedPersonId.value = snapshot.selectedPersonId
  }
}

function applyPublicationSnapshot(publication: PublicationData, settings: PublicationSettings) {
  pub.replaceReactiveObject(pub.publication, publication)
  pub.replaceReactiveObject(pub.settings, { ...defaultSettings, ...settings })
}

const history = useEditorHistory({
  createSnapshot: createEditorSnapshot,
  restoreSnapshot: restoreEditorSnapshot,
})

const persistence = usePublicationPersistence({
  publication: pub.publication as unknown as PublicationData,
  settings: pub.settings as PublicationSettings,
  loading,
  serverPublicationId,
  serverRevision,
  baselineReady,
  isReadOnly,
  feedback,
})
const {
  syncStatus,
  conflictMessage,
  conflictDraftSaved,
  conflictDraft,
  personConflict,
  acceptServerPerson,
  overwriteWithLocalPerson,
  recoveryDraft,
  lastSyncedSignature,
  buildPersistedSignature,
  captureSyncBaseline,
  clearSyncBaseline,
  clearScheduledSave,
  scheduleAutosave,
  markDirty,
  saveRecoverySnapshot,
  saveToServer,
  dispose: disposePersistence,
} = persistence

const personConflictDialogVisible = ref(false)
const acceptingServerPerson = ref(false)
watch(personConflict, conflict => {
  personConflictDialogVisible.value = Boolean(conflict)
})

async function handleAcceptServerPerson() {
  acceptingServerPerson.value = true
  try {
    acceptServerPerson()
    // 等待编辑器与深层 watcher 消费快照，期间暂停派生字段回写及再次标记待保存。
    await nextTick()
  } finally {
    acceptingServerPerson.value = false
  }
}

async function handleOverwriteLocalPerson() {
  try {
    await overwriteWithLocalPerson()
  } catch {
    // 持久化状态机已保留草稿；再次发生 409 时会重新打开字段对比。
  }
}

let baselineInitTimeout: ReturnType<typeof setTimeout> | null = null
let baselineInitIdleCallback: number | null = null
const layoutWorker = createLayoutWorkerClient()

function stopLayoutWorker() {
  layoutWorker.cancel()
}

let dirtyBeforeBaselineReady = false

function clearBaselineInit() {
  if (baselineInitTimeout) {
    clearTimeout(baselineInitTimeout)
    baselineInitTimeout = null
  }
  if (baselineInitIdleCallback !== null) {
    window.cancelIdleCallback?.(baselineInitIdleCallback)
    baselineInitIdleCallback = null
  }
}

function initializeLargeStateAfterPaint(
  myGeneration: number,
  publication: PublicationData,
  settings: PublicationSettings,
  openPerformance?: OpenPerformanceSession,
) {
  clearBaselineInit()
  // ponytail: keep the O(n) JSON snapshot out of the opening critical path.
  const initialize = async () => {
    baselineInitTimeout = null
    baselineInitIdleCallback = null
    if (myGeneration !== loadGeneration || loading.value) return
    if (openPerformance) markOpenPerformance(openPerformance, 'background-init-start')

    const signature = serializeTrackedState(publication, settings)
    const revision = serverRevision.value ?? publication.revision
    const zoom = settings.zoom
    const selectedPersonId = pub.selectedPersonId.value
    const editedBeforeBaseline = dirtyBeforeBaselineReady
    dirtyBeforeBaselineReady = false
    lastSyncedSignature.value = editedBeforeBaseline ? '' : signature
    if (editedBeforeBaseline) {
      // 本地改动尚未入服务器，不能把它当作同步基线，否则下次保存会漏发这些改动
      clearSyncBaseline()
    } else {
      captureSyncBaseline()
    }
    history.initializeHistoryBaseline({
      trackedStateSerialized: signature,
      createSnapshot: () => {
        const baseline = JSON.parse(signature) as Pick<EditorSnapshot, 'publication' | 'settings'>
        return {
          publication: { ...baseline.publication, revision },
          settings: { ...baseline.settings, zoom },
          selectedPersonId,
        }
      },
    })
    baselineReady.value = true
    if (
      !isReadOnly.value &&
      serverPublicationId.value &&
      (editedBeforeBaseline || serializeTrackedState(pub.publication, pub.settings) !== signature)
    ) {
      syncStatus.value = 'pending'
      scheduleAutosave()
      if (editedBeforeBaseline) {
        history.scheduleHistoryCommit()
      }
    }
    await detectViewerPerson()
    if (openPerformance) markOpenPerformance(openPerformance, 'background-init-end')
  }

  if (typeof window.requestIdleCallback === 'function') {
    baselineInitIdleCallback = window.requestIdleCallback(
      () => {
        void initialize()
      },
      { timeout: 5000 },
    )
  } else {
    baselineInitTimeout = setTimeout(() => {
      void initialize()
    }, 1500)
  }
}

watch(
  [
    () => pub.publication.title,
    () => pub.publication.subtitle,
    () => pub.publication.focusFamilyId,
    () => pub.publication.people,
    () => pub.publication.families,
    () => pub.publication.info,
    () => pub.settings.paper,
    () => pub.settings.layoutMode,
    () => pub.settings.cardWidth,
    () => pub.settings.cardRadius,
    () => pub.settings.cardShadowOpacity,
    () => pub.settings.cardBackgroundColor,
    () => pub.settings.generationGap,
    () => pub.settings.siblingGap,
    () => pub.settings.partnerGap,
    () => pub.settings.fontScale,
    () => pub.settings.compactNameSize,
    () => pub.settings.compactNameColor,
    () => pub.settings.compactLineColor,
    () => pub.settings.showCard,
    () => pub.settings.showBirth,
    () => pub.settings.showDeath,
    () => pub.settings.showAge,
    () => pub.settings.showNote,
    () => pub.settings.showStatus,
    () => pub.settings.showLineage,
    () => pub.settings.showPhoto,
    () => pub.settings.paddingX,
    () => pub.settings.paddingY,
  ],
  () => {
    if (!baselineReady.value) {
      if (!loading.value && serverPublicationId.value && !isReadOnly.value) {
        dirtyBeforeBaselineReady = true
      }
      return
    }
    if (isReadOnly.value) return
    // ponytail: defer the O(n) signature until the debounced history/save boundary.
    history.scheduleHistoryCommit()
    if (acceptingServerPerson.value) return
    if (!serverPublicationId.value || loading.value || syncStatus.value === 'conflict') return

    markDirty()
  },
  { deep: true, flush: 'post' },
)

async function detectViewerPerson() {
  if (isDesktopMode()) return
  const username = getUsername()
  if (!username || !serverPublicationId.value) return
  try {
    const claims = await listClaims(serverPublicationId.value)
    const myClaim = claims.find(c => c.status === 'ACTIVE' && c.username === username)
    if (myClaim) {
      pub.setViewerPersonId(String(myClaim.personDbId))
      return
    }
    // Fallback: try matching by name for non-collaborators
    for (const [pid, person] of Object.entries(pub.publication.people)) {
      if (person.name === username) {
        pub.setViewerPersonId(pid)
        return
      }
    }
  } catch {
    // Fallback even on API error
    for (const [pid, person] of Object.entries(pub.publication.people)) {
      if (person.name === username) {
        pub.setViewerPersonId(pid)
        return
      }
    }
  }
}

watch([() => pub.settings.zoom, () => viewportPan.value.x, () => viewportPan.value.y], () => {
  scheduleViewportSave()
})

const {
  loadingProgress,
  loadingStageText,
  isLargeDataDetected,
  isDownloadIndeterminate,
  loadingProgressLabel,
  reset: resetLoadingProgress,
  reportDownloadProgress,
  paintStage: paintLoadingStage,
} = usePublicationLoading()

const OPEN_PERF_MARK_PREFIX = 'publication-open:'
const isOverlayVisible = ref(true)

function isOpenPerformanceEnabled() {
  return import.meta.env.DEV && import.meta.env.MODE !== 'test' && typeof performance !== 'undefined'
}
type OpenPerformanceSession = {
  generation: number
  markNames: string[]
  stamps: Partial<Record<PublicationOpenStage, number>>
}

function markOpenPerformance(session: OpenPerformanceSession, stage: PublicationOpenStage) {
  if (!isOpenPerformanceEnabled()) return
  const name = `${OPEN_PERF_MARK_PREFIX}${session.generation}:${stage}`
  performance.mark(name)
  session.markNames.push(name)
  session.stamps[stage] = performance.now()
}

function reportOpenPerformance(session: OpenPerformanceSession, failed = false) {
  if (!isOpenPerformanceEnabled()) return
  if (failed) {
    const start = session.stamps['load-start']
    const end = session.stamps['load-error']
    if (start !== undefined && end !== undefined) {
      console.info('[publication open] failed', `${(end - start).toFixed(2)} ms`)
    }
  } else {
    const rows = createPublicationOpenTimings(session.stamps)
    if (rows.length) {
      console.info('[publication open] timing (ms)')
      console.table(rows)
    }
  }
  clearOpenPerformanceMarks(session)
}

// 加载进度的计算和阶段文案由 usePublicationLoading 统一维护。
let loadGeneration = 0
let loadAbortController: AbortController | null = null
let activeOpenPerformance: OpenPerformanceSession | null = null

function clearOpenPerformanceMarks(session: OpenPerformanceSession | null) {
  if (!session || typeof performance === 'undefined') return
  for (const name of session.markNames) performance.clearMarks(name)
  session.markNames.length = 0
}

function normalizeAccessRole(raw: string | null | undefined): PublicationAccessRole | null {
  if (raw === 'OWNER' || raw === 'EDITOR' || raw === 'VIEWER') return raw
  return null
}

/**
 * 优先使用详情接口返回的角色；旧后端没有该字段时退回族谱列表。
 * 只有确实解析不到角色才保持 null（按只读处理），避免把谱主误锁。
 */
async function resolveAccessRole(publicationId: number, fromDetail?: string) {
  const direct = normalizeAccessRole(fromDetail)
  if (direct) return direct
  try {
    const list = await listPublications()
    return normalizeAccessRole(list.find(item => item.id === publicationId)?.accessRole)
  } catch {
    return null
  }
}

async function load(force = false) {
  const targetId = publicationId.value
  if (!targetId) {
    loading.value = false
    return
  }

  if (!force && serverPublicationId.value === targetId && Object.keys(pub.publication.people).length > 0) {
    loading.value = false
    return
  }

  const myGeneration = ++loadGeneration
  clearOpenPerformanceMarks(activeOpenPerformance)
  const openPerformance: OpenPerformanceSession = { generation: myGeneration, markNames: [], stamps: {} }
  activeOpenPerformance = openPerformance
  loadAbortController?.abort()
  loadAbortController = new AbortController()
  const myAbortSignal = loadAbortController.signal
  persistence.resetForPublicationSwitch()
  stopLayoutWorker()
  loading.value = true
  baselineReady.value = false
  dirtyBeforeBaselineReady = false
  clearScheduledSave()
  clearBaselineInit()
  resetLoadingProgress()
  isOverlayVisible.value = true
  markOpenPerformance(openPerformance, 'load-start')

  try {
    const result = await getPublication(
      targetId,
      event => {
        if (myGeneration === loadGeneration) reportDownloadProgress(event)
      },
      myAbortSignal,
    )
    if (myGeneration !== loadGeneration) return
    const resolvedRole = await resolveAccessRole(targetId, result.accessRole)
    if (myGeneration !== loadGeneration) return
    currentAccessRole.value = resolvedRole
    markOpenPerformance(openPerformance, 'response-received')

    loadingProgress.value = 70
    loadingStageText.value = '族谱数据接收完成，正在装载人物与家庭...'
    pub.beginLayoutCalculation()
    applyPublicationSnapshot(result.publication, result.settings)
    const savedViewport = loadCanvasViewport(result.id)
    if (savedViewport) {
      pub.settings.zoom = savedViewport.zoom
      viewportPan.value = { x: savedViewport.panX, y: savedViewport.panY }
    } else {
      viewportPan.value = { x: 0, y: 0 }
    }
    markOpenPerformance(openPerformance, 'snapshot-applied')

    if (!pub.selectedPersonId.value || !result.publication.people[pub.selectedPersonId.value]) {
      pub.selectedPersonId.value = Object.keys(result.publication.people)[0] ?? ''
    }

    serverPublicationId.value = result.id
    serverRevision.value = result.revision
    pub.publication.revision = result.revision
    conflictMessage.value = ''
    loadError.value = ''
    conflictDraftSaved.value = false
    conflictDraft.value = getConflictDraft(result.id)
    const storedRecoveryDraft = getRecoveryDraft(result.id)
    if (
      storedRecoveryDraft &&
      serializeTrackedState(storedRecoveryDraft.publication, storedRecoveryDraft.settings) === buildPersistedSignature()
    ) {
      clearRecoveryDraft(result.id)
      recoveryDraft.value = null
    } else {
      recoveryDraft.value = storedRecoveryDraft
    }
    syncStatus.value = 'saved'
    lastSyncedSignature.value = `revision:${result.revision}`

    const peopleCount = Object.keys(result.publication.people).length
    loadingProgress.value = 82
    if (peopleCount > 80) {
      isLargeDataDetected.value = true
      loadingStageText.value = `已载入 ${peopleCount} 位族人，正在计算世系谱图...`
    } else {
      loadingStageText.value = '人物与家庭已装载，正在计算世系谱图...'
    }
    markOpenPerformance(openPerformance, 'snapshot-render-start')
    await paintLoadingStage(isOverlayVisible)
    markOpenPerformance(openPerformance, 'snapshot-render-end')

    markOpenPerformance(openPerformance, 'layout-start')
    const calculatedLayout = await layoutWorker.calculate(result.publication, {
      ...defaultSettings,
      ...result.settings,
    })
    if (myGeneration !== loadGeneration) return
    pub.applyCalculatedLayout(calculatedLayout)
    markOpenPerformance(openPerformance, 'layout-ready')

    const displayedPeople = calculatedLayout.displayedPeople
    loadingProgress.value = 94
    loadingStageText.value = `谱图计算完成，正在渲染 ${displayedPeople} 张人物卡片...`
    markOpenPerformance(openPerformance, 'layout-render-start')
    await paintLoadingStage(isOverlayVisible)
    markOpenPerformance(openPerformance, 'layout-render-end')

    loadingProgress.value = 100
    loadingStageText.value = '族谱首屏已就绪'
    initializeLargeStateAfterPaint(
      myGeneration,
      result.publication,
      { ...defaultSettings, ...result.settings },
      openPerformance,
    )
    if (myGeneration !== loadGeneration) return
    isOverlayVisible.value = false
    loading.value = false
    markOpenPerformance(openPerformance, 'first-screen-ready')
    reportOpenPerformance(openPerformance)
  } catch (err: unknown) {
    // Don't show error for stale requests
    if (myGeneration !== loadGeneration) return
    isOverlayVisible.value = false
    loading.value = false
    markOpenPerformance(openPerformance, 'load-error')
    reportOpenPerformance(openPerformance, true)
    const status =
      typeof err === 'object' && err !== null && 'response' in err
        ? (err as { response?: { status?: number } }).response?.status
        : undefined
    if (status === 403) {
      loadError.value = '你无权访问此家谱，请联系管理员将你添加为协作者'
    } else {
      loadError.value = getUserErrorMessage(err, '加载族谱失败')
    }
    feedback.setError(loadError.value)
  }
}

watch(publicationId, newId => {
  if (newId && newId !== serverPublicationId.value) {
    load()
  }
})

provide(PUBLICATION_CONTEXT_KEY, {
  pub,
  history,
  currentAccessRole,
  isReadOnly,
  isApplyingServerPerson: acceptingServerPerson,
  syncStatus,
  saveToServer: () => {
    if (isReadOnly.value) return Promise.resolve()
    return saveToServer()
  },
  markDirty: () => {
    if (isReadOnly.value) return
    markDirty()
  },
  reloadFromServer: () => load(true),
  serverPublicationId,
  viewportPan,
})

useHistoryShortcuts(history)

async function reloadFromServerAfterConflict() {
  await load(true)
}

function isSynced() {
  return syncStatus.value === 'saved' && !dirtyBeforeBaselineReady
}

async function confirmLeaveWithUnsavedChanges() {
  if (isSynced()) return true
  if (syncStatus.value !== 'conflict' && syncStatus.value !== 'syncing') {
    try {
      await saveToServer()
    } catch {
      // A conflict is handled below by the explicit leave confirmation.
    }
  }
  if (isSynced()) return true
  saveRecoverySnapshot('离开页面前保存的本地恢复副本')
  return window.confirm('当前修改尚未保存到服务器，确定离开吗？')
}

function protectBrowserLeave(event: BeforeUnloadEvent) {
  if (isSynced()) return
  saveRecoverySnapshot('关闭页面前保存的本地恢复副本')
  event.preventDefault()
  event.returnValue = ''
}

function preserveRecoveryWhenHidden() {
  if (document.visibilityState === 'hidden') {
    flushViewportSave()
    saveRecoverySnapshot('页面隐藏时保存的本地恢复副本')
  }
}

onBeforeRouteLeave(confirmLeaveWithUnsavedChanges)
onBeforeRouteUpdate((to, from) => (to.params.id === from.params.id ? true : confirmLeaveWithUnsavedChanges()))

function applyStoredDraft(draft: ConflictDraft) {
  // 草稿是本地状态，与服务端基线不再一致，下次保存回退到整份提交
  clearSyncBaseline()
  if (!baselineReady.value) {
    clearBaselineInit()
    lastSyncedSignature.value = buildPersistedSignature()
    history.initializeHistoryBaseline()
    baselineReady.value = true
  }
  applyPublicationSnapshot(draft.publication, draft.settings)
  return draft.serverRevision === serverRevision.value
}

function restoreConflictDraft() {
  const draft = conflictDraft.value
  if (!draft) return

  if (!applyStoredDraft(draft)) {
    syncStatus.value = 'conflict'
    conflictMessage.value = '本地草稿基于旧版本，已恢复供查看，但不会自动覆盖服务器。请先导出备份，再重新加载最新版本。'
    conflictDraftSaved.value = true
    return
  }

  clearConflictDraft(draft.publicationId)
  conflictDraft.value = null
  syncStatus.value = 'pending'
  scheduleAutosave(0)
}

function dismissConflictDraft() {
  if (!conflictDraft.value) return

  clearConflictDraft(conflictDraft.value.publicationId)
  conflictDraft.value = null
}

function restoreRecoveryDraft() {
  const draft = recoveryDraft.value
  if (!draft) return

  if (!applyStoredDraft(draft)) {
    const message = '服务器已有更新，本地恢复副本已打开供查看，但不会自动覆盖新版本。请先导出备份，再重新加载最新版本。'
    const savedConflictDraft = saveConflictDraft({
      publicationId: draft.publicationId,
      serverRevision: draft.serverRevision,
      message,
      publication: draft.publication,
      settings: draft.settings,
    })
    conflictDraftSaved.value = Boolean(savedConflictDraft)
    conflictDraft.value = savedConflictDraft
    if (savedConflictDraft) {
      clearRecoveryDraft(draft.publicationId)
      recoveryDraft.value = null
    }
    syncStatus.value = 'conflict'
    conflictMessage.value = message
    clearScheduledSave()
    return
  }

  clearRecoveryDraft(draft.publicationId)
  recoveryDraft.value = null
  syncStatus.value = 'pending'
  scheduleAutosave(0)
}

function dismissRecoveryDraft() {
  if (!recoveryDraft.value) return
  clearRecoveryDraft(recoveryDraft.value.publicationId)
  recoveryDraft.value = null
}

onMounted(() => {
  load()
  window.addEventListener('beforeunload', protectBrowserLeave)
  document.addEventListener('visibilitychange', preserveRecoveryWhenHidden)
})

onBeforeUnmount(() => {
  loadGeneration++
  clearOpenPerformanceMarks(activeOpenPerformance)
  activeOpenPerformance = null
  flushViewportSave()
  loadAbortController?.abort()
  window.removeEventListener('beforeunload', protectBrowserLeave)
  document.removeEventListener('visibilitychange', preserveRecoveryWhenHidden)
  history.disposeHistory()
  clearScheduledSave()
  clearBaselineInit()
  disposePersistence()
  stopLayoutWorker()
})

defineExpose({ pub, saveToServer, reloadFromServerAfterConflict, restoreConflictDraft, dismissConflictDraft })
</script>

<template>
  <div
    v-if="loadError"
    class="loading-overlay fixed inset-0 z-[1000] flex flex-col items-center justify-center gap-3.5 bg-background px-6 text-center text-muted-foreground"
  >
    <strong class="text-xl font-semibold text-foreground">加载族谱失败</strong>
    <span class="max-w-md text-sm text-muted-foreground">{{ loadError }}</span>
    <BaseButton variant="primary" @click="router.push({ name: 'publications' })">
      返回族谱列表
    </BaseButton>
  </div>
  <router-view v-else />

  <!-- 全屏加载遮罩 -->
  <transition name="overlay-fade">
    <div
      v-if="loading && !loadError"
      class="loading-overlay fixed inset-0 z-[1000] flex flex-col items-center justify-center bg-background/95 px-6 backdrop-blur-sm"
      aria-live="polite"
    >
      <div
        v-if="isOverlayVisible"
        class="loading-card flex w-full max-w-[400px] flex-col items-center rounded-xl border border-border bg-card px-8 py-6 text-center shadow-lg"
      >
        <div class="mb-4">
          <h3 class="loading-title m-0 mb-1.5 text-sm font-semibold text-foreground">{{ loadingStageText }}</h3>
          <p class="m-0 text-xs tracking-wider text-muted-foreground">宗族源流 · 脉络考定</p>
        </div>

        <div class="flex w-full items-center gap-3">
          <div
            class="loading-bar-track relative h-2 flex-1 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-valuenow="isDownloadIndeterminate ? undefined : Math.round(loadingProgress)"
          >
            <div
              class="loading-bar-fill h-full rounded-full bg-primary transition-[width] duration-150"
              :class="{ 'loading-bar-fill--indeterminate': isDownloadIndeterminate }"
              :style="{ width: `${loadingProgress}%` }"
            />
          </div>
          <span class="loading-bar-percent min-w-10 text-right font-mono text-xs font-semibold tabular-nums text-foreground">
            {{ loadingProgressLabel }}
          </span>
        </div>

        <div
          v-if="isLargeDataDetected"
          class="mt-4 flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-[11px] text-muted-foreground"
        >
          <span>当前族谱数据量较大，正按实际阶段装载与渲染</span>
        </div>
      </div>
    </div>
  </transition>

  <div
    v-if="conflictDraft && syncStatus !== 'conflict'"
    class="sticky top-0 z-40 flex flex-wrap items-center justify-center gap-3.5 border-b border-sky-500/25 bg-sky-500/10 px-4 py-2.5 text-xs font-medium text-sky-900 dark:text-sky-200"
    data-testid="conflict-draft-notice"
  >
    <div class="flex flex-col gap-0.5">
      <span>检测到未恢复的本地草稿：{{ conflictDraft.publication.title || '未命名族谱' }}</span>
      <small class="text-[11px] opacity-80">保存于 {{ new Date(conflictDraft.savedAt).toLocaleString() }}</small>
    </div>
    <div class="flex items-center gap-2">
      <button
        type="button"
        data-testid="restore-conflict-draft"
        class="cursor-pointer rounded-full border border-sky-600/30 bg-background px-3 py-1 text-xs font-medium text-sky-900 transition-colors hover:bg-sky-600 hover:text-white dark:text-sky-200"
        @click="restoreConflictDraft"
      >
        恢复本地草稿
      </button>
      <button
        type="button"
        class="cursor-pointer rounded-full border border-transparent bg-transparent px-3 py-1 text-xs font-medium text-sky-900 transition-colors hover:bg-sky-500/15 dark:text-sky-200"
        @click="dismissConflictDraft"
      >
        忽略
      </button>
    </div>
  </div>

  <div
    v-if="recoveryDraft && !conflictDraft && syncStatus !== 'conflict'"
    class="sticky top-0 z-40 flex flex-wrap items-center justify-center gap-3.5 border-b border-sky-500/25 bg-sky-500/10 px-4 py-2.5 text-xs font-medium text-sky-900 dark:text-sky-200"
  >
    <div class="flex flex-col gap-0.5">
      <span>检测到未保存的本地修改：{{ recoveryDraft.publication.title || '未命名族谱' }}</span>
      <small class="text-[11px] opacity-80">
        {{ recoveryDraft.message }} · {{ new Date(recoveryDraft.savedAt).toLocaleString() }}
      </small>
    </div>
    <div class="flex items-center gap-2">
      <button
        type="button"
        class="cursor-pointer rounded-full border border-sky-600/30 bg-background px-3 py-1 text-xs font-medium text-sky-900 transition-colors hover:bg-sky-600 hover:text-white dark:text-sky-200"
        @click="restoreRecoveryDraft"
      >
        恢复本地修改
      </button>
      <button
        type="button"
        class="cursor-pointer rounded-full border border-transparent bg-transparent px-3 py-1 text-xs font-medium text-sky-900 transition-colors hover:bg-sky-500/15 dark:text-sky-200"
        @click="dismissRecoveryDraft"
      >
        使用服务器版本
      </button>
    </div>
  </div>

  <PersonConflictDialog
    v-model:visible="personConflictDialogVisible"
    :conflict="personConflict"
    :isReadOnly="isReadOnly"
    @accept-server="handleAcceptServerPerson"
    @overwrite-local="handleOverwriteLocalPerson"
  />

  <div
    v-if="syncStatus === 'conflict' && personConflict"
    class="sync-conflict-banner sticky top-0 z-40 flex flex-wrap items-center justify-center gap-3.5 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs font-medium text-amber-900 dark:text-amber-200"
  >
    <div class="flex flex-col gap-0.5">
      <span>该人物的资料存在冲突，自动保存已暂停。</span>
      <small v-if="conflictDraftSaved" class="text-[11px] opacity-80">
        本地未同步副本已保留，可稍后继续处理。
      </small>
    </div>
    <button
      type="button"
      class="cursor-pointer rounded-full border border-amber-600/35 bg-background px-3 py-1 text-xs font-medium text-amber-900 transition-colors hover:bg-amber-600 hover:text-white dark:text-amber-200"
      @click="personConflictDialogVisible = true"
    >
      对比并解决人物冲突
    </button>
  </div>

  <div
    v-if="syncStatus === 'conflict' && !personConflict"
    class="sync-conflict-banner sticky top-0 z-40 flex flex-wrap items-center justify-center gap-3.5 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs font-medium text-amber-900 dark:text-amber-200"
  >
    <div class="flex flex-col gap-0.5">
      <span>{{ conflictMessage }}</span>
      <small v-if="conflictDraftSaved" class="text-[11px] opacity-80">
        本地未同步副本已保留，刷新后可作为手动恢复参考。
      </small>
    </div>
    <button
      type="button"
      class="cursor-pointer rounded-full border border-amber-600/35 bg-background px-3 py-1 text-xs font-medium text-amber-900 transition-colors hover:bg-amber-600 hover:text-white dark:text-amber-200"
      @click="reloadFromServerAfterConflict"
    >
      重新加载最新版本
    </button>
  </div>
</template>

<style scoped>
.overlay-fade-enter-active,
.overlay-fade-leave-active {
  transition: opacity var(--duration-fast) ease;
}

.overlay-fade-enter-from,
.overlay-fade-leave-to {
  opacity: 0;
  pointer-events: none;
}

.loading-bar-fill--indeterminate {
  width: 36% !important;
  animation: loading-bar-indeterminate 1.2s ease-in-out infinite;
}

@keyframes loading-bar-indeterminate {
  from {
    transform: translateX(-120%);
  }
  to {
    transform: translateX(320%);
  }
}
</style>
