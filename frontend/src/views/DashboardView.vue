<script setup lang="ts">
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Download,
  GitBranch,
  History,
  KeyRound,
  Loader2,
  Plus,
  Settings,
  ShieldCheck,
  Upload,
  UserCheck,
  Users,
} from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import {
  adminBackupDatabase,
  adminCheckConsistency,
  adminListUsers,
  type AdminUser,
  type ConsistencyReport,
} from '../api/admin'
import { listLogs, type AuditLogEntry } from '../api/audit'
import { isAdmin, isSuperAdmin } from '../api/auth'
import { listBranchSyncRequests } from '../api/branchStewardship'
import { listClaims, redeemClaimInvite } from '../api/claim'
import { getUserErrorMessage } from '../api/http'
import {
  createPublication,
  getPublicationActivity,
  listPublications,
  type PublicationSummary,
} from '../api/publication'
import { listReviews } from '../api/review'
import BaseButton from '../components/BaseButton.vue'
import BaseDialog from '../components/BaseDialog.vue'
import BaseEmptyState from '../components/BaseEmptyState.vue'
import BaseTag from '../components/BaseTag.vue'
import FeedbackStrip from '../components/FeedbackStrip.vue'
import PoeticHeader from '../components/PoeticHeader.vue'
import UserAvatar from '../components/UserAvatar.vue'
import { useFeedback } from '../composables/useFeedback'
import { blankPublication, defaultSettings } from '../data/sampleFamily'
import { useLexiconStore } from '../stores/lexicon'
import { useUiStore } from '../stores/ui'
import { auditToneToTagVariant, formatAuditLogDetail, getAuditActionMeta } from '../utils/auditFormat'

interface DashboardInboxItem {
  id: string
  kind: 'review' | 'sync' | 'claim'
  kindLabel: string
  pubId: number
  pubTitle: string
  summary: string
  createdAt: string
}

interface DailyActivityBucket {
  key: string
  shortLabel: string
  fullLabel: string
  total: number
  edits: number
  isToday: boolean
}

const router = useRouter()
const lexiconStore = useLexiconStore()
const uiStore = useUiStore()
const lexicon = computed(() => lexiconStore.lexicon)
const feedback = useFeedback()

const pubCount = ref(0)
const userCount = ref(0)
const users = ref<AdminUser[]>([])
const recentPubs = ref<PublicationSummary[]>([])
const activityLogs = ref<AuditLogEntry[]>([])
const inboxItems = ref<DashboardInboxItem[]>([])
const loading = ref(true)
const secondaryLoading = ref(false)
const pageError = ref<string | null>(null)

const activityFilter = ref<'edits' | 'all'>('edits')
const hoveredDayKey = ref<string | null>(null)

const checkingConsistency = ref(false)
const consistencyReport = ref<ConsistencyReport | null>(null)

const showRedeemDialog = ref(false)
const redeemCode = ref('')
const redeeming = ref(false)

async function loadSecondaryData(pubs: PublicationSummary[]) {
  secondaryLoading.value = true
  try {
    const tasks: Promise<void>[] = []

    // 1. 协同成员概览（管理员）
    if (isAdmin()) {
      tasks.push(
        adminListUsers(0, 5)
          .then(res => {
            userCount.value = res.total
            users.value = res.items
          })
          .catch(() => {
            userCount.value = 0
            users.value = []
          }),
      )

      // 2. 全站真实操作日志（驱动 14 天活跃图 + 近期动态流）
      tasks.push(
        listLogs(0, 80)
          .then(entries => {
            activityLogs.value = Array.isArray(entries) ? entries : []
            const hasEdits = activityLogs.value.some(e => getAuditActionMeta(e.action).category === 'publication')
            activityFilter.value = hasEdits ? 'edits' : 'all'
          })
          .catch(() => {
            activityLogs.value = []
          }),
      )
    } else if (pubs.length > 0) {
      // 普通成员拉取最近一部族谱的真实编修历程
      tasks.push(
        getPublicationActivity(pubs[0].id)
          .then(entries => {
            activityLogs.value = (entries || []).map((entry, idx) => ({
              id: entry.id ?? idx,
              username: entry.username,
              action: entry.action,
              detail: entry.detail,
              createdAt: entry.createdAt,
            }))
            activityFilter.value = 'all'
          })
          .catch(() => {
            activityLogs.value = []
          }),
      )
    }

    // 3. 待处理收件箱（取最近活跃且具备管理/所有权的最多 4 部族谱并行汇总）
    const manageablePubs = pubs.filter(p => isAdmin() || p.accessRole === 'OWNER').slice(0, 4)
    if (manageablePubs.length > 0) {
      tasks.push(
        Promise.allSettled(
          manageablePubs.map(async pub => {
            const collected: DashboardInboxItem[] = []
            const [reviewsRes, syncRes, claimsRes] = await Promise.allSettled([
              isAdmin() ? listReviews(pub.id, 'PENDING') : Promise.resolve([]),
              listBranchSyncRequests(pub.id),
              listClaims(pub.id),
            ])

            if (reviewsRes.status === 'fulfilled' && Array.isArray(reviewsRes.value)) {
              for (const r of reviewsRes.value.slice(0, 3)) {
                collected.push({
                  id: `review-${pub.id}-${r.id}`,
                  kind: 'review',
                  kindLabel: '资料审核',
                  pubId: pub.id,
                  pubTitle: pub.title || '未命名族谱',
                  summary: `${r.submitterName || '成员'} 提交了「${r.personName}」的资料修改`,
                  createdAt: r.createdAt,
                })
              }
            }

            if (syncRes.status === 'fulfilled' && Array.isArray(syncRes.value)) {
              for (const s of syncRes.value.filter(item => item.status === 'PENDING').slice(0, 2)) {
                collected.push({
                  id: `sync-${pub.id}-${s.id}`,
                  kind: 'sync',
                  kindLabel: '分支同步',
                  pubId: pub.id,
                  pubTitle: pub.title || '未命名族谱',
                  summary: s.summary || `分支族谱 #${s.branchPublicationId} 请求同步回主谱（v${s.targetRevision}）`,
                  createdAt: s.createdAt,
                })
              }
            }

            if (claimsRes.status === 'fulfilled' && Array.isArray(claimsRes.value)) {
              for (const c of claimsRes.value.filter(item => item.status === 'PENDING').slice(0, 2)) {
                collected.push({
                  id: `claim-${pub.id}-${c.id}`,
                  kind: 'claim',
                  kindLabel: '人物认领',
                  pubId: pub.id,
                  pubTitle: pub.title || '未命名族谱',
                  summary: `${c.nickname || c.username || '成员'} 申请认领「${c.personName}」`,
                  createdAt: c.createdAt,
                })
              }
            }

            return collected
          }),
        ).then(results => {
          const merged: DashboardInboxItem[] = []
          for (const res of results) {
            if (res.status === 'fulfilled') merged.push(...res.value)
          }
          merged.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
          inboxItems.value = merged.slice(0, 8)
        }),
      )
    } else {
      inboxItems.value = []
    }

    await Promise.allSettled(tasks)
  } finally {
    secondaryLoading.value = false
  }
}

async function loadDashboard() {
  loading.value = true
  pageError.value = null
  try {
    const pubs = await listPublications()
    pubCount.value = pubs.length
    recentPubs.value = pubs.slice(0, 6)
    await loadSecondaryData(pubs)
  } catch (e: unknown) {
    pageError.value = getUserErrorMessage(e, '加载失败，请检查后端服务是否正常运行')
    pubCount.value = 0
  } finally {
    loading.value = false
  }
}

onMounted(loadDashboard)

function openPublication(id: number) {
  router.push({ name: 'workbench', params: { id } })
}

function openInboxItem(item: DashboardInboxItem) {
  if (item.kind === 'review') {
    router.push({ name: 'admin-reviews', params: { pubId: item.pubId } })
    return
  }
  router.push({ name: 'workbench', params: { id: item.pubId } })
}

const backupLoading = ref(false)
async function handleBackup() {
  backupLoading.value = true
  try {
    await adminBackupDatabase()
    feedback.setStatus('数据库备份文件已开始下载。')
  } catch (err: unknown) {
    feedback.setError('备份失败: ' + getUserErrorMessage(err, '未知错误'))
  } finally {
    backupLoading.value = false
  }
}

async function handleConsistencyCheck() {
  if (checkingConsistency.value) return
  checkingConsistency.value = true
  try {
    consistencyReport.value = await adminCheckConsistency()
    if (consistencyReport.value.totalIssues === 0) {
      feedback.setStatus('数据一致性体检通过，未发现孤立记录或关系冲突。')
    } else {
      feedback.setError(`体检发现 ${consistencyReport.value.totalIssues} 项数据异常，建议进入对应族谱核查。`)
    }
  } catch (err: unknown) {
    feedback.setError('一致性检查失败: ' + getUserErrorMessage(err, '未知错误'))
  } finally {
    checkingConsistency.value = false
  }
}

async function handleRedeemClaimCode() {
  const code = redeemCode.value.trim()
  if (!code || redeeming.value) return
  redeeming.value = true
  try {
    const res = await redeemClaimInvite(code)
    redeemCode.value = ''
    showRedeemDialog.value = false
    feedback.setStatus(`已成功认领「${res.personName}」，正在刷新档案列表。`)
    await loadDashboard()
  } catch (err: unknown) {
    feedback.setError('认领码兑换失败: ' + getUserErrorMessage(err, '请检查认领码是否有效'))
  } finally {
    redeeming.value = false
  }
}

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function formatRelativeTime(dateStr?: string | null): string {
  if (!dateStr) return '未知时间'
  try {
    const date = new Date(dateStr)
    const now = new Date()
    const diffMs = now.getTime() - date.getTime()
    const diffMin = Math.floor(diffMs / 60000)
    if (diffMin < 1) return '刚刚'
    if (diffMin < 60) return `${diffMin} 分钟前`
    const diffHour = Math.floor(diffMin / 60)
    if (diffHour < 24) return `${diffHour} 小时前`
    const diffDay = Math.floor(diffHour / 24)
    if (diffDay < 30) return `${diffDay} 天前`
    return formatDate(dateStr)
  } catch {
    return formatDate(dateStr)
  }
}

function formatDate(dateStr: string) {
  const d = new Date(dateStr)
  return `${d.getMonth() + 1}月${d.getDate()}日`
}

const latestPub = computed(() => (recentPubs.value.length > 0 ? recentPubs.value[0] : null))
const quickJumpPubs = computed(() => recentPubs.value.slice(0, 5))
const visibleUsers = computed(() => users.value.slice(0, 4))
const hasMoreUsers = computed(() => users.value.length > visibleUsers.value.length)

/** 基于真实操作日志构建近 14 天活跃柱状图数据 */
const dailyActivity = computed<DailyActivityBucket[]>(() => {
  const now = new Date()
  const buckets: DailyActivityBucket[] = []
  const map = new Map<string, DailyActivityBucket>()

  for (let i = 13; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)
    const key = toLocalDateKey(d)
    const bucket: DailyActivityBucket = {
      key,
      shortLabel: `${d.getMonth() + 1}/${d.getDate()}`,
      fullLabel: `${d.getMonth() + 1}月${d.getDate()}日`,
      total: 0,
      edits: 0,
      isToday: i === 0,
    }
    buckets.push(bucket)
    map.set(key, bucket)
  }

  for (const entry of activityLogs.value) {
    if (!entry.createdAt) continue
    const parsed = new Date(entry.createdAt)
    if (Number.isNaN(parsed.getTime())) continue
    const bucket = map.get(toLocalDateKey(parsed))
    if (!bucket) continue
    bucket.total += 1
    if (getAuditActionMeta(entry.action).category === 'publication') {
      bucket.edits += 1
    }
  }

  return buckets
})

const maxDailyTotal = computed(() => Math.max(1, ...dailyActivity.value.map(b => b.total)))
const total14dActions = computed(() => dailyActivity.value.reduce((sum, b) => sum + b.total, 0))
const total14dEdits = computed(() => dailyActivity.value.reduce((sum, b) => sum + b.edits, 0))
const activeBucket = computed(() => dailyActivity.value.find(b => b.key === hoveredDayKey.value) ?? null)

const visibleActivityLogs = computed(() => {
  const source =
    activityFilter.value === 'edits'
      ? activityLogs.value.filter(entry => getAuditActionMeta(entry.action).category === 'publication')
      : activityLogs.value
  return source.slice(0, 8)
})

function getBarHeightStyle(count: number): Record<string, string> {
  if (count <= 0) return { height: '4px' }
  const pct = Math.max(14, Math.round((count / maxDailyTotal.value) * 100))
  return { height: `${pct}%` }
}

function getTitleInitial(title?: string | null): string {
  const cleaned = (title || '').trim()
  if (!cleaned) return '谱'
  const shiIndex = cleaned.indexOf('氏')
  if (shiIndex > 0) return cleaned.charAt(shiIndex - 1)
  return cleaned[0]
}

const showCreateDialog = ref(false)
const newTitle = ref('')
const newSubtitle = ref('')

async function handleCreateFromDashboard() {
  const title = newTitle.value.trim() || '未命名族谱'
  try {
    const id = await createPublication(
      { ...blankPublication, title, subtitle: newSubtitle.value.trim() },
      defaultSettings,
      title,
    )
    router.push({ name: 'workbench', params: { id } })
  } catch (err: unknown) {
    feedback.setError('创建失败: ' + getUserErrorMessage(err, '未知错误'))
  }
}
</script>

<template>
  <div class="w-full">
    <FeedbackStrip :statusMessage="feedback.statusMessage.value" :errorMessage="feedback.errorMessage.value" @dismiss="feedback.dismiss" />

    <PoeticHeader
      :title="lexicon.dashboard.headerTitle"
      :badge="!loading && pubCount > 0 ? `${pubCount} 部族谱` : undefined"
    >
      <template #extra>
        <BaseButton variant="secondary" size="sm" @click="showRedeemDialog = true">
          <KeyRound class="size-3.5" />
          输入认领码
        </BaseButton>
        <BaseButton variant="primary" size="sm" @click="showCreateDialog = true">
          <Plus class="size-3.5" />
          {{ lexicon.dashboard.quickActionTitle }}
        </BaseButton>
      </template>
    </PoeticHeader>

    <div v-if="loading" class="flex flex-col items-center justify-center gap-3 py-20 text-sm text-muted-foreground">
      <Loader2 class="size-5 animate-spin text-primary" />
      <p class="m-0">正在读取工作台动态...</p>
    </div>

    <div v-else-if="pageError" class="mx-auto max-w-md py-12">
      <Card>
        <CardContent class="flex flex-col items-center gap-3 py-6 text-center">
          <AlertCircle class="size-9 text-destructive" />
          <h2 class="m-0 text-lg font-semibold text-foreground">加载失败</h2>
          <p class="m-0 text-sm text-muted-foreground">{{ pageError }}</p>
          <BaseButton variant="secondary" class="mt-2" @click="loadDashboard">重试</BaseButton>
        </CardContent>
      </Card>
    </div>

    <div v-else-if="pubCount > 0" class="flex flex-col gap-5">
      <!-- 顶部单行「继续上次编撰」工作横条（零留白、4 个高频子视图直达） -->
      <div
        v-if="latestPub"
        class="flex flex-col justify-between gap-3 rounded-xl border border-border bg-card px-5 py-3.5 lg:flex-row lg:items-center"
      >
        <div class="flex min-w-0 items-center gap-3">
          <div
            class="flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-muted/60 font-serif text-sm font-semibold text-foreground"
            aria-hidden="true"
          >
            {{ getTitleInitial(latestPub.title) }}
          </div>
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <Badge variant="secondary" size="sm">{{ lexicon.dashboard.heroLabel }}</Badge>
              <span class="truncate font-serif text-base font-semibold text-foreground">
                {{ latestPub.title || '未命名族谱' }}
              </span>
              <span class="font-mono text-xs tabular-nums text-muted-foreground">v{{ latestPub.revision }}</span>
            </div>
            <p class="mt-0.5 mb-0 truncate text-xs text-muted-foreground">
              {{ formatRelativeTime(latestPub.updatedAt) }}更新
              <span v-if="latestPub.lastUpdatedBy">· 由 {{ latestPub.lastUpdatedBy }} 修订</span>
              <span v-if="latestPub.subtitle">· {{ latestPub.subtitle }}</span>
            </p>
          </div>
        </div>

        <div class="flex shrink-0 flex-wrap items-center gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            @click="router.push({ name: 'book-editor-publication', params: { publicationId: latestPub.id } })"
          >
            <BookOpen class="size-3.5" />
            出版导出
          </Button>
          <Button
            variant="ghost"
            size="sm"
            @click="router.push({ name: 'publication-stats', params: { id: latestPub.id } })"
          >
            <BarChart3 class="size-3.5" />
            世系统计
          </Button>
          <Button
            variant="ghost"
            size="sm"
            @click="router.push({ name: 'publication-activity', params: { id: latestPub.id } })"
          >
            <History class="size-3.5" />
            编修历程
          </Button>
          <span class="mx-0.5 hidden h-4 w-px bg-border sm:inline-block" aria-hidden="true" />
          <Button variant="outline" size="sm" class="font-medium" @click="openPublication(latestPub.id)">
            继续编撰
            <ArrowRight class="size-3.5" />
          </Button>
        </div>
      </div>

      <!-- 主工作区：左 8 列（14 天活跃图 + 真实动态流），右 4 列（待办收件箱 + 最近族谱 + 运维/工具） -->
      <div class="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <!-- 左侧：编修节奏与真实动态 -->
        <div class="flex flex-col gap-5 lg:col-span-8">
          <!-- 近 14 天编修活跃图（真实日志聚合，原生黑白灰柱状图） -->
          <Card class="gap-0 py-0">
            <CardHeader class="flex-row flex-wrap items-center justify-between gap-2 border-b border-border py-3.5">
              <div>
                <CardTitle class="font-sans text-sm font-semibold text-foreground">近 14 天活跃趋势</CardTitle>
                <p class="mt-0.5 mb-0 text-xs text-muted-foreground tabular-nums">
                  <template v-if="activeBucket">
                    {{ activeBucket.fullLabel }}：共 {{ activeBucket.total }} 次操作（含 {{ activeBucket.edits }} 次谱牒修订）
                  </template>
                  <template v-else>
                    14 天共 {{ total14dActions }} 次记录 · 其中谱牒修订 {{ total14dEdits }} 次
                  </template>
                </p>
              </div>
              <div class="flex items-center gap-3 text-xs text-muted-foreground">
                <span class="inline-flex items-center gap-1.5">
                  <span class="size-2 rounded-xs bg-foreground" />
                  操作频次
                </span>
              </div>
            </CardHeader>

            <CardContent class="py-4">
              <div
                class="flex h-28 items-end gap-1.5 sm:gap-2"
                role="img"
                aria-label="近 14 天系统编修活跃柱状图"
                @mouseleave="hoveredDayKey = null"
              >
                <div
                  v-for="bucket in dailyActivity"
                  :key="bucket.key"
                  class="group flex h-full flex-1 flex-col items-center justify-end gap-1"
                  :title="`${bucket.fullLabel}：${bucket.total} 次操作（含 ${bucket.edits} 次谱牒修订）`"
                  @mouseenter="hoveredDayKey = bucket.key"
                >
                  <div
                    :class="cn(
                      'w-full rounded-t-[3px] transition-colors duration-150',
                      bucket.total > 0
                        ? hoveredDayKey === bucket.key || bucket.isToday
                          ? 'bg-foreground'
                          : 'bg-foreground/75 group-hover:bg-foreground'
                        : 'bg-muted',
                    )"
                    :style="getBarHeightStyle(bucket.total)"
                  />
                </div>
              </div>
              <div class="mt-2 flex items-center justify-between font-mono text-[11px] tabular-nums text-muted-foreground">
                <span>{{ dailyActivity[0]?.shortLabel }}</span>
                <span>{{ dailyActivity[6]?.shortLabel }}</span>
                <span>今天</span>
              </div>
            </CardContent>
          </Card>

          <!-- 最新编修动态流（零卡片嵌套、紧凑可读） -->
          <Card class="gap-0 py-0">
            <CardHeader class="flex-row flex-wrap items-center justify-between gap-2 border-b border-border py-3.5">
              <div class="flex items-center gap-2">
                <CardTitle class="font-sans text-sm font-semibold text-foreground">近期编修动态</CardTitle>
                <span v-if="secondaryLoading" class="text-xs text-muted-foreground">同步中...</span>
              </div>

              <div class="flex items-center gap-2">
                <div
                  v-if="isAdmin()"
                  class="inline-flex items-center rounded-md border border-border bg-muted/60 p-0.5 text-xs"
                  role="tablist"
                  aria-label="动态筛选"
                >
                  <button
                    type="button"
                    role="tab"
                    :aria-selected="activityFilter === 'edits'"
                    :class="cn(
                      'cursor-pointer rounded-sm px-2 py-0.5 font-medium transition-colors',
                      activityFilter === 'edits'
                        ? 'bg-card text-foreground shadow-2xs'
                        : 'text-muted-foreground hover:text-foreground',
                    )"
                    @click="activityFilter = 'edits'"
                  >
                    仅看编修
                  </button>
                  <button
                    type="button"
                    role="tab"
                    :aria-selected="activityFilter === 'all'"
                    :class="cn(
                      'cursor-pointer rounded-sm px-2 py-0.5 font-medium transition-colors',
                      activityFilter === 'all'
                        ? 'bg-card text-foreground shadow-2xs'
                        : 'text-muted-foreground hover:text-foreground',
                    )"
                    @click="activityFilter = 'all'"
                  >
                    全部记录
                  </button>
                </div>

                <Button
                  v-if="isAdmin()"
                  variant="ghost"
                  size="sm"
                  class="h-7 px-2 text-xs"
                  @click="router.push({ name: 'admin-logs' })"
                >
                  完整日志
                  <ChevronRight class="size-3.5" />
                </Button>
                <Button
                  v-else-if="latestPub"
                  variant="ghost"
                  size="sm"
                  class="h-7 px-2 text-xs"
                  @click="router.push({ name: 'publication-activity', params: { id: latestPub.id } })"
                >
                  全部历程
                  <ChevronRight class="size-3.5" />
                </Button>
              </div>
            </CardHeader>

            <CardContent class="px-0">
              <div v-if="visibleActivityLogs.length > 0" class="divide-y divide-border">
                <div
                  v-for="entry in visibleActivityLogs"
                  :key="entry.id"
                  class="flex items-start justify-between gap-3 px-5 py-3 transition-colors hover:bg-accent/30"
                >
                  <div class="flex min-w-0 flex-1 items-start gap-3">
                    <UserAvatar :name="entry.username || '成员'" size="sm" class="mt-0.5 shrink-0" />
                    <div class="min-w-0 flex-1">
                      <div class="flex flex-wrap items-center gap-1.5 text-sm">
                        <span class="font-medium text-foreground">{{ entry.username || '系统' }}</span>
                        <span class="text-muted-foreground">{{ getAuditActionMeta(entry.action).narrative }}</span>
                        <BaseTag size="sm" :variant="auditToneToTagVariant(getAuditActionMeta(entry.action).tone)">
                          {{ getAuditActionMeta(entry.action).label }}
                        </BaseTag>
                      </div>
                      <p
                        v-if="entry.detail"
                        class="mt-1 mb-0 truncate text-xs text-muted-foreground"
                        :title="formatAuditLogDetail(entry.detail)"
                      >
                        {{ formatAuditLogDetail(entry.detail) }}
                      </p>
                    </div>
                  </div>
                  <span class="shrink-0 pt-0.5 text-xs tabular-nums text-muted-foreground whitespace-nowrap">
                    {{ formatRelativeTime(entry.createdAt) }}
                  </span>
                </div>
              </div>
              <div v-else class="px-5 py-8">
                <BaseEmptyState
                  size="sm"
                  title="暂无符合条件的动态记录"
                  description="在世系画布中保存修订或新增族谱后，这里会实时记录最新动态。"
                />
              </div>
            </CardContent>
          </Card>
        </div>

        <!-- 右侧：待办收件箱 + 最近访问 + 系统运维工具 -->
        <div class="flex flex-col gap-5 lg:col-span-4">
          <!-- 待处理事项（行动收件箱） -->
          <Card class="gap-0 py-0">
            <CardHeader class="flex-row items-center justify-between border-b border-border py-3.5">
              <div class="flex items-center gap-2">
                <CardTitle class="font-sans text-sm font-semibold text-foreground">待处理事项</CardTitle>
                <Badge :variant="inboxItems.length > 0 ? 'warning' : 'secondary'" size="sm">
                  {{ inboxItems.length }}
                </Badge>
              </div>
              <Button
                v-if="isAdmin() && latestPub"
                variant="ghost"
                size="sm"
                class="h-7 px-2 text-xs"
                @click="router.push({ name: 'admin-reviews', params: { pubId: latestPub.id } })"
              >
                审核中心
                <ChevronRight class="size-3.5" />
              </Button>
            </CardHeader>

            <CardContent class="px-0">
              <div v-if="inboxItems.length > 0" class="divide-y divide-border">
                <button
                  v-for="item in inboxItems"
                  :key="item.id"
                  type="button"
                  class="group flex w-full cursor-pointer items-start justify-between gap-2.5 px-5 py-3 text-left transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/30"
                  @click="openInboxItem(item)"
                >
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5">
                      <GitBranch v-if="item.kind === 'sync'" class="size-3.5 shrink-0 text-muted-foreground" />
                      <UserCheck v-else-if="item.kind === 'claim'" class="size-3.5 shrink-0 text-muted-foreground" />
                      <ShieldCheck v-else class="size-3.5 shrink-0 text-muted-foreground" />
                      <span class="text-xs font-medium text-foreground">{{ item.kindLabel }}</span>
                      <span class="truncate text-xs text-muted-foreground">· {{ item.pubTitle }}</span>
                    </div>
                    <p class="mt-1 mb-0 line-clamp-1 text-xs text-muted-foreground">{{ item.summary }}</p>
                  </div>
                  <ChevronRight class="mt-0.5 size-3.5 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                </button>
              </div>

              <div v-else class="flex items-center gap-3 px-5 py-4 text-xs text-muted-foreground">
                <CheckCircle2 class="size-4 shrink-0 text-success" />
                <span>当前无待审核资料、分支同步或认领申请。</span>
              </div>
            </CardContent>
          </Card>

          <!-- 最近访问的族谱（紧凑单行直达） -->
          <Card class="gap-0 py-0">
            <CardHeader class="flex-row items-center justify-between border-b border-border py-3.5">
              <div class="flex items-center gap-2">
                <CardTitle class="font-sans text-sm font-semibold text-foreground">最近访问</CardTitle>
                <span class="text-xs tabular-nums text-muted-foreground">
                  {{ lexicon.dashboard.statPubsLabel }} {{ pubCount }}
                </span>
              </div>
              <Button variant="ghost" size="sm" class="h-7 px-2 text-xs" @click="router.push({ name: 'publications' })">
                全部
                <ChevronRight class="size-3.5" />
              </Button>
            </CardHeader>

            <CardContent class="px-0">
              <div class="divide-y divide-border">
                <button
                  v-for="pub in quickJumpPubs"
                  :key="pub.id"
                  type="button"
                  class="group flex w-full cursor-pointer items-center justify-between gap-2.5 px-5 py-2.5 text-left transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/30"
                  @click="openPublication(pub.id)"
                >
                  <div class="flex min-w-0 flex-1 items-center gap-2.5">
                    <span
                      class="flex size-7 shrink-0 items-center justify-center rounded-md border border-border bg-muted/50 font-serif text-xs font-semibold text-foreground"
                      aria-hidden="true"
                    >
                      {{ getTitleInitial(pub.title) }}
                    </span>
                    <div class="min-w-0 flex-1">
                      <div class="truncate text-sm font-medium text-foreground group-hover:text-primary">
                        {{ pub.title || '未命名族谱' }}
                      </div>
                      <div class="flex items-center gap-1.5 text-[11px] tabular-nums text-muted-foreground">
                        <span class="font-mono">v{{ pub.revision }}</span>
                        <span>·</span>
                        <span>{{ formatRelativeTime(pub.updatedAt) }}</span>
                      </div>
                    </div>
                  </div>
                  <ChevronRight class="size-3.5 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                </button>
              </div>
            </CardContent>
          </Card>

          <!-- 系统健康与快捷工具 -->
          <Card class="gap-0 py-0">
            <CardHeader class="border-b border-border py-3.5">
              <CardTitle class="font-sans text-sm font-semibold text-foreground">
                {{ isAdmin() ? '团队与运维工具' : '常用工具' }}
              </CardTitle>
            </CardHeader>

            <CardContent class="divide-y divide-border px-0">
              <template v-if="isAdmin()">
                <!-- 协同成员 -->
                <button
                  type="button"
                  class="group flex w-full cursor-pointer items-center justify-between gap-3 px-5 py-3 text-left transition-colors hover:bg-accent/40"
                  @click="router.push({ name: 'admin-users' })"
                >
                  <div class="flex min-w-0 items-center gap-2.5">
                    <Users class="size-4 shrink-0 text-muted-foreground" />
                    <div>
                      <div class="text-sm font-medium text-foreground">{{ lexicon.dashboard.statUsersLabel }}</div>
                      <div class="text-xs tabular-nums text-muted-foreground">共 {{ userCount }} 位系统成员</div>
                    </div>
                  </div>
                  <div v-if="visibleUsers.length > 0" class="flex shrink-0 items-center -space-x-1.5">
                    <UserAvatar
                      v-for="user in visibleUsers"
                      :key="user.id"
                      class="ring-2 ring-card"
                      :src="user.avatarUrl"
                      :name="user.nickname || user.username"
                      :seed="user.username"
                      size="sm"
                    />
                    <span
                      v-if="hasMoreUsers"
                      class="flex size-6 items-center justify-center rounded-full border border-border bg-muted text-[11px] text-muted-foreground ring-2 ring-card"
                    >
                      +
                    </span>
                  </div>
                  <ChevronRight v-else class="size-3.5 shrink-0 text-muted-foreground" />
                </button>

                <!-- 数据一致性体检 -->
                <div class="flex items-center justify-between gap-3 px-5 py-3">
                  <div class="flex min-w-0 items-center gap-2.5">
                    <ShieldCheck class="size-4 shrink-0 text-muted-foreground" />
                    <div class="min-w-0">
                      <div class="text-sm font-medium text-foreground">数据一致性体检</div>
                      <div class="truncate text-xs text-muted-foreground">
                        <template v-if="consistencyReport">
                          {{ consistencyReport.totalIssues === 0 ? '通过 · 未发现异常' : `发现 ${consistencyReport.totalIssues} 项异常` }}
                        </template>
                        <template v-else>核查人物与关系完整性</template>
                      </div>
                    </div>
                  </div>
                  <Button variant="outline" size="sm" class="h-7 px-2.5 text-xs" :disabled="checkingConsistency" @click="handleConsistencyCheck">
                    {{ checkingConsistency ? '检查中...' : '立即体检' }}
                  </Button>
                </div>

                <!-- 数据库备份（仅超管） -->
                <div v-if="isSuperAdmin()" class="flex items-center justify-between gap-3 px-5 py-3">
                  <div class="flex min-w-0 items-center gap-2.5">
                    <Download class="size-4 shrink-0 text-muted-foreground" />
                    <div class="min-w-0">
                      <div class="text-sm font-medium text-foreground">{{ lexicon.dashboard.backupTitle }}</div>
                      <div class="truncate text-xs text-muted-foreground">导出完整 SQL 归档备份</div>
                    </div>
                  </div>
                  <Button variant="outline" size="sm" class="h-7 px-2.5 text-xs" :disabled="backupLoading" @click="handleBackup">
                    {{ backupLoading ? '备份中...' : '下载备份' }}
                  </Button>
                </div>
              </template>

              <template v-else>
                <button
                  type="button"
                  class="flex w-full cursor-pointer items-center justify-between gap-3 px-5 py-3 text-left transition-colors hover:bg-accent/40"
                  @click="router.push({ name: 'publications' })"
                >
                  <div class="flex items-center gap-2.5">
                    <BookOpen class="size-4 shrink-0 text-muted-foreground" />
                    <div>
                      <div class="text-sm font-medium text-foreground">浏览经典世系范本</div>
                      <div class="text-xs text-muted-foreground">从内置朝代世系一键拓印建谱</div>
                    </div>
                  </div>
                  <ChevronRight class="size-3.5 shrink-0 text-muted-foreground" />
                </button>
                <button
                  type="button"
                  class="flex w-full cursor-pointer items-center justify-between gap-3 px-5 py-3 text-left transition-colors hover:bg-accent/40"
                  @click="uiStore.openSettingsDialog()"
                >
                  <div class="flex items-center gap-2.5">
                    <Settings class="size-4 shrink-0 text-muted-foreground" />
                    <div>
                      <div class="text-sm font-medium text-foreground">账户设置</div>
                      <div class="text-xs text-muted-foreground">修改头像、昵称与登录密码</div>
                    </div>
                  </div>
                  <ChevronRight class="size-3.5 shrink-0 text-muted-foreground" />
                </button>
              </template>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>

    <!-- 空状态欢迎页 -->
    <div v-else class="mx-auto max-w-xl py-10">
      <Card>
        <CardContent class="flex flex-col items-center gap-4 py-10 text-center">
          <div class="flex size-12 items-center justify-center rounded-lg bg-primary font-serif text-xl font-semibold text-primary-foreground">
            {{ lexicon.logo.seal }}
          </div>
          <h2 class="m-0 text-xl font-semibold text-foreground">{{ lexicon.dashboard.welcomeTitle }}</h2>
          <p class="m-0 max-w-md text-sm leading-relaxed text-muted-foreground">{{ lexicon.dashboard.welcomeDesc }}</p>
          <div class="mt-2 flex flex-wrap items-center justify-center gap-2.5">
            <BaseButton variant="secondary" @click="showCreateDialog = true">
              <Plus class="size-4" />
              创建第一个族谱
            </BaseButton>
            <BaseButton @click="router.push({ name: 'publications' })">
              浏览示例模板
            </BaseButton>
            <BaseButton variant="ghost" @click="router.push({ name: 'publications' })">
              <Upload class="size-4" />
              导入族谱数据
            </BaseButton>
          </div>
        </CardContent>
      </Card>
    </div>

    <!-- 创建新族谱弹窗 -->
    <BaseDialog :visible="showCreateDialog" title="创建新族谱" maxWidth="440px" @update:visible="showCreateDialog = $event">
      <p class="m-0 mb-4 text-sm text-muted-foreground">输入族谱名称后即可进入世系画布开始编撰。</p>
      <div class="flex flex-col gap-3.5">
        <div class="flex flex-col gap-1.5">
          <Label for="dashboard-pub-title">族谱名称</Label>
          <Input
            id="dashboard-pub-title"
            v-model="newTitle"
            placeholder="例如：史氏族谱"
            @keyup.enter="handleCreateFromDashboard"
          />
        </div>
        <div class="flex flex-col gap-1.5">
          <Label for="dashboard-pub-subtitle">副标题（可选）</Label>
          <Input
            id="dashboard-pub-subtitle"
            v-model="newSubtitle"
            placeholder="例如：卷一 · 世系总图"
            @keyup.enter="handleCreateFromDashboard"
          />
        </div>
      </div>
      <template #footer>
        <BaseButton variant="ghost" @click="showCreateDialog = false">取消</BaseButton>
        <BaseButton variant="primary" @click="handleCreateFromDashboard">创建</BaseButton>
      </template>
    </BaseDialog>

    <!-- 认领码兑换弹窗 -->
    <BaseDialog :visible="showRedeemDialog" title="输入人物认领码" maxWidth="420px" @update:visible="showRedeemDialog = $event">
      <p class="m-0 mb-4 text-sm text-muted-foreground">输入族谱管理者提供的 8 位认领码，关联对应人物档案并获得协同权限。</p>
      <div class="flex flex-col gap-1.5">
        <Label for="dashboard-redeem-code">认领码</Label>
        <Input
          id="dashboard-redeem-code"
          v-model="redeemCode"
          placeholder="请输入 8 位认领码"
          @keyup.enter="handleRedeemClaimCode"
        />
      </div>
      <template #footer>
        <BaseButton variant="ghost" @click="showRedeemDialog = false">取消</BaseButton>
        <BaseButton variant="primary" :disabled="redeeming || !redeemCode.trim()" @click="handleRedeemClaimCode">
          {{ redeeming ? '兑换中...' : '确认认领' }}
        </BaseButton>
      </template>
    </BaseDialog>
  </div>
</template>
