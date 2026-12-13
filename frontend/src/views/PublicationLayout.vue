<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import { getPublication, listPublications } from '../api/publication'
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
import { layoutPublication } from '../lib/layout'
import BaseButton from '../components/BaseButton.vue'

const route = useRoute()
const router = useRouter()
const publicationId = computed(() => Number(route.params.id))

const loading = ref(true)
const loadError = ref('')
const serverPublicationId = ref<number | null>(null)
const serverRevision = ref<number | null>(null)
const baselineReady = ref(false)
// 详情接口不返回角色，角色从族谱列表接口补齐；未知时按最保守的只读处理。
const currentAccessRole = ref<PublicationAccessRole | null>(null)
const isReadOnly = computed(() => currentAccessRole.value === null || currentAccessRole.value === 'VIEWER')

// Viewport state to persist camera across views
const viewportPan = ref({ x: 0, y: 0 })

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
let activeLayoutWorker: Worker | null = null

function stopLayoutWorker() {
  activeLayoutWorker?.terminate()
  activeLayoutWorker = null
}

function calculateLayoutInWorker(
  publication: PublicationData,
  settings: PublicationSettings,
): Promise<ReturnType<typeof layoutPublication>> {
  if (typeof Worker === 'undefined') return Promise.resolve(layoutPublication(publication, settings))

  stopLayoutWorker()
  const worker = new Worker(new URL('../workers/publicationLayout.worker.ts', import.meta.url), { type: 'module' })
  activeLayoutWorker = worker

  return new Promise(resolve => {
    worker.onmessage = (event: MessageEvent<ReturnType<typeof layoutPublication>>) => {
      worker.terminate()
      if (activeLayoutWorker === worker) activeLayoutWorker = null
      resolve(event.data)
    }
    worker.onerror = () => {
      worker.terminate()
      if (activeLayoutWorker === worker) activeLayoutWorker = null
      resolve(layoutPublication(publication, settings))
    }
    worker.postMessage({ publication, settings })
  })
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
) {
  clearBaselineInit()
  // ponytail: keep the O(n) JSON snapshot out of the opening critical path.
  const initialize = async () => {
    baselineInitTimeout = null
    baselineInitIdleCallback = null
    if (myGeneration !== loadGeneration || loading.value) return
    markOpenPerformance('background-init-start')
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
    markOpenPerformance('background-init-end')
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

function markOpenPerformance(stage: string) {
  if (import.meta.env.DEV && typeof performance !== 'undefined') {
    performance.mark(`${OPEN_PERF_MARK_PREFIX}${stage}`)
  }
}

// 加载进度的计算和阶段文案由 usePublicationLoading 统一维护。
let loadGeneration = 0
let loadAbortController: AbortController | null = null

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
  markOpenPerformance('load-start')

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
    markOpenPerformance('response-received')

    loadingProgress.value = 70
    loadingStageText.value = '族谱数据接收完成，正在装载人物与家庭...'
    pub.beginLayoutCalculation()
    applyPublicationSnapshot(result.publication, result.settings)
    markOpenPerformance('snapshot-applied')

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
    markOpenPerformance('snapshot-render-start')
    await paintLoadingStage(isOverlayVisible)
    markOpenPerformance('snapshot-render-end')

    markOpenPerformance('layout-start')
    const calculatedLayout = await calculateLayoutInWorker(result.publication, {
      ...defaultSettings,
      ...result.settings,
    })
    if (myGeneration !== loadGeneration) return
    pub.applyCalculatedLayout(calculatedLayout)
    markOpenPerformance('layout-ready')

    const displayedPeople = calculatedLayout.displayedPeople
    loadingProgress.value = 94
    loadingStageText.value = `谱图计算完成，正在渲染 ${displayedPeople} 张人物卡片...`
    markOpenPerformance('layout-render-start')
    await paintLoadingStage(isOverlayVisible)
    markOpenPerformance('layout-render-end')

    loadingProgress.value = 100
    loadingStageText.value = '族谱首屏已就绪'
    initializeLargeStateAfterPaint(myGeneration, result.publication, { ...defaultSettings, ...result.settings })
    if (myGeneration !== loadGeneration) return
    isOverlayVisible.value = false
    loading.value = false
    markOpenPerformance('first-screen-ready')
  } catch (err: unknown) {
    // Don't show error for stale requests
    if (myGeneration !== loadGeneration) return
    isOverlayVisible.value = false
    loading.value = false
    markOpenPerformance('load-error')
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
  <div v-if="loadError" class="loading-overlay loading-overlay--error">
    <strong>加载族谱失败</strong>
    <span>{{ loadError }}</span>
    <BaseButton
      variant="primary"
      @click="router.push({ name: 'publications' })"
    >
      返回族谱列表
    </BaseButton>
  </div>
  <router-view v-else />

  <!-- 灵动全屏加载遮罩 (使用 Vue transition 实现离开时优雅淡出，不阻断路由挂载) -->
  <transition name="overlay-fade">
    <div
      v-if="loading && !loadError"
      class="loading-overlay"
      :class="{ 'loading-overlay--quiet': !isOverlayVisible }"
      aria-live="polite"
    >
      <div v-if="isOverlayVisible" class="loading-card panel-glass">
        <!-- 动态阶段文案 -->
        <div class="loading-info">
          <h3 class="loading-title">{{ loadingStageText }}</h3>
          <p class="loading-subtitle">宗族源流 · 脉络考定</p>
        </div>

        <!-- 灵动进度条 (Lively Fluid Progress Bar) -->
        <div class="loading-bar-wrapper">
          <div
            class="loading-bar-track"
            role="progressbar"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-valuenow="isDownloadIndeterminate ? undefined : Math.round(loadingProgress)"
          >
            <div
              class="loading-bar-fill"
              :class="{ 'loading-bar-fill--indeterminate': isDownloadIndeterminate }"
              :style="{ width: `${loadingProgress}%` }"
            >
              <!-- 永不停歇的水波流光 (Continuous Liquid Stream) -->
              <div class="loading-bar-liquid"></div>
              <!-- 前端脉动水滴光晕 (Leading Head Droplet) -->
              <div class="loading-bar-head"></div>
            </div>
          </div>
          <span class="loading-bar-percent">{{ loadingProgressLabel }}</span>
        </div>

        <div v-if="isLargeDataDetected" class="loading-tip">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" /></svg>
          <span>当前族谱数据量较大，正按实际阶段装载与渲染</span>
        </div>
      </div>
    </div>
  </transition>
  <div v-if="conflictDraft && syncStatus !== 'conflict'" class="conflict-draft-notice" data-testid="conflict-draft-notice">
    <div class="conflict-draft-notice__text">
      <span>检测到未恢复的本地草稿：{{ conflictDraft.publication.title || '未命名族谱' }}</span>
      <small>保存于 {{ new Date(conflictDraft.savedAt).toLocaleString() }}</small>
    </div>
    <div class="conflict-draft-notice__actions">
      <button type="button" data-testid="restore-conflict-draft" @click="restoreConflictDraft">恢复本地草稿</button>
      <button type="button" class="ghost" @click="dismissConflictDraft">忽略</button>
    </div>
  </div>
  <div v-if="recoveryDraft && !conflictDraft && syncStatus !== 'conflict'" class="conflict-draft-notice">
    <div class="conflict-draft-notice__text">
      <span>检测到未保存的本地修改：{{ recoveryDraft.publication.title || '未命名族谱' }}</span>
      <small>{{ recoveryDraft.message }} · {{ new Date(recoveryDraft.savedAt).toLocaleString() }}</small>
    </div>
    <div class="conflict-draft-notice__actions">
      <button type="button" @click="restoreRecoveryDraft">恢复本地修改</button>
      <button type="button" class="ghost" @click="dismissRecoveryDraft">使用服务器版本</button>
    </div>
  </div>
  <PersonConflictDialog
    v-model:visible="personConflictDialogVisible"
    :conflict="personConflict"
    :isReadOnly="isReadOnly"
    @accept-server="handleAcceptServerPerson"
    @overwrite-local="handleOverwriteLocalPerson"
  />
  <div v-if="syncStatus === 'conflict' && personConflict" class="sync-conflict-banner">
    <div class="sync-conflict-banner__text">
      <span>该人物的资料存在冲突，自动保存已暂停。</span>
      <small v-if="conflictDraftSaved">本地未同步副本已保留，可稍后继续处理。</small>
    </div>
    <button type="button" @click="personConflictDialogVisible = true">对比并解决人物冲突</button>
  </div>
  <div v-if="syncStatus === 'conflict' && !personConflict" class="sync-conflict-banner">
    <div class="sync-conflict-banner__text">
      <span>{{ conflictMessage }}</span>
      <small v-if="conflictDraftSaved">本地未同步副本已保留，刷新后可作为手动恢复参考。</small>
    </div>
    <button type="button" @click="reloadFromServerAfterConflict">重新加载最新版本</button>
  </div>
</template>

<style scoped>
.loading-overlay {
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: var(--bg-shell, var(--color-neutral-1));
  z-index: var(--z-modal);
  color: var(--text-soft, var(--color-neutral-6));
}

.overlay-fade-enter-active,
.overlay-fade-leave-active {
  transition: opacity var(--duration-fast) ease;
}

.overlay-fade-enter-from,
.overlay-fade-leave-to {
  opacity: 0;
  pointer-events: none;
}

.loading-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 24px 32px;
  background: var(--bg-paper, var(--color-neutral-1));
  border: 1px solid var(--border-color, rgba(122, 95, 65, 0.16));
  border-radius: var(--radius-xl);
  box-shadow: 0 14px 36px rgba(70, 48, 24, 0.12), 0 2px 8px rgba(0, 0, 0, 0.04);
  min-width: 300px;
  max-width: 420px;
  width: 90%;
  text-align: center;
  position: relative;
  backdrop-filter: blur(14px);
}

/* 阶段文本 */
.loading-info {
  margin-bottom: 16px;
}

.loading-title {
  font-family: var(--font-serif);
  font-size: 15.5px;
  font-weight: 600;
  color: var(--text-main, var(--color-neutral-9));
  margin: 0 0 6px;
  letter-spacing: 0.03em;
  transition: all var(--duration-normal) ease;
}

.loading-subtitle {
  font-size: 12px;
  color: var(--text-soft, var(--color-neutral-6));
  margin: 0;
  letter-spacing: 0.1em;
}

/* 灵动进度条 (Lively Progress Bar) */
.loading-bar-wrapper {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 12px;
}

.loading-bar-track {
  flex: 1;
  height: 7px;
  background: var(--line-soft, rgba(122, 95, 65, 0.12));
  border-radius: 999px;
  overflow: hidden;
  position: relative;
  box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.06);
}

.loading-bar-fill {
  height: 100%;
  background: linear-gradient(90deg, var(--color-accent-deep), var(--color-accent), var(--color-accent-light));
  border-radius: 999px;
  transition: width var(--duration-fast) cubic-bezier(0.2, 0.8, 0.4, 1);
  position: relative;
  overflow: visible;
}

.loading-bar-fill--indeterminate {
  width: 36% !important;
  animation: loading-bar-indeterminate 1.2s ease-in-out infinite;
}

@keyframes loading-bar-indeterminate {
  from { transform: translateX(-120%); }
  to { transform: translateX(320%); }
}

/* 永不停歇的水波流光 (Continuous Liquid Stream) */
.loading-bar-liquid {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    90deg,
    transparent 0%,
    rgba(255, 255, 255, 0.4) 45%,
    rgba(255, 255, 255, 0.85) 50%,
    rgba(255, 255, 255, 0.4) 55%,
    transparent 100%
  );
  background-size: 200% 100%;
  animation: liquid-sweep 1.6s infinite linear;
}

@keyframes liquid-sweep {
  0% { transform: translateX(-100%); }
  100% { transform: translateX(100%); }
}

/* 前端脉动水滴光晕 (Leading Head Droplet) */
.loading-bar-head {
  position: absolute;
  right: -3px;
  top: 50%;
  transform: translateY(-50%);
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--color-neutral-1);
  box-shadow: 0 0 8px var(--color-accent), 0 0 12px rgba(255, 255, 255, 0.8);
  animation: head-pulse 1.2s infinite alternate ease-in-out;
}

@keyframes head-pulse {
  0% { transform: translateY(-50%) scale(0.85); opacity: 0.7; }
  100% { transform: translateY(-50%) scale(1.25); opacity: 1; }
}

.loading-bar-percent {
  font-size: 12.5px;
  font-family: monospace;
  font-weight: 700;
  color: var(--text-main, var(--color-neutral-9));
  min-width: 36px;
  text-align: right;
  letter-spacing: 0.02em;
}

.loading-tip {
  margin-top: 16px;
  padding: 6px 12px;
  border-radius: var(--radius-md);
  background: rgba(198, 60, 46, 0.08);
  color: var(--color-accent);
  font-size: 11.5px;
  display: flex;
  align-items: center;
  gap: 6px;
  animation: tip-fade-in var(--duration-slow) ease-out;
}

@keyframes ring-rotate-clockwise {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

@keyframes tip-fade-in {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}

.loading-overlay--error {
  background: var(--color-neutral-1);
  text-align: center;
  gap: 14px;
}

.loading-overlay--error strong {
  color: var(--color-neutral-10);
  font-family: var(--font-serif);
  font-size: var(--text-title-24);
  font-weight: 500;
}

.sync-conflict-banner {
  position: sticky;
  top: 0;
  z-index: var(--z-popover);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 10.5px 14px;
  background: var(--color-warning-bg);
  border-bottom: 1px solid var(--color-warning-border);
  color: var(--color-warning-text);
  font-weight: 500;
}

.conflict-draft-notice {
  position: sticky;
  top: 0;
  z-index: var(--z-popover);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 10.5px 14px;
  background: var(--color-info-muted);
  border-bottom: 1px solid var(--color-info);
  color: var(--color-info);
  font-weight: 500;
}

.conflict-draft-notice__text {
  display: flex;
  flex-direction: column;
  gap: 2.8px;
}

.conflict-draft-notice__text small {
  color: var(--color-info);
  font-size: 10.92px;
  font-weight: 500;
}

.conflict-draft-notice__actions {
  display: flex;
  gap: 8px;
}

.conflict-draft-notice button {
  padding: 3.5px 10.5px;
  border: 1px solid var(--color-info);
  border-radius: var(--radius-sm);
  background: var(--color-neutral-1);
  color: var(--color-info);
  cursor: pointer;
  font-weight: 500;
}

.conflict-draft-notice button:hover {
  background: var(--color-info);
  color: var(--color-text-on-accent);
}

.conflict-draft-notice button.ghost {
  border-color: var(--color-info-muted);
  color: var(--color-info);
}

.sync-conflict-banner__text {
  display: flex;
  flex-direction: column;
  gap: 2.8px;
}

.sync-conflict-banner__text small {
  color: var(--color-warning-text);
  font-size: 10.92px;
  font-weight: 500;
}

.sync-conflict-banner button {
  padding: 3.5px 10.5px;
  border: 1px solid var(--color-warning-border);
  border-radius: var(--radius-sm);
  background: var(--color-neutral-1);
  color: var(--color-warning-text);
  cursor: pointer;
  font-weight: 500;
}

.sync-conflict-banner button:hover {
  background: var(--color-warning);
  color: var(--color-text-on-accent);
}
</style>
