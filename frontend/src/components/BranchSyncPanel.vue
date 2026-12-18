<script setup lang="ts">
import { computed, inject, onMounted, ref } from 'vue'
import FeedbackStrip from './FeedbackStrip.vue'
import AppSelect from './AppSelect.vue'
import BaseButton from './BaseButton.vue'
import BaseEmptyState from './BaseEmptyState.vue'
import BaseTag from './BaseTag.vue'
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

async function handleAccept(item: BranchSyncRequestItem, force = false) {
  if (processingId.value !== null) return
  const message = force
    ? `将忽略分房基线，直接以支谱资料覆盖总谱对应人物（含覆盖总谱修改），不可自动撤销。请确认已人工核对差异，确定强制覆盖吗？`
    : `将把支谱「${item.mountPersonId}」分支的修订写回本总谱，写回后不可自动撤销。确定采纳吗？`
  const confirmed = window.confirm(message)
  if (!confirmed) return
  processingId.value = item.id
  feedback.dismiss()
  try {
    await acceptBranchSyncRequest(item.masterPublicationId, item.id, force)
    feedback.statusMessage.value = force
      ? '已强制以支谱覆盖总谱，请刷新页面查看最新数据。'
      : '已采纳并写回总谱，请刷新页面查看最新数据。'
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

function syncStatusVariant(status: string): 'success' | 'warning' | 'error' {
  if (status === 'PENDING') return 'warning'
  if (status === 'ACCEPTED') return 'success'
  return 'error'
}
</script>

<template>
  <FeedbackStrip
    :errorMessage="feedback.errorMessage.value"
    :statusMessage="feedback.statusMessage.value"
    @dismiss="feedback.dismiss"
  />

  <section class="mt-2 rounded-xl border border-border bg-muted/30 p-4">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <h4 class="m-0 text-xs font-semibold text-foreground">支谱归宗同步</h4>
      <div class="inline-flex gap-1 rounded-full bg-muted p-0.5" role="tablist">
        <button
          type="button"
          class="cursor-pointer rounded-full border-0 px-3 py-1 text-xs transition-colors"
          :class="
            mode === 'submit'
              ? 'bg-background font-semibold text-foreground shadow-xs'
              : 'bg-transparent font-medium text-muted-foreground hover:text-foreground'
          "
          :aria-selected="mode === 'submit'"
          role="tab"
          @click="mode = 'submit'"
        >
          提交修订
        </button>
        <button
          type="button"
          class="cursor-pointer rounded-full border-0 px-3 py-1 text-xs transition-colors"
          :class="
            mode === 'review'
              ? 'bg-background font-semibold text-foreground shadow-xs'
              : 'bg-transparent font-medium text-muted-foreground hover:text-foreground'
          "
          :aria-selected="mode === 'review'"
          role="tab"
          @click="mode = 'review'"
        >
          验收申请
        </button>
      </div>
    </header>

    <div v-if="mode === 'submit'" class="mt-3 flex flex-col gap-3">
      <p v-if="mountSourceLoading" class="m-0 text-xs text-muted-foreground">正在解析总谱挂载来源...</p>
      <p v-else-if="mountSourceError" class="m-0 text-xs text-amber-700 dark:text-amber-300">
        {{ mountSourceError }}
      </p>
      <p v-else-if="mountSource" class="m-0 text-xs leading-relaxed text-muted-foreground">
        当前支谱挂载在总谱「{{ mountSource.masterTitle }}」的
        <strong class="font-semibold text-foreground">{{ mountSource.mountPersonId }}</strong> 节点下。
      </p>

      <label class="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
        <span>本次修订说明</span>
        <textarea
          v-model="summary"
          data-plain
          :disabled="!mountSource || isReadOnly"
          maxlength="500"
          placeholder="例如：补齐二房迁居记录，校订三人生卒年份"
          rows="3"
          class="w-full resize-y rounded-xl border border-transparent bg-background px-3 py-2 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-ring disabled:opacity-50"
        />
      </label>

      <div class="flex flex-wrap items-center gap-2.5">
        <BaseButton
          variant="primary"
          size="sm"
          :disabled="!mountSource || isReadOnly || submitting || context?.syncStatus?.value === 'pending'"
          @click="handleSubmit"
        >
          {{ submitting ? '提交中...' : '提交归宗同步' }}
        </BaseButton>
        <span class="text-[11px] text-muted-foreground">提交前请先保存当前支谱修改。</span>
      </div>
    </div>

    <div v-else class="mt-3 flex flex-col gap-3">
      <label class="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
        <span>选择要验收的总谱</span>
        <AppSelect
          :modelValue="selectedMasterId === null ? '' : String(selectedMasterId)"
          :options="[{ value: '', label: '请选择族谱' }, ...masterOptions.map(pub => ({ value: String(pub.id), label: pub.title }))]"
          :disabled="loading"
          aria-label="选择要验收的总谱"
          class="w-full"
          @change="selectMaster"
        />
      </label>

      <p v-if="!selectedMasterId" class="m-0 text-xs text-muted-foreground">
        选择总谱后查看支谱提交的归宗申请。
      </p>
      <BaseEmptyState v-else-if="!requests.length" size="sm" title="暂无同步申请。" />

      <ul v-else class="m-0 flex list-none flex-col gap-2 p-0">
        <li
          v-for="item in requests"
          :key="item.id"
          class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3"
        >
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2 text-xs font-semibold text-foreground">
              <span>支谱 #{{ item.branchPublicationId }} · 挂载节点 {{ item.mountPersonId }}</span>
              <BaseTag pill size="sm" :variant="syncStatusVariant(item.status)">
                {{ item.status === 'PENDING' ? '待验收' : item.status === 'ACCEPTED' ? '已采纳' : '已驳回' }}
              </BaseTag>
            </div>
            <p class="m-0 mt-1 text-xs text-muted-foreground">{{ item.summary || '未填写修订说明' }}</p>
            <p class="m-0 mt-1 text-[11px] text-muted-foreground">
              申请修订 r{{ item.targetRevision }} · {{ formatTime(item.createdAt) }}
            </p>
          </div>
          <div v-if="item.status === 'PENDING'" class="flex items-center gap-2">
            <BaseButton
              size="sm"
              variant="secondary"
              :disabled="processingId !== null || isReadOnly"
              @click="handleReject(item)"
            >
              驳回
            </BaseButton>
            <BaseButton
              size="sm"
              variant="danger"
              :disabled="processingId !== null || isReadOnly"
              @click="handleAccept(item, true)"
            >
              强制覆盖
            </BaseButton>
            <BaseButton
              size="sm"
              variant="primary"
              :disabled="processingId !== null || isReadOnly"
              @click="handleAccept(item)"
            >
              {{ processingId === item.id ? '处理中...' : '采纳并写回' }}
            </BaseButton>
          </div>
        </li>
      </ul>

      <p v-if="pendingRequests.length" class="m-0 text-[11px] text-muted-foreground">
        采纳会把该支谱分支的修订写入总谱，请先确认支谱内容已经校对。
      </p>
    </div>
  </section>
</template>
