<script setup lang="ts">
import { computed, inject, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowLeft, Loader2 } from 'lucide-vue-next'
import DarkModeToggle from '../components/DarkModeToggle.vue'
import BaseButton from '../components/BaseButton.vue'
import BaseEmptyState from '../components/BaseEmptyState.vue'
import BaseTag from '../components/BaseTag.vue'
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
const context = inject(PUBLICATION_CONTEXT_KEY)!
const loading = ref(true)
const activities = ref<ParsedActivity[]>([])
const activeFilter = ref<ActivityCategory>('all')

const publicationTitle = computed(() => context.pub.publication.title || '未命名族谱')
const publicationSubtitle = computed(() => context.pub.publication.subtitle || '协作记录')
const summary = computed(() => summarizePublicationActivity(activities.value))
const filteredActivities = computed(() => filterPublicationActivity(activities.value, activeFilter.value))
const filterOptions = computed(() =>
  PUBLICATION_ACTIVITY_FILTERS.map(filter => ({
    ...filter,
    count: filterPublicationActivity(activities.value, filter.key).length,
  })),
)

async function loadActivities() {
  loading.value = true
  try {
    const id = context.serverPublicationId.value || props.publicationId
    activities.value = await getPublicationActivity(id)
  } catch {
    activities.value = []
  } finally {
    loading.value = false
  }
}

function goBack() {
  router.back()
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
  <section class="mx-auto flex max-w-[960px] flex-col gap-6 px-4 py-8 pb-12 text-foreground">
    <div class="flex items-center justify-between gap-4">
      <BaseButton variant="secondary" size="sm" data-testid="activity-back" @click="goBack">
        <ArrowLeft class="size-3.5" />
        <span>返回</span>
      </BaseButton>
      <DarkModeToggle />
    </div>

    <header class="flex flex-col gap-1">
      <p class="m-0 text-xs font-semibold tracking-wider text-muted-foreground">协作动态</p>
      <h1 class="m-0 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">{{ publicationTitle }}</h1>
      <p class="m-0 text-sm text-muted-foreground">{{ publicationSubtitle }}</p>
    </header>

    <div
      v-if="loading"
      class="flex flex-col items-center justify-center gap-3 rounded-xl border border-border bg-card px-6 py-12 text-sm text-muted-foreground"
    >
      <Loader2 class="size-5 animate-spin text-primary" />
      <span>正在调取协作记录...</span>
    </div>

    <template v-else>
      <div v-if="activities.length > 0" class="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <div class="rounded-xl border border-border bg-card p-5">
          <span class="mb-1.5 block text-xs font-medium text-muted-foreground">最近编辑</span>
          <strong class="text-lg font-semibold text-foreground">{{ summary.latestUsername }}</strong>
        </div>
        <div class="rounded-xl border border-border bg-card p-5">
          <span class="mb-1.5 block text-xs font-medium text-muted-foreground">最近动作</span>
          <strong class="text-lg font-semibold text-foreground">{{ summary.latestActionLabel }}</strong>
        </div>
        <div class="rounded-xl border border-border bg-card p-5">
          <span class="mb-1.5 block text-xs font-medium text-muted-foreground">今日 / 全部</span>
          <strong class="text-lg font-semibold tabular-nums text-foreground">
            {{ summary.todayCount }} / {{ summary.totalCount }}
          </strong>
        </div>
      </div>

      <BaseEmptyState v-if="activities.length === 0" size="md" icon="history" title="暂无协作动态" />

      <div v-else class="rounded-xl border border-border bg-card p-6">
        <div class="mb-6 flex flex-wrap gap-2 border-b border-border pb-5" role="tablist" aria-label="活动筛选">
          <button
            v-for="filter in filterOptions"
            :key="filter.key"
            type="button"
            class="inline-flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors"
            :class="
              activeFilter === filter.key
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground'
            "
            :data-testid="`activity-filter-${filter.key}`"
            @click="activeFilter = filter.key"
          >
            <span>{{ filter.label }}</span>
            <small
              class="min-w-5 rounded-full px-1.5 py-0.5 text-center text-[10px] font-semibold tabular-nums"
              :class="
                activeFilter === filter.key
                  ? 'bg-primary-foreground/20 text-primary-foreground'
                  : 'bg-muted text-muted-foreground'
              "
            >
              {{ filter.count }}
            </small>
          </button>
        </div>

        <BaseEmptyState v-if="filteredActivities.length === 0" size="sm" title="该分类下暂无记录" />

        <div v-else class="flex flex-col">
          <article
            v-for="(entry, idx) in filteredActivities"
            :key="entry.id"
            class="relative flex gap-4"
          >
            <div class="relative flex w-4 shrink-0 flex-col items-center">
              <span class="z-10 mt-3 size-2.5 shrink-0 rounded-full border-2 border-primary bg-card" />
              <div
                v-if="idx < filteredActivities.length - 1"
                class="w-px flex-1 bg-border"
              />
            </div>

            <div class="min-w-0 flex-1 pb-6">
              <div class="mb-2.5 flex flex-wrap items-center gap-2.5">
                <span class="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                  {{ entry.username.charAt(0).toUpperCase() }}
                </span>
                <strong class="text-sm font-semibold text-foreground">{{ entry.username }}</strong>
                <time :datetime="entry.createdAt" class="font-mono text-xs text-muted-foreground">
                  {{ formatRelativeTime(entry.createdAt) }}
                </time>
                <BaseTag class="sm:ml-auto" pill :variant="actionTagVariant(entry.action)">
                  {{ actionLabel(entry.action) }}
                </BaseTag>
              </div>

              <div v-if="entry.parsedDetail" class="rounded-xl border border-border bg-muted/35 p-3.5">
                <div v-for="person in entry.parsedDetail" :key="person.personId" class="flex flex-col gap-1.5">
                  <strong class="text-sm font-semibold text-foreground">{{ person.personName }}</strong>
                  <div
                    v-for="change in person.changes"
                    :key="change.field"
                    class="grid grid-cols-1 items-baseline gap-2 border-t border-border/60 py-1.5 text-xs first:border-t-0 sm:grid-cols-[80px_1fr_1fr]"
                  >
                    <span class="font-medium text-muted-foreground">{{ change.fieldLabel }}</span>
                    <del class="rounded-md bg-destructive/10 px-2 py-0.5 text-destructive line-through">
                      {{ change.old || '（空）' }}
                    </del>
                    <b class="rounded-md bg-emerald-500/12 px-2 py-0.5 font-medium text-emerald-700 dark:text-emerald-300">
                      {{ change.new || '（空）' }}
                    </b>
                  </div>
                </div>
              </div>
              <p
                v-else
                class="m-0 rounded-xl border border-border bg-muted/35 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground"
              >
                {{ entry.detail }}
              </p>
            </div>
          </article>
        </div>
      </div>
    </template>
  </section>
</template>
