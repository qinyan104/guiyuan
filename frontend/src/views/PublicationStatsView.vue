<script setup lang="ts">
import { computed, inject } from 'vue'
import { useRouter } from 'vue-router'
import { ChevronRight } from 'lucide-vue-next'
import { PUBLICATION_CONTEXT_KEY, type PublicationData } from '../types/family'
import PublicationSubHeader from '../components/PublicationSubHeader.vue'
import BaseEmptyState from '../components/BaseEmptyState.vue'
import BaseTag from '../components/BaseTag.vue'
import { useAdminHeader } from '../composables/useAdminHeader'
import { usePublicationShell } from '../composables/usePublicationShell'
import { usePublicationStats } from '../composables/usePublicationStats'

const props = defineProps<{ publicationId: number }>()
const router = useRouter()
const inAdminShell = Boolean(useAdminHeader() || usePublicationShell())
const context = inject(PUBLICATION_CONTEXT_KEY)!
const pubData = computed<PublicationData>(() => context.pub.publication)
const sampleId = computed(() => context.sampleId?.value ?? null)

const stats = usePublicationStats(pubData)
const {
  totalCount,
  maleCount,
  deceasedCount,
  aliveCount,
  malePercent,
  clanHallInfo,
  generationDistribution,
  maxGenCount,
  generationCount,
  peakGeneration,
  generationDetails,
  lifespans,
  avgLifespan,
  oldestPerson,
  lifespanBuckets,
  maxBucket,
  timelineSpan,
  nameCharDist,
  surnameDist,
  maxSurname,
  narrativeSummary,
} = stats

function goBack() {
  if (sampleId.value) {
    router.push({ name: 'sample-preview', params: { sampleId: sampleId.value } })
    return
  }
  router.push({ name: 'workbench', params: { id: props.publicationId } })
}

function goPerson(personId: string) {
  if (sampleId.value) {
    router.push({
      name: 'sample-preview',
      params: { sampleId: sampleId.value },
      query: { personId },
    })
    return
  }
  router.push({
    name: 'workbench',
    params: { id: props.publicationId },
    query: { personId },
  })
}
</script>

<template>
  <div
    :class="inAdminShell ? 'chronicle-root w-full text-foreground' : 'chronicle-root min-h-screen w-full bg-background text-foreground'"
    data-testid="stats-view"
  >
    <PublicationSubHeader
      v-if="!inAdminShell"
      :publicationId="publicationId"
      :sampleId="sampleId ?? undefined"
      :title="pubData.title"
      :subtitle="pubData.subtitle"
      activeTab="stats"
      @back="goBack"
    />

    <main :class="inAdminShell ? 'pb-12' : 'mx-auto max-w-[1000px] px-4 pt-6 pb-20 sm:px-6'">
      <!-- Page Intro -->
      <div class="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-baseline gap-2">
            <h1 class="m-0 text-xl font-semibold tracking-tight text-foreground">族谱统计</h1>
            <span v-if="pubData.subtitle" class="text-xs text-muted-foreground">{{ pubData.subtitle }}</span>
          </div>
          <p v-if="narrativeSummary" class="m-0 mt-1 text-xs leading-relaxed text-muted-foreground">
            {{ narrativeSummary }}
          </p>
        </div>

        <div
          v-if="clanHallInfo && (clanHallInfo.hall || clanHallInfo.origin)"
          class="flex shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1 rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-muted-foreground"
        >
          <span v-if="clanHallInfo.origin">{{ clanHallInfo.origin }}</span>
          <strong v-if="clanHallInfo.hall" class="font-semibold text-foreground">{{ clanHallInfo.hall }}</strong>
          <span v-if="clanHallInfo.motto" class="text-[11px]">「{{ clanHallInfo.motto }}」</span>
        </div>
      </div>

      <!-- Hairline-Divided Core Metrics Strip -->
      <section class="mb-6 grid grid-cols-2 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card sm:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-y-0">
        <div class="flex flex-col gap-1 px-4 py-3.5">
          <span class="text-xs text-muted-foreground">总人数</span>
          <span class="text-xl font-semibold tabular-nums text-foreground">{{ totalCount }}</span>
        </div>
        <div class="flex flex-col gap-1 border-l border-border px-4 py-3.5 lg:border-l-0">
          <span class="text-xs text-muted-foreground">世代数</span>
          <span class="text-xl font-semibold tabular-nums text-foreground">{{ generationCount || '—' }}</span>
        </div>
        <div class="flex flex-col gap-1 px-4 py-3.5 sm:border-l sm:border-border lg:border-l-0">
          <span class="text-xs text-muted-foreground">在世 / 已故</span>
          <span class="text-xl font-semibold tabular-nums text-foreground">{{ aliveCount }} / {{ deceasedCount }}</span>
        </div>
        <div class="flex flex-col gap-1 border-l border-border px-4 py-3.5 sm:border-l-0">
          <span class="text-xs text-muted-foreground">男性占比（{{ maleCount }}人）</span>
          <span class="text-xl font-semibold tabular-nums text-foreground">
            {{ malePercent }}<small class="ml-0.5 text-xs font-normal text-muted-foreground">%</small>
          </span>
        </div>
        <div v-if="timelineSpan !== null" class="flex flex-col gap-1 px-4 py-3.5 sm:border-l sm:border-border lg:border-l-0">
          <span class="text-xs text-muted-foreground">时间跨度</span>
          <span class="text-xl font-semibold tabular-nums text-foreground">
            {{ timelineSpan }}<small class="ml-0.5 text-xs font-normal text-muted-foreground">年</small>
          </span>
        </div>
        <div v-if="avgLifespan !== null" class="flex flex-col gap-1 border-l border-border px-4 py-3.5 lg:border-l-0">
          <span class="text-xs text-muted-foreground">平均寿数</span>
          <span class="text-xl font-semibold tabular-nums text-foreground">
            {{ avgLifespan }}<small class="ml-0.5 text-xs font-normal text-muted-foreground">岁</small>
          </span>
        </div>
      </section>

      <!-- Generation Distribution -->
      <section class="mb-6 rounded-xl border border-border bg-card p-5">
        <div class="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3.5">
          <div>
            <h2 class="m-0 text-sm font-semibold text-foreground">世代分布</h2>
            <p class="m-0 mt-0.5 text-xs text-muted-foreground">各世人口数量与性别构成</p>
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            <BaseTag v-if="peakGeneration" size="sm" variant="accent" pill>
              峰值：第 {{ peakGeneration[0] }} 世（{{ peakGeneration[1] }} 人）
            </BaseTag>
            <BaseTag size="sm" pill>共 {{ generationCount }} 世</BaseTag>
          </div>
        </div>

        <BaseEmptyState v-if="generationDistribution.length === 0" size="sm" title="暂无世代数据" />
        <div v-else class="flex flex-col gap-2.5">
          <div
            v-for="stat in generationDetails"
            :key="stat.generation"
            class="grid grid-cols-[108px_1fr_52px] items-center gap-3 sm:grid-cols-[128px_1fr_56px]"
          >
            <div class="flex flex-col">
              <strong class="text-xs font-medium text-foreground">
                {{ stat.generation === 0 ? '未归世' : `第 ${stat.generation} 世` }}
              </strong>
              <small class="text-[11px] text-muted-foreground">{{ stat.male }} 男 · {{ stat.female }} 女</small>
            </div>

            <div class="h-5 w-full overflow-hidden rounded-md bg-muted">
              <div
                class="flex h-full items-center rounded-md bg-primary px-2 transition-[width] duration-300"
                :style="{ width: `${(stat.count / maxGenCount) * 100}%` }"
              >
                <span
                  v-if="stat.count / maxGenCount > 0.16"
                  class="whitespace-nowrap text-[11px] font-medium text-primary-foreground"
                >
                  {{ stat.count }} 人
                </span>
              </div>
            </div>

            <span class="text-right text-xs font-semibold tabular-nums text-foreground">
              {{ stat.count }} 人
            </span>
          </div>
        </div>
      </section>

      <!-- Dual Panel: Lifespan & Name Characters -->
      <section class="mb-6 grid grid-cols-1 gap-6 md:grid-cols-2">
        <!-- Lifespan -->
        <div class="rounded-xl border border-border bg-card p-5">
          <div class="mb-4 flex items-center justify-between gap-2 border-b border-border/60 pb-3.5">
            <div>
              <h2 class="m-0 text-sm font-semibold text-foreground">寿数分布</h2>
              <p class="m-0 mt-0.5 text-xs text-muted-foreground">有完整生卒年记录的族人年龄区间</p>
            </div>
            <BaseTag v-if="avgLifespan !== null" size="sm" pill>均寿 {{ avgLifespan }} 岁</BaseTag>
          </div>

          <BaseEmptyState
            v-if="lifespans.length === 0"
            size="sm"
            title="补充生卒年数据后将在此展示寿数分布"
          />
          <div v-else class="flex flex-col gap-4">
            <button
              v-if="oldestPerson"
              type="button"
              class="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-border bg-muted/35 px-3 py-2 text-left transition-colors hover:bg-muted/70"
              @click="goPerson(oldestPerson.id)"
            >
              <div class="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
                <span class="text-muted-foreground">最长寿</span>
                <strong class="font-semibold text-foreground">{{ oldestPerson.name }}</strong>
                <span class="font-medium text-foreground">{{ oldestPerson.years }} 岁</span>
                <span class="font-mono text-[11px] text-muted-foreground">
                  ({{ oldestPerson.birth }}–{{ oldestPerson.death }})
                </span>
              </div>
              <ChevronRight class="size-3.5 shrink-0 text-muted-foreground" />
            </button>

            <div class="flex flex-col gap-2">
              <div
                v-for="[b, c] in lifespanBuckets"
                :key="b"
                class="grid grid-cols-[76px_1fr_44px] items-center gap-2.5"
              >
                <span class="text-xs text-muted-foreground">{{ b }}</span>
                <div class="h-3 overflow-hidden rounded bg-muted">
                  <div
                    class="h-full rounded bg-primary/80 transition-[width] duration-300"
                    :style="{ width: `${(c / maxBucket) * 100}%` }"
                  />
                </div>
                <span class="text-right text-xs font-medium tabular-nums text-foreground">{{ c }} 人</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Name Characters -->
        <div class="rounded-xl border border-border bg-card p-5">
          <div class="mb-4 flex items-center justify-between gap-2 border-b border-border/60 pb-3.5">
            <div>
              <h2 class="m-0 text-sm font-semibold text-foreground">常用字辈</h2>
              <p class="m-0 mt-0.5 text-xs text-muted-foreground">族人名讳中高频出现的用字</p>
            </div>
            <BaseTag v-if="nameCharDist.length > 0" size="sm" pill>Top {{ nameCharDist.length }}</BaseTag>
          </div>

          <BaseEmptyState v-if="nameCharDist.length === 0" size="sm" title="暂无足够姓名数据" />
          <div v-else class="grid grid-cols-4 gap-2">
            <div
              v-for="[char, count] in nameCharDist"
              :key="char"
              class="flex flex-col items-center gap-0.5 rounded-lg border border-border/80 bg-muted/25 py-2.5 transition-colors hover:bg-muted/60"
            >
              <span class="text-lg font-semibold text-foreground">{{ char }}</span>
              <span class="text-[11px] tabular-nums text-muted-foreground">{{ count }} 人</span>
            </div>
          </div>
        </div>
      </section>

      <!-- Surnames -->
      <section class="rounded-xl border border-border bg-card p-5">
        <div class="mb-4 flex items-center justify-between gap-2 border-b border-border/60 pb-3.5">
          <div>
            <h2 class="m-0 text-sm font-semibold text-foreground">姓氏分布</h2>
            <p class="m-0 mt-0.5 text-xs text-muted-foreground">本宗姓氏与主要配偶氏族</p>
          </div>
          <BaseTag v-if="surnameDist.length > 0" size="sm" pill>Top {{ surnameDist.length }}</BaseTag>
        </div>

        <BaseEmptyState v-if="surnameDist.length === 0" size="sm" title="暂无姓氏数据" />
        <div v-else class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div
            v-for="([s, c], idx) in surnameDist"
            :key="s"
            class="flex flex-col gap-2 rounded-lg border border-border/80 bg-muted/20 p-3"
          >
            <div class="flex items-center gap-2.5">
              <div
                class="flex size-7 shrink-0 items-center justify-center rounded-md text-xs font-semibold"
                :class="idx === 0 ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground'"
              >
                {{ s }}
              </div>
              <div class="flex min-w-0 flex-col">
                <strong class="truncate text-xs font-semibold text-foreground">{{ s }}氏</strong>
                <span class="truncate text-[11px] tabular-nums text-muted-foreground">{{ c }} 人</span>
              </div>
            </div>
            <div class="h-1 w-full overflow-hidden rounded-full bg-muted">
              <div
                class="h-full rounded-full bg-primary transition-[width] duration-300"
                :style="{ width: `${(c / maxSurname) * 100}%` }"
              />
            </div>
          </div>
        </div>
      </section>
    </main>
  </div>
</template>
