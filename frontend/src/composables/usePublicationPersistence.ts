import { type Ref, ref } from 'vue'
import { asPublicationConflict, type PersonConflictPayload } from '../api/conflict'
import {
  type PublicationSaveResponse,
  patchPublication,
  updatePublication,
  updatePublicationPerson,
} from '../api/publication'
import {
  clearConflictDraft,
  type ConflictDraft,
  clearRecoveryDraft,
  type RecoveryDraft,
  saveConflictDraft,
  saveRecoveryDraft,
} from '../features/conflict/conflictDraft'
import { cloneJson, serializeTrackedState } from '../features/history/historyCore'
import {
  advanceBaselineAfterPersonSave,
  buildMetadataSignature,
  buildPersonAtomicPayload,
  computePersonStructuralSignature,
  computeStructuralSignatures,
  type PersonAtomicPlan,
  planPersonAtomicSave,
} from '../features/persistence/personAtomicSave'
import {
  buildPublicationPatch,
  computeEntitySignatures,
  type PatchBaseline,
  shouldSendFullPayload,
} from '../features/persistence/publicationPatch'
import type { SyncStatus } from '../lib/syncStatusCopy'
import type { Person, PublicationData, PublicationSettings } from '../types/family'

export interface PersonConflictState extends PersonConflictPayload {
  localPersonSnapshot: Person
  message: string
}

export type PublicationSyncStatus = SyncStatus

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
  isReadOnly?: Readonly<Ref<boolean>>
  feedback: Feedback
}

/** 旧后端/旧测试桩可能直接返回版本号数字，统一归一化成响应对象。 */
function normalizeSaveResponse(value: number | PublicationSaveResponse): PublicationSaveResponse {
  return typeof value === 'number' ? { newRevision: value } : value
}

/** 用文档里的人物行级版本初始化令牌表（仅在建立同步基线时使用）。 */
function collectPersonVersionTokens(publication: PublicationData): Map<string, number> {
  const tokens = new Map<string, number>()
  for (const [personId, person] of Object.entries(publication.people)) {
    if (typeof person.rowVersion === 'number' && Number.isFinite(person.rowVersion)) {
      tokens.set(personId, person.rowVersion)
    }
  }
  return tokens
}

export function usePublicationPersistence(options: PublicationPersistenceOptions) {
  const syncStatus = ref<PublicationSyncStatus>('saved')
  const conflictMessage = ref('')
  const conflictDraftSaved = ref(false)
  const conflictDraft = ref<ConflictDraft | null>(null)
  const personConflict = ref<PersonConflictState | null>(null)
  let personConflictBaselinePerson: Person | null = null
  // 显式覆盖只提交冲突人物的资料，其余本地改动继续留在待保存基线之外。
  let personOverwritePlan: PersonAtomicPlan | null = null
  const recoveryDraft = ref<RecoveryDraft | null>(null)
  const lastSyncedSignature = ref('')
  let serverSaveTimeout: ReturnType<typeof setTimeout> | null = null
  let saveRequestedWhileSyncing = false
  let persistenceScopeGeneration = 0
  // 上一次成功同步到服务器时的实体内容签名；有基线才能做增量同步
  let patchBaseline: PatchBaseline | null = null
  // 上一次成功同步时的族谱级元数据签名；用于判断能否走单人物原子保存
  let metadataBaseline: string | null = null
  // 服务端已确认的人物行级版本令牌。刻意与可撤销的文档状态解耦：
  // 撤销/重做会把 person.rowVersion 倒回旧值，令牌表不受影响。
  let personVersions = new Map<string, number>()
  // 上一次成功同步时每个人物的结构签名（主家庭 / 挂载点元数据），结构变化必须走原有通道
  let structuralBaseline: Map<string, string> | null = null

  function buildPersistedSignature() {
    return serializeTrackedState(options.publication, options.settings)
  }

  function hasPendingChanges() {
    if (!patchBaseline) return true
    const remainingPatch = buildPublicationPatch(
      options.publication,
      options.settings,
      patchBaseline,
      computeEntitySignatures(options.publication, options.settings),
    )
    return (
      remainingPatch.changedEntityCount > 0 ||
      buildMetadataSignature(options.publication, options.settings) !== metadataBaseline
    )
  }

  /** 以当前文档为准建立增量同步基线（加载完成、冲突解决后调用）。 */
  function captureSyncBaseline() {
    patchBaseline = computeEntitySignatures(options.publication, options.settings)
    metadataBaseline = buildMetadataSignature(options.publication, options.settings)
    personVersions = collectPersonVersionTokens(options.publication)
    structuralBaseline = computeStructuralSignatures(options.publication)
  }

  /** 丢弃基线，下一次保存提交整份文档。 */
  function clearSyncBaseline() {
    patchBaseline = null
    metadataBaseline = null
    personVersions = new Map()
    structuralBaseline = null
  }

  /**
   * 把服务端回传的行级版本写回令牌表。
   *
   * 对本次保存涉及、但服务端没回传版本的人物，直接清掉令牌：下一次会保守地走
   * 增量 Patch / 整份保存，绝不发送已知陈旧的 `expectedPersonVersion` 自找 409。
   */
  function applyServerPersonVersions(result: PublicationSaveResponse, affectedPersonIds: Iterable<string>): void {
    const returned = result.personVersions
    const returnedIds = new Set(Object.keys(returned ?? {}))
    for (const [personId, version] of Object.entries(returned ?? {})) {
      if (typeof version !== 'number' || !Number.isFinite(version)) continue
      personVersions.set(personId, version)
      const person = options.publication.people[personId]
      if (person) person.rowVersion = version
    }
    for (const personId of affectedPersonIds) {
      if (returnedIds.has(personId)) continue
      personVersions.delete(personId)
    }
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
        if (syncStatus.value !== 'conflict' && !asPublicationConflict(err)) {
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
    const revisionAtSend = options.serverRevision.value
    const signaturesAtSend = computeEntitySignatures(options.publication, options.settings)
    const patchDraft = baselineBeforeSave
      ? buildPublicationPatch(options.publication, options.settings, baselineBeforeSave, signaturesAtSend)
      : null
    const sendPatch = patchDraft !== null && !shouldSendFullPayload(patchDraft)
    const structuralAtSend = computeStructuralSignatures(options.publication)
    const retryPlan = personOverwritePlan
    personOverwritePlan = null
    // 普通保存仍由规划器判断范围；显式解决冲突时优先提交该人物，避免其他编辑迫使它走整谱 CAS。
    const atomicPlan =
      retryPlan ??
      (sendPatch
        ? planPersonAtomicSave({
            publication: options.publication,
            settings: options.settings,
            personBaseline: baselineBeforeSave,
            metadataBaseline,
            personVersions,
            structuralBaseline,
          })
        : null)
    const metadataAtSend = buildMetadataSignature(options.publication, options.settings)

    try {
      options.publication.revision = revisionAtSend ?? 0
      if (atomicPlan) {
        const saved = await updatePublicationPerson(currentPublicationId, atomicPlan.personId, atomicPlan.payload)
        // 防止路由切换（含 A->B->A 往返）后旧请求返回覆盖新加载族谱的修订号与同步状态
        if (saveScopeGen !== persistenceScopeGeneration || options.serverPublicationId.value !== currentPublicationId) {
          saveRequestedWhileSyncing = false
          return
        }
        const savedPerson = options.publication.people[atomicPlan.personId]
        const personVersion = typeof saved.personVersion === 'number' ? saved.personVersion : atomicPlan.rowVersion + 1
        if (savedPerson) {
          savedPerson.rowVersion = personVersion
        }
        // 令牌表只按服务端确认的值前移，不受撤销栈影响
        personVersions.set(atomicPlan.personId, personVersion)
        // 只有连续修订才能证明没有漏掉其他写入。跳号后仍允许独立的人物 CAS，
        // 但补丁、全量保存和草稿都必须沿用最后确认的整谱版本。
        if (revisionAtSend !== null && saved.newRevision === revisionAtSend + 1) {
          options.serverRevision.value = saved.newRevision
        }
        options.publication.revision = options.serverRevision.value ?? 0
        // 只推进已提交的人物资料；重试前或请求在途的其他编辑仍需另行保存。
        patchBaseline = advanceBaselineAfterPersonSave(
          baselineBeforeSave ?? signaturesAtSend,
          atomicPlan.personId,
          atomicPlan.personSnapshot,
          personVersion,
        )
        structuralBaseline?.set(atomicPlan.personId, computePersonStructuralSignature(atomicPlan.personSnapshot))
        lastSyncedSignature.value = retryPlan && hasPendingChanges() ? '' : signatureAtSaveStart
        options.feedback.errorMessage.value = ''
      } else {
        const saveResult = normalizeSaveResponse(
          sendPatch && patchDraft
            ? await patchPublication(currentPublicationId, {
                ...patchDraft.patch,
                revision: options.publication.revision,
              })
            : await updatePublication(currentPublicationId, options.publication, options.settings),
        )
        // 防止路由切换（含 A->B->A 往返）后旧请求返回覆盖新加载族谱的修订号与同步状态
        if (saveScopeGen !== persistenceScopeGeneration || options.serverPublicationId.value !== currentPublicationId) {
          saveRequestedWhileSyncing = false
          return
        }
        // 整份/增量保存会推进被改人物的行级版本，必须把服务端回传的令牌写回本地，
        // 否则紧接着的单人原子保存会拿旧版本号顶出 409。
        applyServerPersonVersions(
          saveResult,
          sendPatch && patchDraft ? Object.keys(patchDraft.patch.people) : Object.keys(options.publication.people),
        )
        options.serverRevision.value = saveResult.newRevision
        options.publication.revision = saveResult.newRevision
        lastSyncedSignature.value = signatureAtSaveStart
        // 服务端此刻的状态正好等于发送时的快照，基线随之前移
        patchBaseline = signaturesAtSend
        structuralBaseline = structuralAtSend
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
        const personId = conflict.personConflict?.personId
        const localPerson = personId ? options.publication.people[personId] : undefined
        personConflict.value =
          conflict.personConflict && localPerson
            ? {
                ...cloneJson(conflict.personConflict),
                localPersonSnapshot: cloneJson(localPerson),
                message: conflict.message,
              }
            : null
        personConflictBaselinePerson = atomicPlan
          ? { ...atomicPlan.personSnapshot, ...cloneJson(atomicPlan.personSnapshot) }
          : null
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

  /** 服务端快照只覆盖资料，本地的家庭与挂载结构继续保留。 */
  function mergeServerPerson(conflict: PersonConflictState, localPerson: Person): Person {
    return {
      ...cloneJson(conflict.serverPerson),
      id: conflict.personId,
      ...(localPerson.dbId !== undefined ? { dbId: localPerson.dbId } : {}),
      primaryParentFamilyId: localPerson.primaryParentFamilyId,
      isMountPoint: localPerson.isMountPoint,
      mountPointTarget: localPerson.mountPointTarget ? cloneJson(localPerson.mountPointTarget) : undefined,
      rowVersion: conflict.personVersion,
    }
  }

  function clearResolvedPersonConflictDraft() {
    const publicationId = options.serverPublicationId.value
    if (publicationId) clearConflictDraft(publicationId)
    conflictDraft.value = null
    conflictDraftSaved.value = false
  }

  function acceptServerPerson() {
    const conflict = personConflict.value
    const localPerson = conflict && options.publication.people[conflict.personId]
    if (!conflict || !localPerson || options.isReadOnly?.value) return

    clearScheduledSave()
    const person = mergeServerPerson(conflict, localPerson)
    options.publication.people[conflict.personId] = person
    personVersions.set(conflict.personId, conflict.personVersion)
    // 请求在途时仍可编辑；只确认服务端快照与发送时的结构，其他改动继续待保存。
    const syncedPerson = mergeServerPerson(conflict, personConflictBaselinePerson ?? localPerson)
    if (patchBaseline) {
      patchBaseline = advanceBaselineAfterPersonSave(
        patchBaseline,
        conflict.personId,
        syncedPerson,
        conflict.personVersion,
      )
    }
    structuralBaseline?.set(conflict.personId, computePersonStructuralSignature(syncedPerson))
    const hasUnsavedChanges = hasPendingChanges()
    lastSyncedSignature.value = hasUnsavedChanges ? '' : buildPersistedSignature()
    personConflict.value = null
    personConflictBaselinePerson = null
    conflictMessage.value = ''
    options.feedback.errorMessage.value = ''
    clearResolvedPersonConflictDraft()
    saveRequestedWhileSyncing = false
    syncStatus.value = hasUnsavedChanges ? 'pending' : 'saved'
    if (hasUnsavedChanges) {
      scheduleAutosave()
    } else if (options.serverPublicationId.value) {
      clearRecoveryDraft(options.serverPublicationId.value)
      recoveryDraft.value = null
    }
  }

  async function overwriteWithLocalPerson() {
    const conflict = personConflict.value
    const localPerson = conflict && options.publication.people[conflict.personId]
    if (!conflict || !localPerson || options.isReadOnly?.value) return

    const scopeGeneration = persistenceScopeGeneration
    const baselinePerson = personConflictBaselinePerson ?? localPerson
    const personSnapshot = { ...localPerson, ...cloneJson(localPerson) }
    for (const field of ['primaryParentFamilyId', 'isMountPoint', 'mountPointTarget'] as const) {
      // 保留发送时结构的键和值，避免把不存在的可选字段变成 undefined 签名差异。
      if (Object.hasOwn(baselinePerson, field)) Object.assign(personSnapshot, { [field]: baselinePerson[field] })
      else delete personSnapshot[field]
    }
    personVersions.set(conflict.personId, conflict.personVersion)
    personOverwritePlan = {
      personId: conflict.personId,
      rowVersion: conflict.personVersion,
      payload: buildPersonAtomicPayload(localPerson, conflict.personVersion),
      personSnapshot,
    }
    personConflict.value = null
    personConflictBaselinePerson = null
    conflictMessage.value = ''
    options.feedback.errorMessage.value = ''
    saveRequestedWhileSyncing = false
    syncStatus.value = 'pending'
    // 即便本地资料恰好等于旧基线，也要按用户选择提交，以覆盖服务端本次改动。
    lastSyncedSignature.value = ''
    if (patchBaseline && baselinePerson) {
      patchBaseline = advanceBaselineAfterPersonSave(
        patchBaseline,
        conflict.personId,
        mergeServerPerson(conflict, baselinePerson),
        conflict.personVersion,
      )
    }
    await saveToServer()
    if (scopeGeneration === persistenceScopeGeneration && !personConflict.value) {
      clearPersonConflictDraftAfterSave()
    }
  }

  function clearPersonConflictDraftAfterSave() {
    if (syncStatus.value === 'saved' || syncStatus.value === 'pending') clearResolvedPersonConflictDraft()
  }

  function resetForPublicationSwitch() {
    persistenceScopeGeneration += 1
    clearScheduledSave()
    saveRequestedWhileSyncing = false
    syncStatus.value = 'saved'
    conflictMessage.value = ''
    conflictDraftSaved.value = false
    conflictDraft.value = null
    personConflict.value = null
    personConflictBaselinePerson = null
    personOverwritePlan = null
    lastSyncedSignature.value = ''
    patchBaseline = null
    metadataBaseline = null
    personVersions = new Map()
    structuralBaseline = null
  }

  function dispose() {
    clearScheduledSave()
  }

  return {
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
    resetForPublicationSwitch,
    dispose,
  }
}
