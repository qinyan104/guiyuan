<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { ArrowRight, Check, Loader2, X } from 'lucide-vue-next'
import { listReviews, approveReview, rejectReview, batchReview, type ReviewItem } from '../api/review'
import { getUserErrorMessage } from '../api/http'
import BaseDialog from '../components/BaseDialog.vue'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import PoeticHeader from '../components/PoeticHeader.vue'
import BaseTag from '../components/BaseTag.vue'
import BaseEmptyState from '../components/BaseEmptyState.vue'
import BaseButton from '../components/BaseButton.vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Textarea } from '@/components/ui/textarea'

const props = defineProps<{ pubId: number }>()

const reviews = ref<ReviewItem[]>([])
const loading = ref(true)
const errorMessage = ref('')
const activeTab = ref<'all' | 'pending' | 'approved' | 'rejected'>('pending')
const expandedId = ref<number | null>(null)

const showApproveConfirm = ref(false)
const approveTargetId = ref<number | null>(null)

const showRejectDialog = ref(false)
const rejectTargetId = ref<number | null>(null)
const rejectReason = ref('')

const selectedIds = ref<Set<number>>(new Set())

async function loadReviews() {
  loading.value = true
  errorMessage.value = ''
  try {
    const statusParam = activeTab.value === 'all' ? undefined : activeTab.value
    reviews.value = await listReviews(props.pubId, statusParam)
  } catch (err) {
    reviews.value = []
    errorMessage.value = `加载审批列表失败：${getUserErrorMessage(err, '未知错误')}`
  } finally {
    loading.value = false
  }
}

onMounted(loadReviews)

watch(activeTab, () => {
  expandedId.value = null
  selectedIds.value.clear()
  loadReviews()
})

const tabCounts = computed(() => ({
  all: reviews.value.length,
  pending: reviews.value.filter(r => r.status === 'pending').length,
  approved: reviews.value.filter(r => r.status === 'approved').length,
  rejected: reviews.value.filter(r => r.status === 'rejected').length,
}))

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
  if (approveTargetId.value === null) return
  try {
    errorMessage.value = ''
    await approveReview(props.pubId, approveTargetId.value)
    showApproveConfirm.value = false
    approveTargetId.value = null
    await loadReviews()
  } catch (err) {
    errorMessage.value = `审批通过失败：${getUserErrorMessage(err, '未知错误')}`
  }
}

async function confirmReject() {
  if (rejectTargetId.value === null || !rejectReason.value.trim()) return
  try {
    errorMessage.value = ''
    await rejectReview(props.pubId, rejectTargetId.value, rejectReason.value.trim())
    showRejectDialog.value = false
    rejectTargetId.value = null
    rejectReason.value = ''
    await loadReviews()
  } catch (err) {
    errorMessage.value = `拒绝操作失败：${getUserErrorMessage(err, '未知错误')}`
  }
}

function toggleSelect(id: number) {
  const s = new Set(selectedIds.value)
  if (s.has(id)) s.delete(id)
  else s.add(id)
  selectedIds.value = s
}

function selectAll() {
  const pending = reviews.value.filter(r => r.status === 'pending')
  if (selectedIds.value.size === pending.length) {
    selectedIds.value.clear()
  } else {
    selectedIds.value = new Set(pending.map(r => r.id))
  }
}

async function handleBatch(action: 'approve' | 'reject') {
  const ids = Array.from(selectedIds.value)
  if (ids.length === 0) return
  try {
    errorMessage.value = ''
    const reason = action === 'reject' ? '批量拒绝' : undefined
    await batchReview(props.pubId, ids, action, reason)
    selectedIds.value.clear()
    await loadReviews()
  } catch (err) {
    errorMessage.value = `批量操作失败：${getUserErrorMessage(err, '未知错误')}`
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
    deceased: '在世状态',
    note: '注记',
    avatar: '头像',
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
  <div class="flex flex-col gap-5 text-foreground">
    <PoeticHeader eyebrow="族谱管理" title="审批中心" description="集中审阅族人提交的人物资料修订申请。">
      <template v-if="selectedIds.size > 0" #extra>
        <div class="flex items-center gap-2">
          <span class="text-xs text-muted-foreground">已选 {{ selectedIds.size }} 条</span>
          <BaseButton variant="success" size="sm" @click="handleBatch('approve')">批量通过</BaseButton>
          <BaseButton variant="warning" size="sm" @click="handleBatch('reject')">批量拒绝</BaseButton>
        </div>
      </template>
    </PoeticHeader>

    <Alert v-if="errorMessage" variant="destructive" class="rounded-xl" role="alert">
      <AlertDescription>{{ errorMessage }}</AlertDescription>
    </Alert>

    <!-- Tabs -->
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="inline-flex flex-wrap items-center rounded-md border border-border bg-muted/60 p-0.5">
        <button
          v-for="tab in (['all', 'pending', 'approved', 'rejected'] as const)"
          :key="tab"
          type="button"
          class="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-sm border-0 px-2.5 text-xs transition-colors"
          :class="
            activeTab === tab
              ? 'bg-card font-medium text-foreground shadow-2xs'
              : 'bg-transparent font-medium text-muted-foreground hover:text-foreground'
          "
          @click="activeTab = tab"
        >
          <span>{{ statusLabel(tab) }}</span>
          <span class="font-mono text-[11px] tabular-nums opacity-75">{{ tabCounts[tab] }}</span>
        </button>
      </div>

      <BaseButton
        v-if="(activeTab === 'pending' || activeTab === 'all') && reviews.some(r => r.status === 'pending')"
        variant="ghost"
        size="sm"
        @click="selectAll"
      >
        {{
          selectedIds.size === reviews.filter(r => r.status === 'pending').length && selectedIds.size > 0
            ? '取消全选'
            : '全选待审批'
        }}
      </BaseButton>
    </div>

    <!-- Loading -->
    <div v-if="loading" class="flex justify-center py-12 text-muted-foreground">
      <Loader2 class="size-6 animate-spin text-primary" />
    </div>

    <!-- Empty -->
    <BaseEmptyState
      v-else-if="reviews.length === 0"
      icon="check-circle"
      size="sm"
      :title="activeTab === 'pending' ? '暂无待审批的修改' : '暂无记录'"
    />

    <!-- Review List -->
    <div v-else class="flex flex-col gap-2.5">
      <div
        v-for="item in reviews"
        :key="item.id"
        class="overflow-hidden rounded-xl border border-border bg-card transition-colors hover:border-foreground/20"
      >
        <div
          class="flex cursor-pointer items-center gap-3 px-4 py-3.5"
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
            <span class="text-sm font-semibold text-foreground">{{ item.personName }}</span>
            <BaseTag size="sm" pill>{{ fieldLabel(item.fieldName) }}</BaseTag>
            <span class="text-xs text-muted-foreground">由 {{ item.submitterName }} 提交</span>
          </div>
          <div class="flex shrink-0 items-center gap-2.5">
            <BaseTag :variant="statusVariant(item.status)" size="sm" pill>{{ statusLabel(item.status) }}</BaseTag>
            <span class="text-xs tabular-nums text-muted-foreground">{{ formatTime(item.createdAt) }}</span>
          </div>
        </div>

        <div v-if="expandedId === item.id" class="border-t border-border bg-muted/25 px-4 py-4">
          <div class="grid grid-cols-1 items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
            <div class="rounded-xl border border-destructive/20 bg-destructive/8 p-3 text-xs">
              <div class="mb-1 text-[10px] font-semibold tracking-wider text-muted-foreground">旧值</div>
              <div class="break-all text-foreground">{{ item.oldValue || '(空)' }}</div>
            </div>
            <div class="hidden text-muted-foreground sm:flex">
              <ArrowRight class="size-4" />
            </div>
            <div class="rounded-xl border border-emerald-500/25 bg-emerald-500/8 p-3 text-xs">
              <div class="mb-1 text-[10px] font-semibold tracking-wider text-muted-foreground">新值</div>
              <div class="break-all text-foreground">{{ item.newValue || '(空)' }}</div>
            </div>
          </div>

          <div
            v-if="item.status === 'rejected' && item.rejectReason"
            class="mt-3 rounded-xl border border-destructive/20 bg-destructive/8 px-3 py-2 text-xs text-destructive"
          >
            <strong>拒绝原因：</strong>{{ item.rejectReason }}
          </div>

          <div v-if="item.status === 'pending'" class="mt-3.5 flex items-center gap-2">
            <BaseButton variant="success" size="sm" @click="requestApprove(item.id)">
              <Check class="size-3.5" />
              <span>通过</span>
            </BaseButton>
            <BaseButton variant="warning" size="sm" @click="requestReject(item.id)">
              <X class="size-3.5" />
              <span>拒绝</span>
            </BaseButton>
          </div>
        </div>
      </div>
    </div>

    <!-- Approve Confirm -->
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

    <!-- Reject Reason Dialog -->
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
          <BaseButton variant="secondary" @click="showRejectDialog = false">取消</BaseButton>
          <BaseButton variant="danger" :disabled="!rejectReason.trim()" @click="confirmReject">
            确认拒绝
          </BaseButton>
        </div>
      </div>
    </BaseDialog>
  </div>
</template>
