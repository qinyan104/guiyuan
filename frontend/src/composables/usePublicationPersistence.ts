import { type Ref, ref } from 'vue'
import { asPublicationConflict } from '../api/conflict'
import { patchPublication, updatePublication, updatePublicationPerson } from '../api/publication'
import {
  type ConflictDraft,
  clearRecoveryDraft,
  type RecoveryDraft,
  saveConflictDraft,
  saveRecoveryDraft,
} from '../features/conflict/conflictDraft'
import { serializeTrackedState } from '../features/history/historyCore'
import {
  advanceBaselineAfterPersonSave,
  buildMetadataSignature,
  planPersonAtomicSave,
} from '../features/persistence/personAtomicSave'
import {
  buildPublicationPatch,
  computeEntitySignatures,
  type PatchBaseline,
  shouldSendFullPayload,
} from '../features/persistence/publicationPatch'
import type { PublicationData, PublicationSettings } from '../types/family'

export type PublicationSyncStatus = 'saved' | 'pending' | 'syncing' | 'error' | 'conflict'

type Feedback = {
  errorMessage: Ref<string>
  setError: (message: string) => void
}

interface PublicationPersistenceOptions {
  publication: PublicationData
  settings: PublicationSettings
  loading: Ref<boolean>
  serverPublicationId: Ref<number | null>
  serverRevision: Ref<number | null>
  baselineReady: Ref<boolean>
  feedback: Feedback
}

export function usePublicationPersistence(options: PublicationPersistenceOptions) {
  const syncStatus = ref<PublicationSyncStatus>('saved')
  const conflictMessage = ref('')
  const conflictDraftSaved = ref(false)
  const conflictDraft = ref<ConflictDraft | null>(null)
  const recoveryDraft = ref<RecoveryDraft | null>(null)
  const lastSyncedSignature = ref('')
  let serverSaveTimeout: ReturnType<typeof setTimeout> | null = null
  let saveRequestedWhileSyncing = false
  let persistenceScopeGeneration = 0
  // 上一次成功同步到服务器时的实体内容签名；有基线才能做增量同步
  let patchBaseline: PatchBaseline | null = null
  // 上一次成功同步时的族谱级元数据签名；用于判断能否走单人物原子保存
  let metadataBaseline: string | null = null

  function buildPersistedSignature() {
    return serializeTrackedState(options.publication, options.settings)
  }

  /** 以当前文档为准建立增量同步基线（加载完成、冲突解决后调用）。 */
  function captureSyncBaseline() {
    patchBaseline = computeEntitySignatures(options.publication)
    metadataBaseline = buildMetadataSignature(options.publication, options.settings)
  }

  /** 丢弃基线，下一次保存提交整份文档。 */
  function clearSyncBaseline() {
    patchBaseline = null
    metadataBaseline = null
  }

  function clearScheduledSave() {
    if (serverSaveTimeout) {
      clearTimeout(serverSaveTimeout)
      serverSaveTimeout = null
    }
  }

  function scheduleAutosave(delay = 3000) {
    clearScheduledSave()
    serverSaveTimeout = setTimeout(() => {
      void saveToServer().catch(err => {
        if (!asPublicationConflict(err)) {
          syncStatus.value = 'error'
          const msg = err instanceof Error && err.message ? err.message : '未知错误'
          options.feedback.setError(`自动保存失败: ${msg}`)
        }
      })
    }, delay)
  }

  function markDirty() {
    if (!options.baselineReady.value || !options.serverPublicationId.value || syncStatus.value === 'conflict') return
    if (syncStatus.value === 'syncing') {
      saveRequestedWhileSyncing = true
      return
    }
    syncStatus.value = 'pending'
    scheduleAutosave()
  }

  function saveRecoverySnapshot(message: string) {
    if (
      options.loading.value ||
      !options.serverPublicationId.value ||
      (syncStatus.value === 'saved' && options.baselineReady.value)
    ) {
      return true
    }

    const snapshot = {
      publicationId: options.serverPublicationId.value,
      serverRevision: options.serverRevision.value,
      message,
      publication: options.publication,
      settings: options.settings,
    }
    if (syncStatus.value === 'conflict') {
      const savedDraft = saveConflictDraft({ ...snapshot, message: conflictMessage.value || message })
      conflictDraftSaved.value = Boolean(savedDraft)
      conflictDraft.value = savedDraft
      return Boolean(savedDraft)
    }
    return Boolean(saveRecoveryDraft(snapshot))
  }

  async function saveToServer() {
    const currentPublicationId = options.serverPublicationId.value
    if (syncStatus.value === 'conflict' || !currentPublicationId) return
    if (syncStatus.value === 'syncing') {
      saveRequestedWhileSyncing = true
      return
    }
    const saveScopeGen = persistenceScopeGeneration

    clearScheduledSave()
    const persistedSignature = buildPersistedSignature()
    if (persistedSignature === lastSyncedSignature.value) {
      syncStatus.value = 'saved'
      return
    }

    syncStatus.value = 'syncing'
    const signatureAtSaveStart = persistedSignature
    const baselineBeforeSave = patchBaseline
    // 必须在 await 之前取快照：请求在途期间用户仍可编辑，事后取会把在途修改误当成已同步
    const signaturesAtSend = computeEntitySignatures(options.publication)
    const patchDraft = baselineBeforeSave
      ? buildPublicationPatch(options.publication, options.settings, baselineBeforeSave, signaturesAtSend)
      : null
    const sendPatch = patchDraft !== null && !shouldSendFullPayload(patchDraft)
    // 只有「恰好一个人物的资料变化」时才走单人物原子接口；其余全部回落到增量 Patch / 全量保存。
    const atomicPlan = sendPatch
      ? planPersonAtomicSave({
          publication: options.publication,
          settings: options.settings,
          personBaseline: baselineBeforeSave,
          metadataBaseline,
        })
      : null
    const metadataAtSend = buildMetadataSignature(options.publication, options.settings)

    try {
      options.publication.revision = options.serverRevision.value ?? 0
      if (atomicPlan) {
        const saved = await updatePublicationPerson(currentPublicationId, atomicPlan.personId, atomicPlan.payload)
        // 防止路由切换（含 A->B->A 往返）后旧请求返回覆盖新加载族谱的修订号与同步状态
        if (saveScopeGen !== persistenceScopeGeneration || options.serverPublicationId.value !== currentPublicationId) {
          saveRequestedWhileSyncing = false
          return
        }
        const savedPerson = options.publication.people[atomicPlan.personId]
        if (savedPerson && typeof saved.personVersion === 'number') {
          savedPerson.rowVersion = saved.personVersion
        }
        options.serverRevision.value = saved.newRevision
        options.publication.revision = saved.newRevision
        lastSyncedSignature.value = signatureAtSaveStart
        // 只推进这一个人物的基线签名：请求在途期间的其他编辑不能被当成已同步
        patchBaseline = advanceBaselineAfterPersonSave(
          signaturesAtSend,
          atomicPlan.personId,
          atomicPlan.personSnapshot,
          typeof saved.personVersion === 'number' ? saved.personVersion : atomicPlan.rowVersion + 1,
        )
        metadataBaseline = metadataAtSend
        options.feedback.errorMessage.value = ''
      } else {
        const newRevision =
          sendPatch && patchDraft
            ? await patchPublication(currentPublicationId, {
                ...patchDraft.patch,
                revision: options.publication.revision,
              })
            : await updatePublication(currentPublicationId, options.publication, options.settings)
        // 防止路由切换（含 A->B->A 往返）后旧请求返回覆盖新加载族谱的修订号与同步状态
        if (saveScopeGen !== persistenceScopeGeneration || options.serverPublicationId.value !== currentPublicationId) {
          saveRequestedWhileSyncing = false
          return
        }
        options.serverRevision.value = newRevision
        options.publication.revision = newRevision
        lastSyncedSignature.value = signatureAtSaveStart
        // 服务端此刻的状态正好等于发送时的快照，基线随之前移
        patchBaseline = signaturesAtSend
        metadataBaseline = metadataAtSend
        options.feedback.errorMessage.value = ''
      }
    } catch (err) {
      if (saveScopeGen !== persistenceScopeGeneration || options.serverPublicationId.value !== currentPublicationId) {
        saveRequestedWhileSyncing = false
        return
      }
      const conflict = asPublicationConflict(err)
      if (conflict) {
        const draftPublicationId = conflict.publicationId ?? currentPublicationId
        conflictDraftSaved.value =
          saveConflictDraft({
            publicationId: draftPublicationId,
            serverRevision: options.serverRevision.value,
            message: conflict.message,
            publication: options.publication,
            settings: options.settings,
          }) !== null
        if (conflictDraftSaved.value) {
          clearRecoveryDraft(draftPublicationId)
          recoveryDraft.value = null
        }
        syncStatus.value = 'conflict'
        conflictMessage.value = conflict.message
        options.feedback.errorMessage.value = conflict.message
        clearScheduledSave()
        throw new Error(conflict.message, { cause: err })
      }

      saveRequestedWhileSyncing = false
      syncStatus.value = 'error'
      const recoverySaved = saveRecoverySnapshot('服务器同步失败时保存的本地恢复副本')
      options.feedback.setError(
        recoverySaved ? '同步到服务器失败，本地恢复副本已保留' : '同步失败且无法保存本地副本，请立即导出 JSON 备份',
      )
      return
    }

    const hasUnsavedChanges = buildPersistedSignature() !== lastSyncedSignature.value
    if (!hasUnsavedChanges) {
      clearRecoveryDraft(currentPublicationId)
      recoveryDraft.value = null
    }
    if (saveScopeGen !== persistenceScopeGeneration || options.serverPublicationId.value !== currentPublicationId) {
      saveRequestedWhileSyncing = false
      return
    }
    if (saveRequestedWhileSyncing || hasUnsavedChanges) {
      saveRequestedWhileSyncing = false
      syncStatus.value = 'pending'
      scheduleAutosave()
    } else {
      syncStatus.value = 'saved'
    }
  }

  function resetForPublicationSwitch() {
    persistenceScopeGeneration += 1
    clearScheduledSave()
    saveRequestedWhileSyncing = false
    syncStatus.value = 'saved'
    conflictMessage.value = ''
    conflictDraftSaved.value = false
    conflictDraft.value = null
    lastSyncedSignature.value = ''
    patchBaseline = null
    metadataBaseline = null
  }

  function dispose() {
    clearScheduledSave()
  }

  return {
    syncStatus,
    conflictMessage,
    conflictDraftSaved,
    conflictDraft,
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
    resetForPublicationSwitch,
    dispose,
  }
}
