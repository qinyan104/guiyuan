<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowLeft, ArrowRight, Check, ChevronDown, ExternalLink, Loader2, RefreshCw, X } from 'lucide-vue-next'
import { listReviews, approveReview, rejectReview, batchReview, type ReviewItem } from '../api/review'
import { getUserErrorMessage } from '../api/http'
import BaseDialog from '../components/BaseDialog.vue'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import FeedbackStrip from '../components/FeedbackStrip.vue'
import PoeticHeader from '../components/PoeticHeader.vue'
import BaseTag from '../components/BaseTag.vue'
import BaseEmptyState from '../components/BaseEmptyState.vue'
import BaseButton from '../components/BaseButton.vue'
import { usePublicationShell } from '../composables/usePublicationShell'
import { useToast } from '../composables/useToast'
import { Textarea } from '@/components/ui/textarea'

const props = defineProps<{ pubId: number }>()
const router = useRouter()
const inPublicationShell = Boolean(usePublicationShell())
const { showToast } = useToast()

const reviews = ref<ReviewItem[]>([])
const loading = ref(true)
const processing = ref(false)
const errorMessage = ref('')
const activeTab = ref<'pending' | 'all' | 'approved' | 'rejected'>('pending')
const expandedId = ref<number | null>(null)

const showApproveConfirm = ref(false)
const approveTargetId = ref<number | null>(null)

const showRejectDialog = ref(false)
const rejectTargetId = ref<number | null>(null)
const rejectReason = ref('')

const showBatchApproveConfirm = ref(false)
const showBatchRejectDialog = ref(false)
const batchRejectReason = ref('批量拒绝')

const selectedIds = ref<Set<number>>(new Set())

const pendingReviews = computed(() => reviews.value.filter(r => r.status === 'pending'))
const isAllPendingSelected = computed(
  () => pendingReviews.value.length > 0 && pendingReviews.value.every(r => selectedIds.value.has(r.id)),
)

let reviewLoadGeneration = 0

async function loadReviews() {
  const myGeneration = ++reviewLoadGeneration
  loading.value = true
  errorMessage.value = ''
  try {
    const statusParam = activeTab.value === 'all' ? undefined : activeTab.value
    const items = await listReviews(props.pubId, statusParam)
    if (myGeneration !== reviewLoadGeneration) return
    reviews.value = items
  } catch (err) {
    if (myGeneration !== reviewLoadGeneration) return
    reviews.value = []
    errorMessage.value = `加载审批列表失败：${getUserErrorMessage(err, '未知错误')}`
  } finally {
    if (myGeneration === reviewLoadGeneration) {
      loading.value = false
    }
  }
}

onMounted(loadReviews)

watch([activeTab, () => props.pubId], () => {
  expandedId.value = null
  selectedIds.value = new Set()
  loadReviews()
})

function toggleExpand(id: number) {
  expandedId.value = expandedId.value === id ? null : id
}

function requestApprove(id: number) {
  approveTargetId.value = id
  showApproveConfirm.value = true
}

function requestReject(id: number) {
  rejectTargetId.value = id
  rejectReason.value = ''
  showRejectDialog.value = true
}

async function confirmApprove() {
  if (approveTargetId.value === null || processing.value) return
  processing.value = true
  try {
    errorMessage.value = ''
    await approveReview(props.pubId, approveTargetId.value)
    showApproveConfirm.value = false
    approveTargetId.value = null
    showToast('已通过该条修改申请', 'success')
    await loadReviews()
  } catch (err) {
    errorMessage.value = `审批通过失败：${getUserErrorMessage(err, '未知错误')}`
  } finally {
    processing.value = false
  }
}

async function confirmReject() {
  if (rejectTargetId.value === null || !rejectReason.value.trim() || processing.value) return
  processing.value = true
  try {
    errorMessage.value = ''
    await rejectReview(props.pubId, rejectTargetId.value, rejectReason.value.trim())
    showRejectDialog.value = false
    rejectTargetId.value = null
    rejectReason.value = ''
    showToast('已拒绝该条修改申请', 'success')
    await loadReviews()
  } catch (err) {
    errorMessage.value = `拒绝操作失败：${getUserErrorMessage(err, '未知错误')}`
  } finally {
    processing.value = false
  }
}

function toggleSelect(id: number) {
  const next = new Set(selectedIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selectedIds.value = next
}

function toggleSelectAll() {
  if (isAllPendingSelected.value) {
    selectedIds.value = new Set()
  } else {
    selectedIds.value = new Set(pendingReviews.value.map(r => r.id))
  }
}

function openBatchRejectDialog() {
  batchRejectReason.value = '批量拒绝'
  showBatchRejectDialog.value = true
}

async function executeBatch(action: 'approve' | 'reject', reason?: string) {
  const ids = Array.from(selectedIds.value)
  if (ids.length === 0 || processing.value) return
  processing.value = true
  try {
    errorMessage.value = ''
    await batchReview(props.pubId, ids, action, action === 'reject' ? reason?.trim() || '批量拒绝' : undefined)
    showBatchApproveConfirm.value = false
    showBatchRejectDialog.value = false
    selectedIds.value = new Set()
    showToast(action === 'approve' ? `已批量通过 ${ids.length} 条申请` : `已批量拒绝 ${ids.length} 条申请`, 'success')
    await loadReviews()
  } catch (err) {
    errorMessage.value = `批量操作失败：${getUserErrorMessage(err, '未知错误')}`
  } finally {
    processing.value = false
  }
}

function statusLabel(s: string) {
  if (s === 'all') return '全部'
  if (s === 'pending') return '待审批'
  if (s === 'approved') return '已通过'
  if (s === 'rejected') return '已拒绝'
  return s
}

function statusVariant(s: string): 'warning' | 'success' | 'error' | 'neutral' {
  if (s === 'pending') return 'warning'
  if (s === 'approved') return 'success'
  if (s === 'rejected') return 'error'
  return 'neutral'
}

function fieldLabel(f: string) {
  const map: Record<string, string> = {
    name: '姓名',
    gender: '性别',
    birth: '出生',
    death: '逝世',
    birthYear: '出生年份',
    deathYear: '逝世年份',
    birthCalendar: '出生历法',
    deathCalendar: '逝世历法',
    age: '年龄 / 享年',
    titleName: '字号 / 尊称',
    clan: '堂号 / 房支',
    deceased: '在世状态',
    note: '生平注记',
    avatar: '头像',
    photoId: '照片',
  }
  return map[f] || f
}

function formatTime(t: string | null) {
  if (!t) return ''
  const d = new Date(t)
  return d.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}
</script>

<template>
  <div class="flex flex-col gap-5 pb-12 text-foreground">
    <PoeticHeader
      title="审批中心"
      subtitle="审核族人提交的人物资料修订申请，通过后立即同步写入族谱"
      :badge="!loading ? `${reviews.length} 条` : undefined"
    >
      <template #extra>
        <BaseButton variant="secondary" size="sm" :disabled="loading" @click="loadReviews">
          <RefreshCw class="size-3.5" :class="{ 'animate-spin': loading }" />
          <span>刷新</span>
        </BaseButton>
        <template v-if="!inPublicationShell">
          <BaseButton variant="secondary" size="sm" @click="router.push({ name: 'dashboard' })">
            <ArrowLeft class="size-3.5" />
            <span>返回工作台</span>
          </BaseButton>
          <BaseButton variant="secondary" size="sm" @click="router.push({ name: 'workbench', params: { id: pubId } })">
            <ExternalLink class="size-3.5" />
            <span>打开画布</span>
          </BaseButton>
        </template>
      </template>
    </PoeticHeader>

    <FeedbackStrip :errorMessage="errorMessage" @dismiss="errorMessage = ''" />

    <!-- Tabs & Bulk Select -->
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="inline-flex h-9 flex-wrap items-center rounded-lg bg-muted p-0.5">
        <button
          v-for="tab in (['pending', 'all', 'approved', 'rejected'] as const)"
          :key="tab"
          type="button"
          class="tone-focus inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border-0 px-2.5 text-xs transition-colors"
          :class="
            activeTab === tab
              ? 'bg-background font-semibold text-foreground shadow-xs'
              : 'bg-transparent font-medium text-muted-foreground hover:text-foreground'
          "
          @click="activeTab = tab"
        >
          <span>{{ statusLabel(tab) }}</span>
          <span
            v-if="activeTab === tab && !loading"
            class="font-mono text-xs tabular-nums text-muted-foreground"
          >
            {{ reviews.length }}
          </span>
        </button>
      </div>

      <BaseButton
        v-if="(activeTab === 'pending' || activeTab === 'all') && pendingReviews.length > 0"
        variant="ghost"
        size="sm"
        @click="toggleSelectAll"
      >
        {{ isAllPendingSelected ? '取消全选' : '全选待审批' }}
      </BaseButton>
    </div>

    <!-- Batch Action Bar -->
    <div
      v-if="selectedIds.size > 0"
      class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-2.5 shadow-2xs"
    >
      <span class="text-xs font-medium text-foreground">已选择 {{ selectedIds.size }} 条待审批申请</span>
      <div class="flex items-center gap-2">
        <BaseButton variant="primary" size="sm" :disabled="processing" @click="showBatchApproveConfirm = true">
          <Check class="size-3.5" />
          <span>批量通过</span>
        </BaseButton>
        <BaseButton variant="danger" size="sm" :disabled="processing" @click="openBatchRejectDialog">
          <X class="size-3.5" />
          <span>批量拒绝</span>
        </BaseButton>
        <BaseButton variant="ghost" size="sm" :disabled="processing" @click="selectedIds = new Set()">
          取消选择
        </BaseButton>
      </div>
    </div>

    <!-- Loading -->
    <div v-if="loading" class="flex items-center justify-center gap-2 py-14 text-xs text-muted-foreground">
      <Loader2 class="size-4 animate-spin text-foreground" />
      <span>正在加载审批记录...</span>
    </div>

    <!-- Empty -->
    <BaseEmptyState
      v-else-if="reviews.length === 0"
      icon="check-circle"
      size="sm"
      :title="activeTab === 'pending' ? '暂无待审批的修改' : '暂无记录'"
    />

    <!-- Hairline-Divided Review List -->
    <div v-else class="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
      <div v-for="item in reviews" :key="item.id">
        <div
          class="flex cursor-pointer items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/35"
          @click="toggleExpand(item.id)"
        >
          <div v-if="item.status === 'pending'" class="shrink-0" @click.stop>
            <input
              type="checkbox"
              class="size-4 accent-primary"
              :checked="selectedIds.has(item.id)"
              @change="toggleSelect(item.id)"
            />
          </div>
          <div class="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <span class="text-sm font-medium text-foreground">{{ item.personName }}</span>
            <BaseTag size="sm" pill>{{ fieldLabel(item.fieldName) }}</BaseTag>
            <span class="text-xs text-muted-foreground">由 {{ item.submitterName }} 提交</span>
          </div>
          <div class="flex shrink-0 items-center gap-2.5">
            <BaseTag :variant="statusVariant(item.status)" size="sm" pill>{{ statusLabel(item.status) }}</BaseTag>
            <span class="font-mono text-xs tabular-nums text-muted-foreground">{{ formatTime(item.createdAt) }}</span>
            <ChevronDown
              class="size-4 text-muted-foreground transition-transform duration-150"
              :class="expandedId === item.id ? 'rotate-180 text-foreground' : ''"
            />
          </div>
        </div>

        <div v-if="expandedId === item.id" class="border-t border-border/70 bg-muted/25 px-4 py-3.5">
          <div class="grid grid-cols-1 items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
            <div class="rounded-lg border border-destructive/20 bg-destructive/8 p-3 text-xs">
              <div class="mb-1 text-xs font-medium text-muted-foreground">修改前</div>
              <div class="break-all text-foreground">{{ item.oldValue || '（空）' }}</div>
            </div>
            <div class="hidden text-muted-foreground sm:flex">
              <ArrowRight class="size-4" />
            </div>
            <div class="rounded-lg border border-emerald-500/25 bg-emerald-500/8 p-3 text-xs">
              <div class="mb-1 text-xs font-medium text-muted-foreground">修改后</div>
              <div class="break-all text-foreground">{{ item.newValue || '（空）' }}</div>
            </div>
          </div>

          <div
            v-if="item.status === 'rejected' && item.rejectReason"
            class="mt-3 rounded-lg border border-destructive/20 bg-destructive/8 px-3 py-2 text-xs text-destructive"
          >
            <strong>拒绝原因：</strong>{{ item.rejectReason }}
          </div>

          <div class="mt-3.5 flex flex-wrap items-center justify-between gap-2">
            <div v-if="item.status === 'pending'" class="flex items-center gap-2">
              <BaseButton variant="primary" size="sm" :disabled="processing" @click="requestApprove(item.id)">
                <Check class="size-3.5" />
                <span>通过</span>
              </BaseButton>
              <BaseButton variant="danger" size="sm" :disabled="processing" @click="requestReject(item.id)">
                <X class="size-3.5" />
                <span>拒绝</span>
              </BaseButton>
            </div>
            <span v-else />

            <BaseButton
              variant="ghost"
              size="sm"
              @click="router.push({ name: 'workbench', params: { id: pubId } })"
            >
              <ExternalLink class="size-3.5" />
              <span>前往画布核对</span>
            </BaseButton>
          </div>
        </div>
      </div>
    </div>

    <!-- Single Approve Confirm -->
    <ConfirmDialog
      :modelValue="showApproveConfirm"
      title="确认通过"
      message="通过后修改将立即生效，写入人物数据。"
      confirmLabel="确认通过"
      tone="default"
      @confirm="confirmApprove"
      @cancel="showApproveConfirm = false"
      @update:model-value="(v: boolean) => { if (!v) showApproveConfirm = false }"
    />

    <!-- Batch Approve Confirm -->
    <ConfirmDialog
      :modelValue="showBatchApproveConfirm"
      title="确认批量通过"
      :message="`将通过已选的 ${selectedIds.size} 条修改申请并立即写入人物数据。`"
      :confirmLabel="`确认通过 ${selectedIds.size} 条`"
      tone="default"
      @confirm="executeBatch('approve')"
      @cancel="showBatchApproveConfirm = false"
      @update:model-value="(v: boolean) => { if (!v) showBatchApproveConfirm = false }"
    />

    <!-- Single Reject Reason Dialog -->
    <BaseDialog
      :visible="showRejectDialog"
      title="填写拒绝原因"
      maxWidth="440px"
      @update:visible="(v: boolean) => { if (!v) showRejectDialog = false }"
    >
      <div class="flex flex-col gap-4">
        <Textarea
          v-model="rejectReason"
          rows="3"
          placeholder="请说明拒绝理由，将反馈给提交人..."
        />
        <div class="flex justify-end gap-2">
          <BaseButton variant="secondary" :disabled="processing" @click="showRejectDialog = false">取消</BaseButton>
          <BaseButton variant="danger" :disabled="!rejectReason.trim() || processing" @click="confirmReject">
            {{ processing ? '提交中...' : '确认拒绝' }}
          </BaseButton>
        </div>
      </div>
    </BaseDialog>

    <!-- Batch Reject Reason Dialog -->
    <BaseDialog
      :visible="showBatchRejectDialog"
      :title="`批量拒绝 ${selectedIds.size} 条申请`"
      maxWidth="440px"
      @update:visible="(v: boolean) => { if (!v) showBatchRejectDialog = false }"
    >
      <div class="flex flex-col gap-4">
        <Textarea
          v-model="batchRejectReason"
          rows="3"
          placeholder="填写批量拒绝原因，将反馈给对应提交人..."
        />
        <div class="flex justify-end gap-2">
          <BaseButton variant="secondary" :disabled="processing" @click="showBatchRejectDialog = false">取消</BaseButton>
          <BaseButton
            variant="danger"
            :disabled="!batchRejectReason.trim() || processing"
            @click="executeBatch('reject', batchRejectReason)"
          >
            {{ processing ? '提交中...' : `确认拒绝 ${selectedIds.size} 条` }}
          </BaseButton>
        </div>
      </div>
    </BaseDialog>
  </div>
</template>
