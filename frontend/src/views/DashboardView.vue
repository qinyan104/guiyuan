<script setup lang="ts">
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  BookMarked,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Download,
  GitBranch,
  Loader2,
  Plus,
  ShieldCheck,
  Star,
  Upload,
  UserCheck,
} from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { adminBackupDatabase, adminCheckConsistency, type ConsistencyReport } from '../api/admin'
import { listLogs, type AuditLogEntry } from '../api/audit'
import { isAdmin, isSuperAdmin } from '../api/auth'
import { isDesktopMode } from '../api/desktopMode'
import { listBranchSyncRequests } from '../api/branchStewardship'
import { listClaims } from '../api/claim'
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
import { usePinnedPublications } from '../features/publications/pinnedPublications'
import { useActivePublicationStore } from '../stores/activePublication'
import { useLexiconStore } from '../stores/lexicon'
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

const router = useRouter()
const lexiconStore = useLexiconStore()
const activePublicationStore = useActivePublicationStore()
const lexicon = computed(() => lexiconStore.lexicon)
const feedback = useFeedback()

const pubCount = ref(0)
const allPubs = ref<PublicationSummary[]>([])
const { isPinned, sortWithPinnedFirst } = usePinnedPublications()
const recentPubs = computed(() => sortWithPinnedFirst(allPubs.value).slice(0, 5))
const activityLogs = ref<AuditLogEntry[]>([])
const inboxItems = ref<DashboardInboxItem[]>([])
const loading = ref(true)
const secondaryLoading = ref(false)
const pageError = ref<string | null>(null)
const creating = ref(false)

const activityFilter = ref<'edits' | 'all'>('edits')
const maintenanceOpen = ref(false)

const checkingConsistency = ref(false)
const consistencyReport = ref<ConsistencyReport | null>(null)
const backupLoading = ref(false)

const showCreateDialog = ref(false)
const newTitle = ref('')
const newSubtitle = ref('')
const dialogError = ref('')

async function loadSecondaryData(pubs: PublicationSummary[]) {
  if (isDesktopMode()) {
    activityLogs.value = []
    inboxItems.value = []
    secondaryLoading.value = false
    return
  }
  secondaryLoading.value = true
  try {
    const tasks: Promise<void>[] = []

    if (isAdmin()) {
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

    const manageablePubs = pubs.filter(p => isAdmin() || p.accessRole === 'OWNER').slice(0, 4)
    if (manageablePubs.length > 0) {
      tasks.push(
        Promise.allSettled(
          manageablePubs.map(async pub => {
            const collected: DashboardInboxItem[] = []
            const [reviewsRes, syncRes, claimsRes] = await Promise.allSettled([
              isAdmin() ? listReviews(pub.id, 'pending') : Promise.resolve([]),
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
                  summary: s.summary || `分支族谱 #${s.branchPublicationId} 请求同步回主谱`,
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
          inboxItems.value = merged.slice(0, 6)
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
    activePublicationStore.syncPublications(pubs)
    pubCount.value = pubs.length
    allPubs.value = pubs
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
  activePublicationStore.setActivePublication(id)
  router.push({ name: 'workbench', params: { id } })
}

function openInboxItem(item: DashboardInboxItem) {
  activePublicationStore.setActivePublication(item.pubId)
  if (item.kind === 'review') {
    router.push({ name: 'admin-reviews', params: { pubId: item.pubId } })
    return
  }
  router.push({ name: 'workbench', params: { id: item.pubId } })
}

async function handleBackup() {
  backupLoading.value = true
  try {
    await adminBackupDatabase()
    feedback.setStatus(
      isDesktopMode() ? '完整备份文件已开始下载（含数据库与全部照片）。' : '数据库 SQL 文件已开始下载（不含照片）。',
    )
  } catch (err: unknown) {
    feedback.setError('下载备份失败: ' + getUserErrorMessage(err, '未知错误'))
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

function formatRelativeTime(dateStr?: string | null): string {
  if (!dateStr) return ''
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
    return `${date.getMonth() + 1}月${date.getDate()}日`
  } catch {
    return ''
  }
}

const latestPub = computed(() => (recentPubs.value.length > 0 ? recentPubs.value[0] : null))

const edits14dCount = computed(() => {
  const cutoff = Date.now() - 14 * 86400000
  return activityLogs.value.filter(entry => {
    if (!entry.createdAt) return false
    const t = new Date(entry.createdAt).getTime()
    return !Number.isNaN(t) && t >= cutoff && getAuditActionMeta(entry.action).category === 'publication'
  }).length
})

const visibleActivityLogs = computed(() => {
  const source =
    activityFilter.value === 'edits'
      ? activityLogs.value.filter(entry => getAuditActionMeta(entry.action).category === 'publication')
      : activityLogs.value
  return source.slice(0, 8)
})

async function handleCreateFromDashboard() {
  if (creating.value) return
  creating.value = true
  const title = newTitle.value.trim() || '未命名族谱'
  try {
    const id = await createPublication(
      { ...blankPublication, title, subtitle: newSubtitle.value.trim() },
      defaultSettings,
      title,
    )
    router.push({ name: 'workbench', params: { id } })
  } catch (err: unknown) {
    dialogError.value = '创建失败: ' + getUserErrorMessage(err, '未知错误')
  } finally {
    creating.value = false
  }
}
</script>

<template>
  <div class="tone-dash w-full">
    <FeedbackStrip :statusMessage="feedback.statusMessage.value" :errorMessage="feedback.errorMessage.value" @dismiss="feedback.dismiss" />

    <!-- 顶栏：单一主 CTA，不重复塞入认领码 -->
    <PoeticHeader :title="lexicon.dashboard.headerTitle">
      <template #extra>
        <BaseButton variant="primary" size="sm" @click="dialogError = ''; showCreateDialog = true">
          <Plus :stroke-width="1.5" class="size-3.5" />
          {{ lexicon.dashboard.quickActionTitle }}
        </BaseButton>
      </template>
    </PoeticHeader>

    <div v-if="loading" class="flex items-center justify-center gap-2.5 py-24 text-sm text-[var(--tone-ink-faint)]">
      <Loader2 :stroke-width="1.5" class="size-4 animate-spin" />
      <span>加载中...</span>
    </div>

    <div v-else-if="pageError" class="tone-empty-panel mx-auto flex max-w-md flex-col items-center gap-3 py-12 text-center">
      <AlertCircle :stroke-width="1.5" class="size-8 text-[var(--tone-danger)]" />
      <h2 class="m-0 text-base font-medium text-[var(--tone-ink)]">加载失败</h2>
      <p class="m-0 text-sm text-[var(--tone-ink-muted)]">{{ pageError }}</p>
      <BaseButton variant="secondary" size="sm" class="mt-1" @click="loadDashboard">重试</BaseButton>
    </div>

    <div v-else-if="pubCount > 0" class="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
      <!-- 左栏：主工作流（继续编撰 + 近期动态） -->
      <div class="flex min-w-0 flex-col gap-8">
        <!-- ① 核心焦点：继续上次编撰 -->
        <section v-if="latestPub" class="tone-hero-strip flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div class="min-w-0">
            <div class="tone-meta-label">继续编撰</div>
            <div class="mt-1 flex flex-wrap items-baseline gap-2.5">
              <h2 class="tone-hero-title m-0 truncate">{{ latestPub.title || '未命名族谱' }}</h2>
              <span v-if="latestPub.updatedAt" class="tone-meta-time tabular-nums">
                {{ formatRelativeTime(latestPub.updatedAt) }}更新
              </span>
            </div>
          </div>

          <div class="flex shrink-0 flex-wrap items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              class="tone-subtle-link"
              @click="router.push({ name: 'book-editor-publication', params: { publicationId: latestPub.id } })"
            >
              <BookOpen :stroke-width="1.5" class="size-3.5" />
              出版导出
            </Button>
            <Button
              variant="ghost"
              size="sm"
              class="tone-subtle-link"
              @click="router.push({ name: 'publication-stats', params: { id: latestPub.id } })"
            >
              <BarChart3 :stroke-width="1.5" class="size-3.5" />
              世系统计
            </Button>
            <Button variant="outline" size="sm" class="tone-primary-outline" @click="openPublication(latestPub.id)">
              打开画布
              <ArrowRight :stroke-width="1.5" class="size-3.5" />
            </Button>
          </div>
        </section>

        <!-- ② 唯一主信息流：近期动态（离线单机模式隐藏） -->
        <section v-if="!isDesktopMode()" class="flex flex-col gap-3">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="flex flex-wrap items-baseline gap-2.5">
              <h3 class="tone-section-title m-0">近期动态</h3>
              <span v-if="!secondaryLoading && edits14dCount > 0" class="tone-meta-time tabular-nums">
                近 14 天 {{ edits14dCount }} 次修订
              </span>
              <span v-else-if="secondaryLoading" class="tone-meta-time">同步中...</span>
            </div>

            <div class="flex flex-wrap items-start gap-2">
              <div v-if="isAdmin()" class="tone-segmented" role="tablist" aria-label="动态筛选">
                <button
                  data-slot="tab-item"
                  type="button"
                  role="tab"
                  :aria-selected="activityFilter === 'edits'"
                  :class="cn('tone-btn tone-segment-btn tone-focus', activityFilter === 'edits' && 'is-active')"
                  @click="activityFilter = 'edits'"
                >
                  仅看编修
                </button>
                <button
                  data-slot="tab-item"
                  type="button"
                  role="tab"
                  :aria-selected="activityFilter === 'all'"
                  :class="cn('tone-btn tone-segment-btn tone-focus', activityFilter === 'all' && 'is-active')"
                  @click="activityFilter = 'all'"
                >
                  全部
                </button>
              </div>

              <Button
                v-if="isAdmin()"
                variant="ghost"
                size="sm"
                class="tone-subtle-link h-8 px-2"
                @click="router.push({ name: 'admin-logs' })"
              >
                完整日志
                <ChevronRight :stroke-width="1.5" class="size-3.5" />
              </Button>
              <Button
                v-else-if="latestPub"
                variant="ghost"
                size="sm"
                class="tone-subtle-link h-8 px-2"
                @click="router.push({ name: 'publication-activity', params: { id: latestPub.id } })"
              >
                全部历程
                <ChevronRight :stroke-width="1.5" class="size-3.5" />
              </Button>
            </div>
          </div>

          <div v-if="visibleActivityLogs.length > 0" class="tone-flat-list">
            <div
              v-for="entry in visibleActivityLogs"
              :key="entry.id"
              class="tone-activity-row flex items-start justify-between gap-4"
            >
              <div class="flex min-w-0 flex-1 items-start gap-3">
                <UserAvatar :name="entry.username || '成员'" size="sm" class="mt-0.5 shrink-0" />
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-1.5 text-sm">
                    <span class="font-medium text-[var(--tone-ink)]">{{ entry.username || '系统' }}</span>
                    <span class="text-[var(--tone-ink-muted)]">{{ getAuditActionMeta(entry.action).narrative }}</span>
                    <BaseTag size="sm" :variant="auditToneToTagVariant(getAuditActionMeta(entry.action).tone)">
                      {{ getAuditActionMeta(entry.action).label }}
                    </BaseTag>
                  </div>
                  <div
                    v-if="entry.detail"
                    class="mt-1 truncate text-sm text-[var(--tone-ink-faint)]"
                    :title="formatAuditLogDetail(entry.detail)"
                  >
                    {{ formatAuditLogDetail(entry.detail) }}
                  </div>
                </div>
              </div>
              <span class="tone-meta-time shrink-0 pt-0.5 tabular-nums whitespace-nowrap">
                {{ formatRelativeTime(entry.createdAt) }}
              </span>
            </div>
          </div>

          <BaseEmptyState
            v-else
            size="sm"
            title="暂无动态记录"
            description="保存世系修订或新增族谱后，这里会自动记录最新动态。"
          />
        </section>
      </div>

      <!-- 右栏：轻量侧辅（最近族谱 + 待处理 + 系统维护） -->
      <aside class="flex min-w-0 flex-col gap-6">
        <!-- 最近族谱 -->
        <section class="tone-side-panel flex flex-col gap-3">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <h3 class="tone-section-title m-0">最近族谱</h3>
              <span class="tone-count-pill tabular-nums">{{ pubCount }}</span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              class="tone-subtle-link h-7 px-2"
              @click="router.push({ name: 'publications' })"
            >
              全部
              <ChevronRight :stroke-width="1.5" class="size-3.5" />
            </Button>
          </div>

          <div class="tone-flat-list">
            <button
              v-for="pub in recentPubs"
              :key="pub.id"
              type="button"
              class="tone-btn tone-list-row tone-focus flex w-full cursor-pointer items-center justify-between gap-2.5 text-left"
              @click="openPublication(pub.id)"
            >
              <div class="flex min-w-0 flex-1 items-center gap-2.5">
                <span class="tone-pub-seal inline-flex size-6 shrink-0 items-center justify-center">
                  {{ (pub.title || '谱').slice(0, 1) }}
                </span>
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-1.5">
                    <span class="truncate text-sm font-medium text-[var(--tone-ink)]">{{ pub.title || '未命名族谱' }}</span>
                    <Star
                      v-if="isPinned(pub.id)"
                      :stroke-width="1.5"
                      class="size-3 shrink-0 fill-current text-[var(--tone-ink)]"
                      aria-label="已置顶"
                    />
                  </div>
                  <div class="tone-meta-time truncate tabular-nums">
                    v{{ pub.revision }} · {{ formatRelativeTime(pub.updatedAt) }}
                  </div>
                </div>
              </div>
              <ChevronRight :stroke-width="1.5" class="size-3.5 shrink-0 text-[var(--tone-ink-faint)]" />
            </button>
          </div>

          <Button
            variant="outline"
            size="sm"
            class="mt-1 w-full justify-between text-xs text-[var(--tone-ink-muted)] hover:text-[var(--tone-ink)]"
            @click="router.push({ name: 'publications', query: { tab: 'templates' } })"
          >
            <span class="inline-flex items-center gap-1.5">
              <BookMarked :stroke-width="1.5" class="size-3.5" />
              <span>浏览官方范本（谱例馆）</span>
            </span>
            <ChevronRight :stroke-width="1.5" class="size-3.5" />
          </Button>
        </section>

        <!-- 待处理事项（离线单机模式隐藏） -->
        <section v-if="!isDesktopMode()" class="tone-side-panel flex flex-col gap-3">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <h3 class="tone-section-title m-0">待处理</h3>
              <span v-if="inboxItems.length > 0" class="tone-count-pill tabular-nums">{{ inboxItems.length }}</span>
            </div>
            <Button
              v-if="isAdmin() && latestPub && inboxItems.length > 0"
              variant="ghost"
              size="sm"
              class="tone-subtle-link h-7 px-2"
              @click="router.push({ name: 'admin-reviews', params: { pubId: latestPub.id } })"
            >
              审批中心
              <ChevronRight :stroke-width="1.5" class="size-3.5" />
            </Button>
          </div>

          <div v-if="inboxItems.length > 0" class="tone-flat-list">
            <button
              v-for="item in inboxItems"
              :key="item.id"
              data-slot="inbox-item"
              type="button"
              class="tone-btn tone-list-row tone-focus flex w-full cursor-pointer items-center justify-between gap-2.5 text-left"
              @click="openInboxItem(item)"
            >
              <div class="flex min-w-0 flex-1 items-start gap-2.5">
                <GitBranch v-if="item.kind === 'sync'" :stroke-width="1.5" class="mt-0.5 size-4 shrink-0 text-[var(--tone-ink-faint)]" />
                <UserCheck v-else-if="item.kind === 'claim'" :stroke-width="1.5" class="mt-0.5 size-4 shrink-0 text-[var(--tone-ink-faint)]" />
                <ShieldCheck v-else :stroke-width="1.5" class="mt-0.5 size-4 shrink-0 text-[var(--tone-ink-faint)]" />
                <div class="min-w-0 flex-1">
                  <div class="text-xs font-medium text-[var(--tone-ink)]">{{ item.kindLabel }}</div>
                  <div class="truncate text-xs text-[var(--tone-ink-muted)]">{{ item.summary }}</div>
                </div>
              </div>
              <ChevronRight :stroke-width="1.5" class="size-3.5 shrink-0 text-[var(--tone-ink-faint)]" />
            </button>
          </div>
          <div v-else class="tone-meta-time py-1">
            暂无待处理的审批或认领申请
          </div>
        </section>

        <!-- 系统维护（管理员或桌面离线模式可见） -->
        <section v-if="isAdmin() || isDesktopMode()" class="tone-side-panel flex flex-col gap-3">
          <button
            data-slot="disclosure-trigger"
            type="button"
            class="tone-btn tone-maintenance-trigger tone-focus flex w-full cursor-pointer items-center justify-between gap-1.5"
            :aria-expanded="maintenanceOpen"
            @click="maintenanceOpen = !maintenanceOpen"
          >
            <span class="tone-section-title">系统维护</span>
            <ChevronDown :stroke-width="1.5" :class="cn('size-3.5 transition-transform', maintenanceOpen && 'rotate-180')" />
          </button>

          <div v-if="maintenanceOpen" class="tone-flat-list">
            <div class="tone-activity-row flex items-center justify-between gap-3">
              <div class="min-w-0">
                <div class="text-sm font-medium text-[var(--tone-ink)]">数据一致性体检</div>
                <div v-if="consistencyReport" class="tone-meta-time tabular-nums">
                  {{ consistencyReport.totalIssues === 0 ? '通过 · 未发现异常' : `发现 ${consistencyReport.totalIssues} 项异常` }}
                </div>
              </div>
              <Button variant="outline" size="sm" :disabled="checkingConsistency" @click="handleConsistencyCheck">
                {{ checkingConsistency ? '检查中...' : '体检' }}
              </Button>
            </div>

            <div v-if="isSuperAdmin() || isDesktopMode()" class="tone-activity-row flex items-center justify-between gap-3">
              <div class="min-w-0">
                <div class="text-sm font-medium text-[var(--tone-ink)]">
                  {{ isDesktopMode() ? '完整备份' : '数据库 SQL 导出' }}
                </div>
                <div class="tone-meta-time">
                  {{ isDesktopMode() ? '导出数据库与全部照片，换电脑也能完整还原' : '不含照片；完整备份还需备份上传文件卷' }}
                </div>
              </div>
              <Button variant="outline" size="sm" :disabled="backupLoading" @click="handleBackup">
                <Download :stroke-width="1.5" class="size-3.5" />
                {{ backupLoading ? '生成中...' : isDesktopMode() ? '下载完整备份' : '下载数据库 SQL' }}
              </Button>
            </div>
          </div>
        </section>
      </aside>
    </div>

    <!-- 空状态欢迎页（修正主次 CTA 顺序） -->
    <div v-else class="mx-auto flex max-w-lg flex-col items-center gap-4 py-20 text-center">
      <h2 class="m-0 text-xl font-semibold text-[var(--tone-ink)]">{{ lexicon.dashboard.welcomeTitle }}</h2>
      <p class="m-0 max-w-md text-sm leading-relaxed text-[var(--tone-ink-muted)]">{{ lexicon.dashboard.welcomeDesc }}</p>
      <div class="mt-2 flex flex-wrap items-center justify-center gap-2.5">
        <BaseButton variant="primary" @click="dialogError = ''; showCreateDialog = true">
          <Plus :stroke-width="1.5" class="size-4" />
          创建第一个族谱
        </BaseButton>
        <BaseButton variant="secondary" @click="router.push({ name: 'publications', query: { tab: 'templates' } })">
          <BookMarked :stroke-width="1.5" class="size-4" />
          用范本创建
        </BaseButton>
        <BaseButton variant="secondary" @click="router.push({ name: 'publications', query: { intent: 'import' } })">
          <Upload :stroke-width="1.5" class="size-4" />
          导入已有家谱
        </BaseButton>
      </div>
    </div>

    <!-- 创建新族谱弹窗 -->
    <BaseDialog :visible="showCreateDialog" title="创建新族谱" maxWidth="440px" @update:visible="showCreateDialog = $event">
      <FeedbackStrip v-if="dialogError" :errorMessage="dialogError" @dismiss="dialogError = ''" />
      <p class="m-0 mb-4 text-sm text-[var(--tone-ink-muted)]">输入族谱名称后即可进入世系画布开始编撰。</p>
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
        <BaseButton variant="primary" :disabled="creating" :aria-busy="creating" @click="handleCreateFromDashboard">
          {{ creating ? '创建中...' : '创建' }}
        </BaseButton>
      </template>
    </BaseDialog>
  </div>
</template>

<style scoped>
.tone-dash {
  font-family: var(--tone-font-sans);
  color: var(--tone-ink);
}

.tone-hero-strip {
  padding: 20px 24px;
  border-radius: var(--tone-radius-lg);
  corner-shape: var(--tone-corner-shape);
  background-color: var(--tone-bg-subtle);
  border: 1px solid var(--tone-border-subtle);
}

.tone-meta-label {
  font-size: var(--tone-text-xs);
  font-weight: var(--tone-weight-medium);
  color: var(--tone-ink-faint);
}

.tone-hero-title {
  font-family: var(--tone-font-display);
  font-size: var(--tone-text-xl);
  font-weight: var(--tone-weight-semibold);
  letter-spacing: var(--tone-tracking-heading);
  color: var(--tone-ink);
}

.tone-meta-time {
  font-size: var(--tone-text-sm);
  color: var(--tone-ink-faint);
}

.tone-section-title {
  font-family: var(--tone-font-sans);
  font-size: var(--tone-text-caption);
  font-weight: var(--tone-weight-semibold);
  color: var(--tone-ink);
}

.tone-count-pill {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 8px;
  border-radius: var(--tone-radius-pill);
  corner-shape: superellipse(1.06);
  background-color: var(--tone-bg-muted);
  color: var(--tone-ink-secondary);
  font-family: var(--tone-font-mono);
  font-size: var(--tone-text-xs);
  font-weight: var(--tone-weight-medium);
}

.tone-subtle-link {
  color: var(--tone-ink-muted);
}

.tone-subtle-link:hover {
  color: var(--tone-ink);
}

.tone-primary-outline {
  border-radius: var(--tone-radius-md);
  corner-shape: var(--tone-corner-shape);
  background-color: var(--tone-bg-surface);
  border-color: var(--tone-border);
  color: var(--tone-ink);
  font-weight: var(--tone-weight-medium);
}

.tone-flat-list {
  border-top: 1px solid var(--tone-border-subtle);
}

.tone-list-row {
  padding: 12px 8px;
  border: 0;
  border-bottom: 1px solid var(--tone-border-subtle);
  background: transparent;
  transition: background-color var(--duration-fast) ease;
}

.tone-list-row:hover {
  background-color: var(--tone-bg-hover);
}

.tone-activity-row {
  padding: 14px 8px;
  border-bottom: 1px solid var(--tone-border-subtle);
}

.tone-segmented {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: var(--tone-radius-md);
  corner-shape: var(--tone-corner-shape);
  background-color: var(--tone-bg-muted);
}

.tone-segment-btn {
  height: 28px;
  padding: 0 10px;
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

.tone-maintenance-section {
  padding-top: 8px;
  border-top: 1px solid var(--tone-border-subtle);
}

.tone-maintenance-trigger {
  border: 0;
  padding: 6px 4px;
  background: transparent;
  color: var(--tone-ink-faint);
  font-size: var(--tone-text-sm);
  font-weight: var(--tone-weight-medium);
  transition: color var(--duration-fast) ease;
}

.tone-maintenance-trigger:hover {
  color: var(--tone-ink);
}

.tone-empty-panel {
  border-radius: var(--tone-radius-lg);
  corner-shape: var(--tone-corner-shape);
  background-color: var(--tone-bg-subtle);
}

.tone-side-panel {
  padding: 16px;
  border-radius: var(--tone-radius-lg);
  corner-shape: var(--tone-corner-shape);
  border: 1px solid var(--tone-border-subtle);
  background-color: var(--tone-bg-surface);
}

.tone-pub-seal {
  border-radius: var(--tone-radius-sm);
  background-color: var(--tone-bg-muted);
  color: var(--tone-ink);
  font-size: var(--tone-text-xs);
  font-weight: var(--tone-weight-semibold);
}
</style>
