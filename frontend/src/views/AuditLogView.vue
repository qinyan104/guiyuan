<script setup lang="ts">
import { AlertCircle, ChevronDown, Download, EyeOff, Loader2, RefreshCw, Search, X } from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { listLogs, type AuditLogEntry } from '../api/audit'
import BaseButton from '../components/BaseButton.vue'
import BaseEmptyState from '../components/BaseEmptyState.vue'
import BaseTag from '../components/BaseTag.vue'
import PoeticHeader from '../components/PoeticHeader.vue'
import UserAvatar from '../components/UserAvatar.vue'
import { useToast } from '../composables/useToast'
import { useLexiconStore } from '../stores/lexicon'
import {
  auditToneToTagVariant,
  formatAuditLogDetail,
  getAuditActionMeta,
  getAuditDisplaySummary,
  parseAuditPatchRecords,
} from '../utils/auditFormat'

const lexiconStore = useLexiconStore()
const lexicon = computed(() => lexiconStore.lexicon)
const { showToast } = useToast()

const logs = ref<AuditLogEntry[]>([])
const loading = ref(true)
const loadingMore = ref(false)
const errorMsg = ref('')
const currentPage = ref(0)
const pageSize = 50
const hasMore = ref(true)

const searchQuery = ref('')
const activeCategory = ref<'all' | 'publication' | 'collaboration' | 'user' | 'system'>('all')
const hideLoginEvents = ref(false)
const expandedLogIds = ref<Set<number>>(new Set())

const LOGIN_ACTIONS = new Set(['LOGIN', 'LOGOUT', 'WX_LOGIN'])

const categoryConfig = {
  all: { label: '全部' },
  publication: { label: '族谱编辑' },
  collaboration: { label: '协作分享' },
  user: { label: '成员权限' },
  system: { label: '登录安全' },
}

const getActionMeta = getAuditActionMeta
const toneVariant = auditToneToTagVariant

function toggleExpandLog(id: number) {
  const next = new Set(expandedLogIds.value)
  if (next.has(id)) {
    next.delete(id)
  } else {
    next.add(id)
  }
  expandedLogIds.value = next
}

async function loadLogs(reset = true) {
  if (reset) {
    loading.value = true
    currentPage.value = 0
    hasMore.value = true
    errorMsg.value = ''
  } else {
    loadingMore.value = true
  }

  try {
    const data = await listLogs(currentPage.value, pageSize)
    if (reset) {
      logs.value = data
    } else {
      logs.value.push(...data)
    }
    if (data.length < pageSize) {
      hasMore.value = false
    }
  } catch {
    if (reset) {
      errorMsg.value = '暂无法加载操作日志，请确认当前账号具备管理员权限。'
    } else {
      currentPage.value = Math.max(0, currentPage.value - 1)
      showToast('加载更多日志失败', 'error')
    }
  } finally {
    loading.value = false
    loadingMore.value = false
  }
}

async function handleLoadMore() {
  if (!hasMore.value || loadingMore.value) return
  currentPage.value += 1
  await loadLogs(false)
}

onMounted(() => {
  loadLogs(true)
})

const baseVisibleLogs = computed(() => {
  if (!hideLoginEvents.value) return logs.value
  return logs.value.filter(l => !LOGIN_ACTIONS.has(l.action))
})

const filteredLogs = computed(() => {
  let result = baseVisibleLogs.value
  if (activeCategory.value !== 'all') {
    result = result.filter(l => getActionMeta(l.action).category === activeCategory.value)
  }
  const q = searchQuery.value.trim().toLowerCase()
  if (q) {
    result = result.filter(l => {
      const meta = getActionMeta(l.action)
      const summary = formatAuditLogDetail(l.detail).toLowerCase()
      return (
        (l.username && l.username.toLowerCase().includes(q)) ||
        (l.detail && l.detail.toLowerCase().includes(q)) ||
        summary.includes(q) ||
        l.action.toLowerCase().includes(q) ||
        meta.label.toLowerCase().includes(q) ||
        meta.narrative.toLowerCase().includes(q)
      )
    })
  }
  return result
})

interface DayGroup {
  dateKey: string
  dateTitle: string
  isToday: boolean
  logs: AuditLogEntry[]
}

const groupedLogs = computed<DayGroup[]>(() => {
  const groups: Record<string, DayGroup> = {}
  const now = new Date()
  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const yesterday = new Date(now.getTime() - 86400000)
  const yesterdayKey = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`

  for (const log of filteredLogs.value) {
    const d = new Date(log.createdAt)
    const y = d.getFullYear()
    const m = d.getMonth() + 1
    const day = d.getDate()
    const key = `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`

    if (!groups[key]) {
      let title = `${y}年${m}月${day}日`
      if (key === todayKey) {
        title = `今天 · ${m}月${day}日`
      } else if (key === yesterdayKey) {
        title = `昨天 · ${m}月${day}日`
      }
      groups[key] = {
        dateKey: key,
        dateTitle: title,
        isToday: key === todayKey,
        logs: [],
      }
    }
    groups[key].logs.push(log)
  }

  return Object.values(groups)
})

function formatTime(dateStr: string) {
  const d = new Date(dateStr)
  const h = d.getHours().toString().padStart(2, '0')
  const min = d.getMinutes().toString().padStart(2, '0')
  return `${h}:${min}`
}

function resetFilters() {
  searchQuery.value = ''
  activeCategory.value = 'all'
  hideLoginEvents.value = false
}

function handleExportJson() {
  if (filteredLogs.value.length === 0) {
    showToast('暂无记录可供导出', 'error')
    return
  }
  const exportData = filteredLogs.value.map(l => ({
    id: l.id,
    time: l.createdAt,
    operator: l.username,
    action: l.action,
    actionLabel: getActionMeta(l.action).label,
    summary: getAuditDisplaySummary(l.action, l.detail),
    rawDetail: l.detail || '',
  }))
  const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `guiyuan-audit-logs-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
  showToast(`已导出 ${exportData.length} 条日志`, 'success')
}
</script>

<template>
  <div class="tone-logs w-full">
    <PoeticHeader
      :title="lexicon.logs.headerTitle"
      :badge="!loading ? `${filteredLogs.length} 条` : undefined"
    >
      <template #extra>
        <Button
          variant="ghost"
          size="icon-sm"
          class="size-8 text-[var(--tone-ink-faint)] hover:text-[var(--tone-ink)]"
          title="刷新记录"
          aria-label="刷新记录"
          @click="loadLogs(true)"
        >
          <RefreshCw :stroke-width="1.5" class="size-4" />
        </Button>
        <BaseButton variant="secondary" size="sm" title="导出当前日志" @click="handleExportJson">
          <Download :stroke-width="1.5" class="size-3.5" />
          导出 JSON
        </BaseButton>
      </template>
    </PoeticHeader>

    <!-- 统一工具栏：无重复提示条、无多余计数 -->
    <div class="mb-5 flex flex-col justify-between gap-3 xl:flex-row xl:items-start">
      <div class="tone-input-group tone-search-box flex w-full items-center gap-2 px-3 xl:max-w-xs">
        <Search :stroke-width="1.5" class="size-4 shrink-0 text-[var(--tone-ink-faint)]" />
        <input
          v-model="searchQuery"
          data-plain
          data-slot="search-input"
          type="text"
          class="tone-input search-input"
          placeholder="搜索操作人、族谱或操作..."
        />
        <button
          v-if="searchQuery"
          data-slot="clear-search"
          type="button"
          class="tone-btn clear-search-btn tone-focus flex size-5 shrink-0 cursor-pointer items-center justify-center border-0 bg-transparent p-0"
          title="清空搜索"
          aria-label="清空搜索"
          @click="searchQuery = ''"
        >
          <X :stroke-width="1.5" class="size-3.5" />
        </button>
      </div>

      <div class="flex flex-wrap items-start gap-2">
        <div class="tone-segmented" role="tablist" aria-label="按类别筛选">
          <button
            v-for="cat in (['all', 'publication', 'collaboration', 'user', 'system'] as const)"
            :key="cat"
            data-slot="tab-item"
            type="button"
            role="tab"
            :aria-selected="activeCategory === cat"
            :class="cn('tone-btn glass-tab tone-segment-btn tone-focus', activeCategory === cat && 'is-active')"
            @click="activeCategory = cat"
          >
            {{ categoryConfig[cat].label }}
          </button>
        </div>

        <button
          data-slot="toggle-btn"
          type="button"
          :aria-pressed="hideLoginEvents"
          :class="cn('tone-btn tone-toggle-pill tone-focus inline-flex items-center gap-1.5', hideLoginEvents && 'is-active')"
          @click="hideLoginEvents = !hideLoginEvents"
        >
          <EyeOff :stroke-width="1.5" class="size-3.5" />
          <span>隐藏登录</span>
        </button>
      </div>
    </div>

    <!-- 错误提示 -->
    <Alert v-if="errorMsg" variant="destructive" class="mb-4">
      <AlertCircle :stroke-width="1.5" class="size-4 shrink-0" />
      <AlertDescription>{{ errorMsg }}</AlertDescription>
    </Alert>

    <!-- 加载态 -->
    <div v-if="loading" class="flex items-center justify-center gap-2.5 py-24 text-sm text-[var(--tone-ink-faint)]">
      <Loader2 :stroke-width="1.5" class="size-4 animate-spin" />
      <span>加载中...</span>
    </div>

    <!-- 空状态 -->
    <BaseEmptyState
      v-else-if="filteredLogs.length === 0 && !errorMsg"
      icon="clock"
      size="lg"
      dashed
      :title="searchQuery || activeCategory !== 'all' || hideLoginEvents ? '未找到符合条件的日志' : '暂无操作日志'"
      :description="searchQuery ? '尝试更换关键词或重置筛选' : '系统操作记录会自动归档于此'"
    >
      <BaseButton
        v-if="searchQuery || activeCategory !== 'all' || hideLoginEvents"
        variant="secondary"
        size="sm"
        @click="resetFilters"
      >
        重置筛选
      </BaseButton>
    </BaseEmptyState>

    <!-- 平铺无重框 4 列按日分组日志表 -->
    <div v-else-if="filteredLogs.length > 0" class="tone-flat-table">
      <div class="tone-log-header hidden px-3 py-2.5 text-xs font-medium text-[var(--tone-ink-faint)] md:grid md:grid-cols-[64px_140px_112px_1fr] md:gap-4">
        <span>时间</span>
        <span>操作人</span>
        <span>操作类型</span>
        <span>变动内容</span>
      </div>

      <div v-for="group in groupedLogs" :key="group.dateKey">
        <!-- 日期分组栏（去掉装饰圆点，仅以字重和底色区分今天） -->
        <div :class="cn('tone-day-header day-header flex items-center justify-between px-3 py-2 text-xs', group.isToday && 'is-today')">
          <span>{{ group.dateTitle }}</span>
          <span class="tabular-nums text-[var(--tone-ink-faint)]">{{ group.logs.length }} 条</span>
        </div>

        <div v-for="log in group.logs" :key="log.id" class="tone-log-row-wrap">
          <div class="tone-log-row grid grid-cols-1 items-center gap-2 px-3 py-3 md:grid-cols-[64px_140px_112px_1fr] md:gap-4">
            <span class="font-mono text-xs tabular-nums text-[var(--tone-ink-faint)]">
              {{ formatTime(log.createdAt) }}
            </span>

            <div class="flex min-w-0 items-center gap-2">
              <UserAvatar :name="log.username" :seed="log.username" size="sm" />
              <span class="truncate text-sm font-medium text-[var(--tone-ink)]">{{ log.username }}</span>
            </div>

            <div>
              <BaseTag size="sm" :variant="toneVariant(getActionMeta(log.action).tone)">
                {{ getActionMeta(log.action).label }}
              </BaseTag>
            </div>

            <div class="flex min-w-0 items-center justify-between gap-3">
              <p
                class="m-0 min-w-0 flex-1 truncate text-sm text-[var(--tone-ink-secondary)]"
                :title="getAuditDisplaySummary(log.action, log.detail)"
              >
                {{ getAuditDisplaySummary(log.action, log.detail) }}
              </p>

              <button
                v-if="parseAuditPatchRecords(log.detail)"
                data-slot="disclosure-trigger"
                type="button"
                class="tone-btn tone-detail-btn tone-focus inline-flex shrink-0 cursor-pointer items-center gap-1"
                @click="toggleExpandLog(log.id)"
              >
                <span>{{ expandedLogIds.has(log.id) ? '收起' : '明细' }}</span>
                <ChevronDown
                  :stroke-width="1.5"
                  :class="cn('size-3.5 transition-transform', expandedLogIds.has(log.id) && 'rotate-180')"
                />
              </button>
            </div>
          </div>

          <!-- 展开变更明细：使用同一套 grid 列对齐，无硬编码 pl-[356px] -->
          <div
            v-if="expandedLogIds.has(log.id) && parseAuditPatchRecords(log.detail)"
            class="tone-detail-panel px-3 py-3 md:grid md:grid-cols-[64px_140px_112px_1fr] md:gap-4"
          >
            <div class="hidden md:block" />
            <div class="hidden md:block" />
            <div class="hidden md:block" />
            <div class="flex flex-col gap-2 text-xs">
              <div
                v-for="(rec, rIdx) in parseAuditPatchRecords(log.detail)"
                :key="`${log.id}-${rec.personId || rIdx}`"
                class="flex flex-col gap-1"
              >
                <div class="font-medium text-[var(--tone-ink)]">{{ rec.personName }}</div>
                <div
                  v-for="(chg, cIdx) in rec.changes"
                  :key="`${log.id}-${rIdx}-${cIdx}`"
                  class="flex flex-wrap items-center gap-2 text-[var(--tone-ink-muted)]"
                >
                  <span class="min-w-12 text-[var(--tone-ink-secondary)]">{{ chg.fieldLabel }}：</span>
                  <span class="line-through opacity-75">{{ chg.oldValue }}</span>
                  <span>→</span>
                  <span class="font-medium text-[var(--tone-ink)]">{{ chg.newValue }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 加载更多 -->
      <div v-if="hasMore" class="flex justify-center pt-5 pb-2">
        <BaseButton
          variant="secondary"
          size="sm"
          class="load-more-btn"
          :disabled="loadingMore"
          @click="handleLoadMore"
        >
          <Loader2 v-if="loadingMore" :stroke-width="1.5" class="size-3.5 animate-spin" />
          {{ loadingMore ? '加载中...' : '加载更早记录' }}
        </BaseButton>
      </div>
    </div>
  </div>
</template>

<style scoped>
.tone-logs {
  font-family: var(--tone-font-sans);
  color: var(--tone-ink);
}

.tone-search-box {
  height: 36px;
  border-radius: var(--tone-radius-md);
  corner-shape: var(--tone-corner-shape);
  background-color: var(--tone-bg-surface);
  border: 1px solid var(--tone-border);
  box-shadow: none;
  transition: border-color var(--duration-fast) ease, box-shadow var(--duration-fast) ease;
}

.tone-search-box:hover {
  border-color: var(--tone-border-strong);
}

.tone-search-box:focus-within {
  border-color: var(--tone-border-hover);
  box-shadow: var(--tone-shadow-input-focus);
}

.tone-search-box > .search-input,
.tone-search-box > .search-input:focus,
.tone-search-box > .search-input:focus-visible {
  height: 100%;
  min-height: 0;
  width: 100%;
  min-width: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  outline: none;
  color: var(--tone-ink);
  font-size: var(--tone-text-sm);
}

.tone-search-box > .search-input::placeholder {
  color: var(--tone-ink-faint);
}

.clear-search-btn {
  border-radius: var(--tone-radius-sm);
  corner-shape: var(--tone-corner-shape);
  color: var(--tone-ink-faint);
}

.clear-search-btn:hover {
  background-color: var(--tone-bg-hover);
  color: var(--tone-ink);
}

.tone-segmented {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 2px;
  padding: 2px;
  border-radius: var(--tone-radius-md);
  corner-shape: var(--tone-corner-shape);
  background-color: var(--tone-bg-muted);
}

.tone-segment-btn {
  height: 32px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--tone-radius-sm);
  corner-shape: var(--tone-corner-shape);
  background: transparent;
  color: var(--tone-ink-muted);
  font-size: var(--tone-text-xs);
  font-weight: var(--tone-weight-medium);
  cursor: pointer;
  transition:
    background-color var(--duration-fast) ease,
    color var(--duration-fast) ease,
    box-shadow var(--duration-fast) ease;
}

.tone-segment-btn:hover {
  color: var(--tone-ink);
}

.tone-segment-btn.is-active {
  background-color: var(--tone-bg-surface);
  color: var(--tone-ink);
  box-shadow: var(--tone-shadow-xs);
}

.tone-toggle-pill {
  height: 36px;
  padding: 0 12px;
  border: 1px solid var(--tone-border);
  border-radius: var(--tone-radius-md);
  corner-shape: var(--tone-corner-shape);
  background-color: var(--tone-bg-surface);
  color: var(--tone-ink-muted);
  font-size: var(--tone-text-xs);
  font-weight: var(--tone-weight-medium);
  cursor: pointer;
  transition: background-color var(--duration-fast) ease, color var(--duration-fast) ease, border-color var(--duration-fast) ease;
}

.tone-toggle-pill:hover {
  background-color: var(--tone-bg-hover);
  color: var(--tone-ink);
}

.tone-toggle-pill.is-active {
  background-color: var(--tone-bg-selected);
  border-color: var(--tone-border-strong);
  color: var(--tone-ink);
}

.tone-flat-table {
  border-top: 1px solid var(--tone-border-subtle);
}

.tone-log-header {
  border-bottom: 1px solid var(--tone-border-subtle);
}

.tone-day-header {
  background-color: var(--tone-bg-subtle);
  border-bottom: 1px solid var(--tone-border-subtle);
  color: var(--tone-ink-muted);
  font-weight: var(--tone-weight-medium);
}

.tone-day-header.is-today {
  color: var(--tone-ink);
}

.tone-log-row-wrap {
  border-bottom: 1px solid var(--tone-border-subtle);
}

.tone-log-row {
  transition: background-color var(--duration-fast) ease;
}

.tone-log-row:hover {
  background-color: var(--tone-bg-hover);
}

.tone-detail-btn {
  padding: 4px 8px;
  border: 0;
  border-radius: var(--tone-radius-sm);
  corner-shape: var(--tone-corner-shape);
  background: transparent;
  color: var(--tone-ink-faint);
  font-size: var(--tone-text-xs);
  transition: background-color var(--duration-fast) ease, color var(--duration-fast) ease;
}

.tone-detail-btn:hover {
  background-color: var(--tone-bg-hover);
  color: var(--tone-ink);
}

.tone-detail-panel {
  background-color: var(--tone-bg-subtle);
  border-top: 1px solid var(--tone-border-subtle);
}
</style>
