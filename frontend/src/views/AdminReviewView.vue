<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { listReviews, approveReview, rejectReview, batchReview, type ReviewItem } from '../api/review'
import { getUserErrorMessage } from '../api/http'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import PoeticHeader from '../components/PoeticHeader.vue'
import BaseTag from '../components/BaseTag.vue'
import AppIcon from '../components/AppIcon.vue'
import BaseEmptyState from '../components/BaseEmptyState.vue'
import BaseButton from '../components/BaseButton.vue'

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
  <div class="admin-reviews-root">
    <div class="admin-reviews-view">
      <PoeticHeader eyebrow="族谱管理" title="审批中心" />
      <p v-if="errorMessage" class="review-error" role="alert">{{ errorMessage }}</p>
      <div v-if="selectedIds.size > 0" class="batch-actions">
        <span class="selected-count">已选 {{ selectedIds.size }} 条</span>
        <BaseButton
          variant="success"
          size="sm"
          @click="handleBatch('approve')"
        >
          批量通过
        </BaseButton>
        <BaseButton
          variant="warning"
          size="sm"
          @click="handleBatch('reject')"
        >
          批量拒绝
        </BaseButton>
      </div>

      <!-- Tabs -->
      <div class="glass-tabs">
        <button
          v-for="tab in (['all', 'pending', 'approved', 'rejected'] as const)"
          :key="tab"
          class="glass-tab"
          :class="{ 'is-active': activeTab === tab }"
          @click="activeTab = tab"
        >
          {{ statusLabel(tab === 'all' ? 'all' : tab) }}
          <span class="tab-count">{{ tabCounts[tab] }}</span>
        </button>
      </div>

      <!-- Loading -->
      <div v-if="loading" class="loading-state">
        <div class="spinner"></div>
      </div>

      <!-- Empty -->
      <BaseEmptyState
        v-else-if="reviews.length === 0"
        icon="check-circle"
        size="sm"
        :title="activeTab === 'pending' ? '暂无待审批的修改' : '暂无记录'"
      />

      <!-- Review List -->
      <div v-else class="review-list">
        <div
          v-for="item in reviews"
          :key="item.id"
          class="review-item"
          :class="{ 'is-expanded': expandedId === item.id, 'is-pending': item.status === 'pending' }"
        >
          <!-- Row header -->
          <div class="review-row" @click="toggleExpand(item.id)">
            <div v-if="item.status === 'pending'" class="review-checkbox" @click.stop>
              <input
                type="checkbox"
                :checked="selectedIds.has(item.id)"
                @change="toggleSelect(item.id)"
              />
            </div>
            <div class="review-info">
              <span class="person-name">{{ item.personName }}</span>
              <BaseTag size="sm" pill>{{ fieldLabel(item.fieldName) }}</BaseTag>
              <span class="submitter">由 {{ item.submitterName }} 提交</span>
            </div>
            <div class="review-meta">
              <BaseTag :variant="statusVariant(item.status)">{{ statusLabel(item.status) }}</BaseTag>
              <span class="time">{{ formatTime(item.createdAt) }}</span>
            </div>
          </div>

          <!-- Expanded detail -->
          <transition name="expand">
            <div v-if="expandedId === item.id" class="review-detail">
              <div class="diff-view">
                <div class="diff-old">
                  <div class="diff-label">旧值</div>
                  <div class="diff-value">{{ item.oldValue || '(空)' }}</div>
                </div>
                <div class="diff-arrow">
                  <AppIcon name="arrow-right" :size="20" />
                </div>
                <div class="diff-new">
                  <div class="diff-label">新值</div>
                  <div class="diff-value">{{ item.newValue || '(空)' }}</div>
                </div>
              </div>

              <div v-if="item.status === 'rejected' && item.rejectReason" class="reject-reason">
                <strong>拒绝原因：</strong>{{ item.rejectReason }}
              </div>

              <div v-if="item.status === 'pending'" class="detail-actions">
                <BaseButton
                  variant="success"
                  @click="requestApprove(item.id)"
                >
                  <AppIcon name="check" :size="14" :stroke-width="2.5" />
                  通过
                </BaseButton>
                <BaseButton
                  variant="warning"
                  @click="requestReject(item.id)"
                >
                  <AppIcon name="close" :size="14" :stroke-width="2.5" />
                  拒绝
                </BaseButton>
              </div>
            </div>
          </transition>
        </div>

        <!-- Select all (pending tab only) -->
        <div v-if="activeTab === 'pending' || activeTab === 'all'" class="select-all-row">
          <BaseButton
            variant="ghost"
            size="sm"
            @click="selectAll"
          >
            {{ selectedIds.size === reviews.filter(r => r.status === 'pending').length && selectedIds.size > 0 ? '取消全选' : '全选待审批' }}
          </BaseButton>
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

      <!-- Reject Dialog -->
      <ConfirmDialog
        :modelValue="showRejectDialog"
        title="拒绝修改"
        :message="rejectReason.trim() ? `拒绝原因：${rejectReason}` : '请填写拒绝原因（必填）'"
        confirmLabel="确认拒绝"
        tone="danger"
        @confirm="confirmReject"
        @cancel="showRejectDialog = false"
        @update:model-value="(v: boolean) => { if (!v) showRejectDialog = false }"
      />
      <div v-if="showRejectDialog" class="reject-input-overlay" role="dialog" aria-modal="true" aria-label="填写拒绝原因" @click.self="showRejectDialog = false" @keydown.escape="showRejectDialog = false">
        <div class="reject-input-card">
          <h3>填写拒绝原因</h3>
          <textarea v-model="rejectReason" rows="3" placeholder="请说明拒绝理由，将反馈给提交人..." autofocus></textarea>
          <div class="reject-input-actions">
            <BaseButton
              variant="ghost"
              @click="showRejectDialog = false"
            >
              取消
            </BaseButton>
            <BaseButton
              variant="warning"
              :disabled="!rejectReason.trim()"
              @click="confirmReject"
            >
              确认拒绝
            </BaseButton>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.admin-reviews-root {
  width: 100%;
  min-height: 100%;
  padding: 28px;
  box-sizing: border-box;
}
.admin-reviews-view {
  max-width: 900px;
  margin: 0 auto;
}
.batch-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.selected-count {
  font-size: 11.9px;
  opacity: 0.6;
  margin-right: 3.5px;
}
.glass-tabs {
  display: flex;
  gap: 8px;
  margin-bottom: 20px;
  flex-wrap: wrap;
}
.glass-tab {
  padding: 8px 14px;
  border: 1px solid var(--color-card-stroke);
  border-radius: 9999px;
  background: var(--color-neutral-1);
  color: var(--color-neutral-10);
  font-size: 11.9px;
  font-weight: 500;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 5.6px;
  transition: all var(--duration-fast);
}
.glass-tab:hover {
  background: var(--color-neutral-2);
}
.glass-tab.is-active {
  background: var(--color-accent);
  color: var(--color-text-on-accent);
  border-color: transparent;
}
.tab-count {
  font-size: 10.5px;
  opacity: 0.7;
}
.review-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.review-item {
  background: var(--color-neutral-1);
  border: 1px solid var(--color-card-stroke);
  border-radius: var(--radius-lg);
  overflow: hidden;
  transition: all var(--duration-fast);
}
.review-item:hover {
  border-color: var(--color-neutral-4);
}
.review-row {
  display: flex;
  align-items: center;
  padding: 10.5px 14px;
  cursor: pointer;
  gap: 10.5px;
}
.review-checkbox {
  flex-shrink: 0;
}
.review-checkbox input {
  width: 16px;
  height: 16px;
}
.review-info {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 8.4px;
  flex-wrap: wrap;
}
.person-name {
  font-weight: 500;
  font-size: 12.6px;
}
.submitter {
  font-size: 11.2px;
  opacity: 0.5;
}
.review-meta {
  display: flex;
  align-items: center;
  gap: 10.5px;
  flex-shrink: 0;
}
.time {
  font-size: 11.2px;
  opacity: 0.5;
}
.review-detail {
  padding: 0 14px 14px;
  border-top: 1px solid var(--color-card-stroke);
}
.diff-view {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 10.5px 0;
}
.diff-old, .diff-new {
  flex: 1;
  padding: 10.5px;
  border-radius: var(--radius-md);
  font-size: 11.9px;
}
.diff-old {
  background: var(--color-error-bg);
  border: 1px solid var(--color-error-border);
}
.diff-new {
  background: var(--color-success-bg);
  border: 1px solid var(--color-success-border);
}
.diff-label {
  font-size: 9.8px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  opacity: 0.6;
  margin-bottom: 3.5px;
}
.diff-value {
  word-break: break-all;
}
.diff-arrow {
  flex-shrink: 0;
  opacity: 0.4;
}
.reject-reason {
  margin-top: 8px;
  padding: 8px 10.5px;
  background: var(--color-error-bg);
  border-radius: var(--radius-md);
  font-size: 11.9px;
  color: var(--color-error-text);
}
.detail-actions {
  display: flex;
  gap: 8px;
  margin-top: 10.5px;
}
.select-all-row {
  padding: 10.5px 0;
  display: flex;
  justify-content: center;
}
.reject-input-overlay {
  position: fixed;
  inset: 0;
  background: var(--overlay-scrim);
  backdrop-filter: blur(var(--overlay-blur));
  -webkit-backdrop-filter: blur(var(--overlay-blur));
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: var(--z-modal);
}
.reject-input-card {
  background: var(--color-neutral-1);
  border-radius: var(--radius-xl);
  padding: 20px;
  width: 90%;
  max-width: 420px;
  box-shadow: var(--shadow-whisper);
}
.reject-input-card h3 {
  margin: 0 0 14px;
  font-size: 15.4px;
}
.reject-input-card textarea {
  width: 100%;
  padding: 10.5px;
  border: 1px solid var(--color-card-stroke);
  border-radius: var(--radius-md);
  font-family: inherit;
  font-size: 12.6px;
  resize: vertical;
  box-sizing: border-box;
}
.reject-input-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 14px;
}
.loading-state {
  display: flex;
  justify-content: center;
  padding: 40px;
}
.spinner {
  width: 24px;
  height: 24px;
  border: 3px solid var(--color-card-stroke);
  border-top-color: var(--color-accent);
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
}
@keyframes spin {
  to { transform: rotate(360deg); }
}
.expand-enter-active,
.expand-leave-active {
  transition: all var(--duration-normal) ease;
}
.expand-enter-from,
.expand-leave-to {
  opacity: 0;
  max-height: 0;
  overflow: hidden;
}
</style>

