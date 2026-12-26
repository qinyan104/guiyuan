<script setup lang="ts">
import { computed, inject, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ChevronRight, Loader2, RefreshCw, Search } from 'lucide-vue-next'
import PublicationSubHeader from '../components/PublicationSubHeader.vue'
import UserAvatar from '../components/UserAvatar.vue'
import BaseButton from '../components/BaseButton.vue'
import BaseEmptyState from '../components/BaseEmptyState.vue'
import BaseTag from '../components/BaseTag.vue'
import FeedbackStrip from '../components/FeedbackStrip.vue'
import { useAdminHeader } from '../composables/useAdminHeader'
import { usePublicationShell } from '../composables/usePublicationShell'
import { getUserErrorMessage } from '../api/http'
import { getPublicationActivity, type ParsedActivity } from '../api/publication'
import { PUBLICATION_CONTEXT_KEY } from '../types/family'
import {
  filterPublicationActivity,
  getPublicationActivityMeta,
  PUBLICATION_ACTIVITY_FILTERS,
  summarizePublicationActivity,
  type ActivityCategory,
} from '../lib/publicationActivity'

const props = defineProps<{ publicationId: number }>()

const router = useRouter()
const inAdminShell = Boolean(useAdminHeader() || usePublicationShell())
const context = inject(PUBLICATION_CONTEXT_KEY)!
const loading = ref(true)
const errorMessage = ref('')
const activities = ref<ParsedActivity[]>([])
const activeFilter = ref<ActivityCategory>('all')
const searchQuery = ref('')

const publicationTitle = computed(() => context.pub.publication.title || '未命名族谱')
const publicationSubtitle = computed(() => context.pub.publication.subtitle || '记录成员编辑、资料修改与分享协作历史')
const summary = computed(() => summarizePublicationActivity(activities.value))

const filteredActivities = computed(() => {
  const byCategory = filterPublicationActivity(activities.value, activeFilter.value)
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return byCategory

  return byCategory.filter(entry => {
    if (entry.username.toLowerCase().includes(q)) return true
    if (actionLabel(entry.action).toLowerCase().includes(q)) return true
    if (entry.detail?.toLowerCase().includes(q)) return true
    if (entry.parsedDetail) {
      return entry.parsedDetail.some(
        p =>
          p.personName.toLowerCase().includes(q) ||
          p.changes.some(
            c =>
              c.fieldLabel.toLowerCase().includes(q) ||
              (c.old && c.old.toLowerCase().includes(q)) ||
              (c.new && c.new.toLowerCase().includes(q)),
          ),
      )
    }
    return false
  })
})

const filterOptions = computed(() =>
  PUBLICATION_ACTIVITY_FILTERS.map(filter => ({
    ...filter,
    count: filterPublicationActivity(activities.value, filter.key).length,
  })),
)

let activityLoadGeneration = 0

async function loadActivities() {
  const myGeneration = ++activityLoadGeneration
  loading.value = true
  errorMessage.value = ''
  try {
    const id = context.serverPublicationId.value || props.publicationId
    const items = await getPublicationActivity(id)
    if (myGeneration !== activityLoadGeneration) return
    activities.value = items
  } catch (err) {
    if (myGeneration !== activityLoadGeneration) return
    activities.value = []
    errorMessage.value = `加载协作动态失败：${getUserErrorMessage(err, '请稍后重试')}`
  } finally {
    if (myGeneration === activityLoadGeneration) {
      loading.value = false
    }
  }
}

watch(
  () => props.publicationId,
  () => {
    activeFilter.value = 'all'
    searchQuery.value = ''
    loadActivities()
  },
)

function goBack() {
  router.back()
}

function goPerson(personId: string) {
  if (!personId) return
  router.push({
    name: 'workbench',
    params: { id: props.publicationId },
    query: { personId },
  })
}

function actionLabel(action: string): string {
  return getPublicationActivityMeta(action).label
}

function actionTagVariant(action: string): 'accent' | 'success' | 'warning' | 'error' | 'info' | 'neutral' {
  const tone: string = getPublicationActivityMeta(action).tone
  if (tone === 'success') return 'success'
  if (tone === 'warning') return 'warning'
  if (tone === 'danger' || tone === 'error') return 'error'
  if (tone === 'info') return 'info'
  return 'neutral'
}

function formatRelativeTime(dateStr: string): string {
  const date = new Date(dateStr)
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffMin = Math.floor(diffMs / 60000)
  if (diffMin < 1) return '刚刚'
  if (diffMin < 60) return `${diffMin} 分钟前`

  const pad = (n: number) => String(n).padStart(2, '0')
  const month = pad(date.getMonth() + 1)
  const day = pad(date.getDate())
  const hours = pad(date.getHours())
  const minutes = pad(date.getMinutes())

  const isToday = date.toDateString() === now.toDateString()
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  const isYesterday = date.toDateString() === yesterday.toDateString()

  if (isToday) return `今天 ${hours}:${minutes}`
  if (isYesterday) return `昨天 ${hours}:${minutes}`
  return `${month}月${day}日 ${hours}:${minutes}`
}

onMounted(loadActivities)
</script>

<template>
  <div :class="inAdminShell ? 'w-full text-foreground' : 'min-h-screen w-full bg-background text-foreground'">
    <PublicationSubHeader
      v-if="!inAdminShell"
      :publicationId="publicationId"
      :title="publicationTitle"
      :subtitle="context.pub.publication.subtitle"
      activeTab="activity"
      backLabel="返回"
      backTestId="activity-back"
      @back="goBack"
    />

    <main :class="inAdminShell ? 'flex flex-col gap-6 pb-12' : 'mx-auto flex max-w-[1000px] flex-col gap-6 px-4 pt-6 pb-20 sm:px-6'">
      <header class="flex flex-wrap items-end justify-between gap-3">
        <div class="flex flex-col gap-1">
          <h1 class="m-0 text-xl font-semibold tracking-tight text-foreground">协作动态</h1>
          <p class="m-0 text-xs text-muted-foreground">{{ publicationSubtitle }}</p>
        </div>
        <BaseButton variant="secondary" size="sm" :disabled="loading" @click="loadActivities">
          <RefreshCw class="size-3.5" :class="{ 'animate-spin': loading }" />
          <span>刷新</span>
        </BaseButton>
      </header>

      <FeedbackStrip :errorMessage="errorMessage" @dismiss="errorMessage = ''" />

      <div
        v-if="loading"
        class="flex flex-col items-center justify-center gap-2.5 rounded-xl border border-border bg-card px-6 py-12 text-xs text-muted-foreground"
      >
        <Loader2 class="size-5 animate-spin text-foreground" />
        <span>正在加载协作记录...</span>
      </div>

      <template v-else>
        <!-- Hairline-Divided Summary Strip -->
        <section
          v-if="activities.length > 0"
          class="grid grid-cols-1 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card sm:grid-cols-3 sm:divide-x sm:divide-y-0"
        >
          <div class="flex flex-col gap-1 px-4 py-3.5">
            <span class="text-xs text-muted-foreground">最近编辑</span>
            <strong class="truncate text-base font-semibold text-foreground">{{ summary.latestUsername }}</strong>
          </div>
          <div class="flex flex-col gap-1 px-4 py-3.5">
            <span class="text-xs text-muted-foreground">最近动作</span>
            <strong class="truncate text-base font-semibold text-foreground">{{ summary.latestActionLabel }}</strong>
          </div>
          <div class="flex flex-col gap-1 px-4 py-3.5">
            <span class="text-xs text-muted-foreground">今日 / 全部</span>
            <strong class="text-base font-semibold tabular-nums text-foreground">
              {{ summary.todayCount }} / {{ summary.totalCount }}
            </strong>
          </div>
        </section>

        <BaseEmptyState v-if="activities.length === 0 && !errorMessage" size="md" icon="history" title="暂无协作动态" />

        <div v-else-if="activities.length > 0" class="rounded-xl border border-border bg-card p-5">
          <!-- Segmented Filter Tabs & Search -->
          <div class="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-4">
            <div class="inline-flex flex-wrap gap-0.5 rounded-lg bg-muted p-0.5" role="tablist" aria-label="活动筛选">
              <button
                v-for="filter in filterOptions"
                :key="filter.key"
                type="button"
                class="tone-focus inline-flex cursor-pointer items-center gap-1.5 rounded-md border-0 px-2.5 py-1 text-xs transition-colors"
                :class="
                  activeFilter === filter.key
                    ? 'bg-background font-semibold text-foreground shadow-xs'
                    : 'bg-transparent font-medium text-muted-foreground hover:text-foreground'
                "
                :data-testid="`activity-filter-${filter.key}`"
                @click="activeFilter = filter.key"
              >
                <span>{{ filter.label }}</span>
                <span class="text-xs tabular-nums opacity-70">{{ filter.count }}</span>
              </button>
            </div>

            <div class="relative flex items-center">
              <Search class="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
              <input
                v-model="searchQuery"
                data-plain
                type="search"
                class="tone-focus h-8 w-52 rounded-md border border-input bg-card pl-8 pr-2.5 text-xs text-foreground outline-none transition-colors placeholder:text-muted-foreground hover:border-ring/50 focus:border-ring"
                placeholder="搜索操作人、人物或修改内容..."
              />
            </div>
          </div>

          <BaseEmptyState v-if="filteredActivities.length === 0" size="sm" title="未找到匹配的协作记录" />

          <div v-else class="flex flex-col">
            <article v-for="(entry, idx) in filteredActivities" :key="entry.id" class="relative flex gap-3.5">
              <div class="relative flex w-4 shrink-0 flex-col items-center">
                <span class="z-10 mt-2.5 size-2 shrink-0 rounded-full border-2 border-foreground bg-card" />
                <div v-if="idx < filteredActivities.length - 1" class="w-px flex-1 bg-border" />
              </div>

              <div class="min-w-0 flex-1 pb-5 last:pb-0">
                <div class="mb-2 flex flex-wrap items-center gap-2">
                  <UserAvatar :name="entry.username" :seed="entry.username" size="xs" />
                  <strong class="text-xs font-semibold text-foreground">{{ entry.username }}</strong>
                  <time :datetime="entry.createdAt" class="font-mono text-xs text-muted-foreground tabular-nums">
                    {{ formatRelativeTime(entry.createdAt) }}
                  </time>
                  <BaseTag class="sm:ml-auto" size="sm" pill :variant="actionTagVariant(entry.action)">
                    {{ actionLabel(entry.action) }}
                  </BaseTag>
                </div>

                <div
                  v-if="entry.parsedDetail"
                  class="divide-y divide-border/70 overflow-hidden rounded-lg border border-border bg-muted/25"
                >
                  <div v-for="person in entry.parsedDetail" :key="person.personId" class="px-3.5 py-2.5">
                    <div class="mb-1.5 flex items-center justify-between gap-2">
                      <strong class="text-xs font-semibold text-foreground">{{ person.personName }}</strong>
                      <button
                        v-if="person.personId"
                        type="button"
                        class="tone-focus inline-flex cursor-pointer items-center gap-0.5 rounded border-0 bg-transparent px-1 py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                        @click="goPerson(person.personId)"
                      >
                        <span>画布定位</span>
                        <ChevronRight class="size-3.5" />
                      </button>
                    </div>
                    <div
                      v-for="change in person.changes"
                      :key="change.field"
                      class="grid grid-cols-1 items-baseline gap-2 border-t border-border/50 py-1.5 text-xs first:border-t-0 sm:grid-cols-[76px_1fr_1fr]"
                    >
                      <span class="text-muted-foreground">{{ change.fieldLabel }}</span>
                      <del class="rounded bg-destructive/10 px-2 py-0.5 text-destructive line-through">
                        {{ change.old || '（空）' }}
                      </del>
                      <b class="rounded bg-emerald-500/12 px-2 py-0.5 font-medium text-emerald-700 dark:text-emerald-300">
                        {{ change.new || '（空）' }}
                      </b>
                    </div>
                  </div>
                </div>

                <p
                  v-else
                  class="m-0 rounded-lg border border-border bg-muted/25 px-3.5 py-2 text-xs leading-relaxed text-muted-foreground"
                >
                  {{ entry.detail }}
                </p>
              </div>
            </article>
          </div>
        </div>
      </template>
    </main>
  </div>
</template>
