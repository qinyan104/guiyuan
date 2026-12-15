<script setup lang="ts">
import { AlertCircle, ChevronDown, Download, EyeOff, Loader2, RefreshCw, Search, X } from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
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

const tabCounts = computed(() => {
  const counts = { all: 0, publication: 0, collaboration: 0, user: 0, system: 0 }
  for (const log of baseVisibleLogs.value) {
    counts.all++
    const cat = getActionMeta(log.action).category
    counts[cat]++
  }
  return counts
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
  URL.revokeObjectURL(url)
  showToast(`已导出 ${exportData.length} 条日志`, 'success')
}
</script>

<template>
  <div class="w-full">
    <PoeticHeader
      :eyebrow="lexicon.logs.headerEyebrow"
      :title="lexicon.logs.headerTitle"
      description="按时间记录族谱编辑、权限变更与系统运维操作，支持按模块筛选和展开查看字段明细。"
    >
      <template #extra>
        <BaseButton variant="secondary" title="导出当前日志" @click="handleExportJson">
          <Download class="size-4" />
          导出 JSON
        </BaseButton>
        <BaseButton variant="secondary" title="刷新记录" @click="loadLogs(true)">
          <RefreshCw class="size-4" />
          刷新
        </BaseButton>
      </template>
    </PoeticHeader>

    <!-- 工具栏：左侧搜索框 + 右侧分类分段 + 隐藏登录开关 -->
    <div class="mb-4 flex flex-col justify-between gap-3 xl:flex-row xl:items-center">
      <div class="relative flex h-9 w-full items-center gap-2 rounded-md border border-input bg-card px-3 transition-colors hover:border-ring/50 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/15 xl:max-w-xs">
        <Search class="size-4 shrink-0 text-muted-foreground" />
        <input
          v-model="searchQuery"
          data-plain
          type="text"
          class="search-input h-full w-full min-w-0 border-0 bg-transparent p-0 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-0 focus:shadow-none"
          placeholder="搜索操作人、族谱、人物或操作..."
        />
        <button
          v-if="searchQuery"
          type="button"
          class="flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground"
          title="清空搜索"
          @click="searchQuery = ''"
        >
          <X class="size-3.5" />
        </button>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <div class="inline-flex h-9 w-fit flex-wrap items-center rounded-md border border-border bg-muted/60 p-0.5">
          <button
            v-for="cat in (['all', 'publication', 'collaboration', 'user', 'system'] as const)"
            :key="cat"
            type="button"
            :class="cn(
              'glass-tab inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-sm px-2.5 text-xs font-medium transition-colors',
              activeCategory === cat
                ? 'is-active bg-card text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground',
            )"
            @click="activeCategory = cat"
          >
            <span>{{ categoryConfig[cat].label }}</span>
            <span
              :class="cn(
                'font-mono text-[11px] tabular-nums',
                activeCategory === cat ? 'text-foreground' : 'text-muted-foreground/80',
              )"
            >
              {{ tabCounts[cat] }}
            </span>
          </button>
        </div>

        <button
          type="button"
          :aria-pressed="hideLoginEvents"
          :class="cn(
            'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors',
            hideLoginEvents
              ? 'border-foreground/30 bg-accent text-foreground'
              : 'border-input bg-card text-muted-foreground hover:bg-accent/60 hover:text-foreground',
          )"
          @click="hideLoginEvents = !hideLoginEvents"
        >
          <EyeOff class="size-3.5" />
          <span>隐藏登录</span>
        </button>
      </div>
    </div>

    <!-- 筛选状态提示 -->
    <div
      v-if="searchQuery || activeCategory !== 'all' || hideLoginEvents"
      class="mb-4 flex items-center justify-between rounded-md border border-border bg-muted/50 px-3.5 py-2 text-xs text-muted-foreground"
    >
      <span>已筛选显示 <strong class="font-semibold tabular-nums text-foreground">{{ filteredLogs.length }}</strong> 条记录</span>
      <Button variant="link" size="sm" class="h-auto p-0 text-xs" @click="resetFilters">
        重置筛选
      </Button>
    </div>

    <!-- 错误提示 -->
    <Alert v-if="errorMsg" variant="destructive" class="mb-4">
      <AlertCircle class="size-4 shrink-0" />
      <AlertDescription>{{ errorMsg }}</AlertDescription>
    </Alert>

    <!-- 加载态 -->
    <div v-if="loading" class="flex items-center justify-center gap-2.5 py-20 text-sm text-muted-foreground">
      <Loader2 class="size-5 animate-spin text-primary" />
      <span>加载操作日志中...</span>
    </div>

    <!-- 空状态 -->
    <BaseEmptyState
      v-else-if="filteredLogs.length === 0 && !errorMsg"
      icon="clock"
      size="lg"
      dashed
      :title="searchQuery || activeCategory !== 'all' || hideLoginEvents ? '未找到符合条件的日志' : '暂无操作日志'"
      :description="searchQuery ? '尝试更换关键词或重置筛选条件' : '系统操作记录会自动归档于此'"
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

    <!-- 清晰 4 列结构化日志表（按日期分组，支持点击展开字段级变更明细） -->
    <Card v-else-if="filteredLogs.length > 0" class="gap-0 overflow-hidden py-0">
      <!-- 表头 -->
      <div class="hidden border-b border-border bg-muted/40 px-5 py-2.5 text-xs font-medium text-muted-foreground md:grid md:grid-cols-[64px_136px_108px_1fr] md:gap-4">
        <span>时间</span>
        <span>操作人</span>
        <span>操作类型</span>
        <span>变动内容</span>
      </div>

      <div v-for="group in groupedLogs" :key="group.dateKey" class="border-b border-border last:border-b-0">
        <!-- 日期分组栏 -->
        <div
          :class="cn(
            'day-header flex items-center justify-between border-b border-border/80 bg-muted/30 px-5 py-2 text-xs',
            group.isToday && 'is-today',
          )"
        >
          <div class="flex items-center gap-2 font-medium text-foreground">
            <span :class="cn('size-1.5 rounded-full', group.isToday ? 'bg-foreground' : 'bg-muted-foreground/50')" />
            <span>{{ group.dateTitle }}</span>
          </div>
          <span class="tabular-nums text-muted-foreground">{{ group.logs.length }} 条</span>
        </div>

        <!-- 当日结构化记录行 -->
        <div class="divide-y divide-border/70">
          <div v-for="log in group.logs" :key="log.id" class="transition-colors hover:bg-accent/25">
            <div class="grid grid-cols-1 items-center gap-2 px-5 py-3 md:grid-cols-[64px_136px_108px_1fr] md:gap-4">
              <!-- 时间 -->
              <span class="font-mono text-xs tabular-nums text-muted-foreground">
                {{ formatTime(log.createdAt) }}
              </span>

              <!-- 操作人 -->
              <div class="flex min-w-0 items-center gap-2">
                <UserAvatar :name="log.username" :seed="log.username" size="sm" />
                <span class="truncate text-sm font-medium text-foreground">{{ log.username }}</span>
              </div>

              <!-- 操作类型 -->
              <div>
                <BaseTag size="sm" :variant="toneVariant(getActionMeta(log.action).tone)">
                  {{ getActionMeta(log.action).label }}
                </BaseTag>
              </div>

              <!-- 变动内容（单行直给，不重复说三遍；带结构化变更的记录可展开看明细） -->
              <div class="flex min-w-0 items-center justify-between gap-3">
                <p
                  class="m-0 min-w-0 flex-1 truncate text-sm text-foreground/85"
                  :title="getAuditDisplaySummary(log.action, log.detail)"
                >
                  {{ getAuditDisplaySummary(log.action, log.detail) }}
                </p>

                <button
                  v-if="parseAuditPatchRecords(log.detail)"
                  type="button"
                  class="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  @click="toggleExpandLog(log.id)"
                >
                  <span>{{ expandedLogIds.has(log.id) ? '收起' : '明细' }}</span>
                  <ChevronDown
                    :class="cn('size-3.5 transition-transform duration-150', expandedLogIds.has(log.id) && 'rotate-180')"
                  />
                </button>
              </div>
            </div>

            <!-- 展开后的结构化字段变更明细 -->
            <div
              v-if="expandedLogIds.has(log.id) && parseAuditPatchRecords(log.detail)"
              class="border-t border-border/60 bg-muted/20 px-5 py-3 md:pl-[356px]"
            >
              <div class="flex flex-col gap-2 text-xs">
                <div
                  v-for="(rec, rIdx) in parseAuditPatchRecords(log.detail)"
                  :key="`${log.id}-${rec.personId || rIdx}`"
                  class="flex flex-col gap-1"
                >
                  <div class="font-medium text-foreground">{{ rec.personName }}</div>
                  <div
                    v-for="(chg, cIdx) in rec.changes"
                    :key="`${log.id}-${rIdx}-${cIdx}`"
                    class="flex flex-wrap items-center gap-2 text-muted-foreground"
                  >
                    <span class="min-w-12 text-foreground/75">{{ chg.fieldLabel }}：</span>
                    <span class="line-through opacity-75">{{ chg.oldValue }}</span>
                    <span>→</span>
                    <span class="font-medium text-foreground">{{ chg.newValue }}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 加载更多 -->
      <div v-if="hasMore" class="flex justify-center border-t border-border bg-muted/20 p-3.5">
        <BaseButton
          variant="secondary"
          size="sm"
          class="load-more-btn"
          :disabled="loadingMore"
          @click="handleLoadMore"
        >
          <Loader2 v-if="loadingMore" class="size-3.5 animate-spin" />
          {{ loadingMore ? '加载中...' : '加载更早记录' }}
        </BaseButton>
      </div>
    </Card>
  </div>
</template>
