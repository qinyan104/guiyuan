<script setup lang="ts">
import { computed, inject, onMounted, ref } from 'vue'
import FeedbackStrip from './FeedbackStrip.vue'
import AppSelect from './AppSelect.vue'
import BaseEmptyState from './BaseEmptyState.vue'
import { useFeedback } from '../composables/useFeedback'
import {
  acceptBranchSyncRequest,
  getMountSource,
  listBranchSyncRequests,
  rejectBranchSyncRequest,
  submitBranchSyncRequest,
  type BranchSyncRequestItem,
  type MountSourceResult,
} from '../api/branchStewardship'
import { listPublications } from '../api/publication'
import { PUBLICATION_CONTEXT_KEY } from '../types/family'

const props = defineProps<{
  publicationId: number | null
}>()

const context = inject(PUBLICATION_CONTEXT_KEY, null)
const feedback = useFeedback()

const publications = ref<{ id: number; title: string; accessRole: string }[]>([])
const selectedMasterId = ref<number | null>(null)
const requests = ref<BranchSyncRequestItem[]>([])
const loading = ref(false)
const submitting = ref(false)
const processingId = ref<number | null>(null)
const summary = ref('')
const mode = ref<'submit' | 'review'>('submit')

// 支谱侧：反查挂载来源，避免让用户手填总谱 ID。
const mountSource = ref<MountSourceResult | null>(null)
const mountSourceError = ref('')
const mountSourceLoading = ref(false)

const isReadOnly = computed(() => context?.isReadOnly?.value !== false)
const masterOptions = computed(() => publications.value.filter(item => item.accessRole !== 'VIEWER'))
const pendingRequests = computed(() => requests.value.filter(item => item.status === 'PENDING'))

async function loadPublications() {
  loading.value = true
  try {
    publications.value = await listPublications()
  } catch (error) {
    feedback.errorMessage.value = error instanceof Error ? error.message : '加载族谱列表失败'
  } finally {
    loading.value = false
  }
}

async function loadMountSource() {
  if (!props.publicationId) return
  mountSourceLoading.value = true
  mountSourceError.value = ''
  try {
    mountSource.value = await getMountSource(props.publicationId)
  } catch (error: unknown) {
    mountSource.value = null
    const status =
      typeof error === 'object' && error !== null && 'response' in error
        ? (error as { response?: { status?: number } }).response?.status
        : undefined
    mountSourceError.value =
      status === 404
        ? '当前族谱不是任何总谱的挂载支谱，无法提交归宗同步。'
        : error instanceof Error
          ? error.message
          : '解析总谱来源失败'
  } finally {
    mountSourceLoading.value = false
  }
}

async function loadRequests() {
  if (!selectedMasterId.value) {
    requests.value = []
    return
  }
  try {
    requests.value = await listBranchSyncRequests(selectedMasterId.value)
  } catch (error) {
    feedback.errorMessage.value = error instanceof Error ? error.message : '加载同步申请失败'
  }
}

function selectMaster(value: string) {
  selectedMasterId.value = value === '' ? null : Number(value)
  void loadRequests()
}

async function handleSubmit() {
  if (!props.publicationId || !mountSource.value || submitting.value) return
  submitting.value = true
  feedback.dismiss()
  try {
    await submitBranchSyncRequest(props.publicationId, {
      masterPublicationId: mountSource.value.masterPublicationId,
      mountPersonId: mountSource.value.mountPersonId,
      summary: summary.value.trim() || undefined,
    })
    summary.value = ''
    feedback.statusMessage.value = '已提交同步申请，等待族谱所有者审核。'
    selectedMasterId.value = mountSource.value.masterPublicationId
    await loadRequests()
  } catch (error) {
    feedback.errorMessage.value = error instanceof Error ? error.message : '提交归宗同步失败'
  } finally {
    submitting.value = false
  }
}

async function handleAccept(item: BranchSyncRequestItem) {
  if (processingId.value !== null) return
  const confirmed = window.confirm(
    `将把支谱「${item.mountPersonId}」分支的修订写回本总谱，写回后不可自动撤销。确定采纳吗？`,
  )
  if (!confirmed) return
  processingId.value = item.id
  feedback.dismiss()
  try {
    await acceptBranchSyncRequest(item.masterPublicationId, item.id)
    feedback.statusMessage.value = '已采纳并写回总谱，请刷新页面查看最新数据。'
    await loadRequests()
  } catch (error) {
    feedback.errorMessage.value = error instanceof Error ? error.message : '采纳失败'
  } finally {
    processingId.value = null
  }
}

async function handleReject(item: BranchSyncRequestItem) {
  if (processingId.value !== null) return
  processingId.value = item.id
  feedback.dismiss()
  try {
    await rejectBranchSyncRequest(item.masterPublicationId, item.id)
    feedback.statusMessage.value = '已驳回该同步申请。'
    await loadRequests()
  } catch (error) {
    feedback.errorMessage.value = error instanceof Error ? error.message : '驳回失败'
  } finally {
    processingId.value = null
  }
}

function formatTime(raw: string): string {
  if (!raw) return ''
  const date = new Date(raw)
  return Number.isNaN(date.getTime()) ? raw : date.toLocaleString()
}

onMounted(async () => {
  await Promise.all([loadPublications(), loadMountSource()])
  if (mountSource.value) {
    selectedMasterId.value = mountSource.value.masterPublicationId
    await loadRequests()
  }
})
</script>

<template>
  <FeedbackStrip
    :errorMessage="feedback.errorMessage.value"
    :statusMessage="feedback.statusMessage.value"
    @dismiss="feedback.dismiss"
  />
  <section class="branch-sync-panel">
    <header class="branch-sync-panel__header">
      <div>
        <p class="branch-sync-panel__eyebrow">Branch Sync</p>
        <h4>支谱归宗同步</h4>
      </div>
      <div class="branch-sync-tabs" role="tablist">
        <button
          type="button"
          :class="{ 'is-active': mode === 'submit' }"
          :aria-selected="mode === 'submit'"
          role="tab"
          @click="mode = 'submit'"
        >
          提交修订
        </button>
        <button
          type="button"
          :class="{ 'is-active': mode === 'review' }"
          :aria-selected="mode === 'review'"
          role="tab"
          @click="mode = 'review'"
        >
          验收申请
        </button>
      </div>
    </header>

    <div v-if="mode === 'submit'" class="branch-sync-body">
      <p v-if="mountSourceLoading" class="branch-sync-hint">正在解析总谱挂载来源...</p>
      <p v-else-if="mountSourceError" class="branch-sync-hint branch-sync-hint--warn">{{ mountSourceError }}</p>
      <p v-else-if="mountSource" class="branch-sync-hint">
        当前支谱挂载在总谱「{{ mountSource.masterTitle }}」的
        <strong>{{ mountSource.mountPersonId }}</strong> 节点下。
      </p>

      <label class="branch-sync-field">
        <span>本次修订说明</span>
        <textarea
          v-model="summary"
          :disabled="!mountSource || isReadOnly"
          maxlength="500"
          placeholder="例如：补齐二房迁居记录，校订三人生卒年份"
          rows="3"
        />
      </label>

      <div class="branch-sync-actions">
        <button
          class="branch-sync-button branch-sync-button--primary"
          type="button"
          :disabled="!mountSource || isReadOnly || submitting || context?.syncStatus?.value === 'pending'"
          @click="handleSubmit"
        >
          {{ submitting ? '提交中...' : '提交归宗同步' }}
        </button>
        <span class="branch-sync-tip">提交前请先保存当前支谱修改。</span>
      </div>
    </div>

    <div v-else class="branch-sync-body">
      <label class="branch-sync-field">
        <span>选择要验收的总谱</span>
        <AppSelect
          :modelValue="selectedMasterId === null ? '' : String(selectedMasterId)"
          :options="[{ value: '', label: '请选择族谱' }, ...masterOptions.map(pub => ({ value: String(pub.id), label: pub.title }))]"
          :disabled="loading"
          aria-label="选择要验收的总谱"
          class="branch-sync-select"
          @change="selectMaster"
        />
      </label>

      <p v-if="!selectedMasterId" class="branch-sync-hint">选择总谱后查看支谱提交的归宗申请。</p>
      <BaseEmptyState v-else-if="!requests.length" size="sm" title="暂无同步申请。" />

      <ul v-else class="branch-sync-list">
        <li v-for="item in requests" :key="item.id" class="branch-sync-item">
          <div class="branch-sync-item__main">
            <div class="branch-sync-item__title">
              支谱 #{{ item.branchPublicationId }} · 挂载节点 {{ item.mountPersonId }}
              <span class="branch-sync-status" :class="`branch-sync-status--${item.status.toLowerCase()}`">
                {{ item.status === 'PENDING' ? '待验收' : item.status === 'ACCEPTED' ? '已采纳' : '已驳回' }}
              </span>
            </div>
            <p class="branch-sync-item__summary">{{ item.summary || '未填写修订说明' }}</p>
            <p class="branch-sync-item__meta">
              申请修订 r{{ item.targetRevision }} · {{ formatTime(item.createdAt) }}
            </p>
          </div>
          <div v-if="item.status === 'PENDING'" class="branch-sync-item__actions">
            <button
              class="branch-sync-button"
              type="button"
              :disabled="processingId !== null || isReadOnly"
              @click="handleReject(item)"
            >
              驳回
            </button>
            <button
              class="branch-sync-button branch-sync-button--primary"
              type="button"
              :disabled="processingId !== null || isReadOnly"
              @click="handleAccept(item)"
            >
              {{ processingId === item.id ? '处理中...' : '采纳并写回' }}
            </button>
          </div>
        </li>
      </ul>

      <p v-if="pendingRequests.length" class="branch-sync-tip">
        采纳会把该支谱分支的修订写入总谱，请先确认支谱内容已经校对。
      </p>
    </div>
  </section>
</template>

<style scoped>
.branch-sync-panel {
  margin-top: 16px;
  padding: 14px;
  border: 1px solid var(--color-card-stroke);
  border-radius: var(--radius-md);
  background: var(--color-card-fill);
}

.branch-sync-panel__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.branch-sync-panel__eyebrow {
  margin: 0 0 2px;
  color: var(--color-accent);
  font-size: var(--text-caption-10);
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.branch-sync-panel__header h4 {
  margin: 0;
  font-size: var(--text-copy-14);
  font-weight: 600;
}

.branch-sync-tabs {
  display: flex;
  gap: 4px;
  padding: 2px;
  border-radius: var(--radius-md);
  background: var(--color-neutral-3);
}

.branch-sync-tabs button {
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-neutral-7);
  cursor: pointer;
  font-size: var(--text-label-12);
  padding: 4px 10px;
}

.branch-sync-tabs button.is-active {
  background: var(--color-card-fill);
  color: var(--color-neutral-10);
  font-weight: 600;
}

.branch-sync-body {
  margin-top: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.branch-sync-hint {
  margin: 0;
  color: var(--color-neutral-7);
  font-size: var(--text-label-12);
  line-height: 1.6;
}

.branch-sync-hint--warn {
  color: var(--color-accent);
}

.branch-sync-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--text-label-12);
  color: var(--color-neutral-7);
}

.branch-sync-field textarea {
  width: 100%;
  border: 1px solid var(--color-card-stroke);
  border-radius: var(--radius-md);
  background: var(--color-neutral-1);
  color: var(--color-neutral-9);
  font: inherit;
  font-size: var(--text-copy-13);
  padding: 8px 10px;
  resize: vertical;
}

.branch-sync-select {
  width: 100%;
}

.branch-sync-actions,
.branch-sync-item__actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.branch-sync-button {
  border: 1px solid var(--color-card-stroke);
  border-radius: var(--radius-md);
  background: var(--color-neutral-1);
  color: var(--color-neutral-9);
  cursor: pointer;
  font-size: var(--text-label-12);
  font-weight: 600;
  padding: 8px 12px;
}

.branch-sync-button--primary {
  border-color: var(--color-accent);
  background: var(--color-accent);
  color: var(--color-text-on-accent);
}

.branch-sync-button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.branch-sync-tip {
  color: var(--color-neutral-6);
  font-size: 11px;
}

.branch-sync-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.branch-sync-item {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 10px;
  border: 1px solid var(--color-card-stroke);
  border-radius: var(--radius-md);
  flex-wrap: wrap;
}

.branch-sync-item__main {
  min-width: 0;
  flex: 1;
}

.branch-sync-item__title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--text-label-12);
  font-weight: 600;
  flex-wrap: wrap;
}

.branch-sync-status {
  border-radius: 999px;
  font-size: var(--text-caption-10);
  padding: 2px 8px;
}

.branch-sync-status--pending {
  background: var(--color-warning-bg);
  color: var(--color-warning-text);
}

.branch-sync-status--accepted {
  background: var(--color-success-bg);
  color: var(--color-success-text);
}

.branch-sync-status--rejected {
  background: var(--color-error-bg);
  color: var(--color-error-text);
}

.branch-sync-item__summary {
  margin: 6px 0 0;
  color: var(--color-neutral-8);
  font-size: var(--text-label-12);
  line-height: 1.6;
}

.branch-sync-item__meta {
  margin: 4px 0 0;
  color: var(--color-neutral-6);
  font-size: 11px;
}
</style>
