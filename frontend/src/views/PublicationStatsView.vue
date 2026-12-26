<script setup lang="ts">
import { computed, inject, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ChevronRight, X } from 'lucide-vue-next'
import { PUBLICATION_CONTEXT_KEY, type Person, type PublicationData } from '../types/family'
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
  generationMap,
  generationDistribution,
  maxGenCount,
  generationCount,
  peakGeneration,
  generationDetails,
  completenessItems,
  completenessScore,
  lifespans,
  avgLifespan,
  oldestPerson,
  lifespanBuckets,
  maxBucket,
  timelineSpan,
  nameCharDist,
  nameCharPeopleMap,
  surnameDist,
  surnamePeopleMap,
  maxSurname,
  narrativeSummary,
} = stats

// ─── 动态指标条列数（避免无数据时右侧留白洞） ────────────────
const metricCards = computed(() => {
  const items: Array<{ key: string; label: string; value: string; unit?: string }> = [
    { key: 'total', label: '总人数', value: String(totalCount.value) },
    { key: 'gen', label: '世代数', value: generationCount.value ? String(generationCount.value) : '—' },
    { key: 'status', label: '在世 / 已故', value: `${aliveCount.value} / ${deceasedCount.value}` },
    { key: 'male', label: `男性占比（${maleCount.value}人）`, value: String(malePercent.value), unit: '%' },
  ]
  if (timelineSpan.value !== null) {
    items.push({ key: 'span', label: '时间跨度', value: String(timelineSpan.value), unit: '年' })
  }
  if (avgLifespan.value !== null) {
    items.push({ key: 'avg', label: '平均寿数', value: String(avgLifespan.value), unit: '岁' })
  }
  return items
})

const metricGridColsClass = computed(() => {
  const count = metricCards.value.length
  if (count >= 6) return 'sm:grid-cols-3 lg:grid-cols-6'
  if (count === 5) return 'sm:grid-cols-3 lg:grid-cols-5'
  return 'sm:grid-cols-2 lg:grid-cols-4'
})

// ─── 字辈 & 姓氏交互查人 ────────────────────────────────────
const selectedNameChar = ref<string | null>(null)
const selectedSurname = ref<string | null>(null)

const selectedNameCharPeople = computed<Person[]>(() => {
  if (!selectedNameChar.value) return []
  return nameCharPeopleMap.value.get(selectedNameChar.value) ?? []
})

const selectedSurnamePeople = computed<Person[]>(() => {
  if (!selectedSurname.value) return []
  return surnamePeopleMap.value.get(selectedSurname.value) ?? []
})

function toggleNameChar(ch: string) {
  selectedNameChar.value = selectedNameChar.value === ch ? null : ch
}

function toggleSurname(s: string) {
  selectedSurname.value = selectedSurname.value === s ? null : s
}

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

function goTimelineGeneration(generation: number) {
  if (generation <= 0) return
  if (sampleId.value) {
    router.push({
      name: 'sample-timeline',
      params: { sampleId: sampleId.value },
      query: { generation: String(generation) },
    })
    return
  }
  router.push({
    name: 'publication-timeline',
    params: { id: props.publicationId },
    query: { generation: String(generation) },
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
            <h1 class="m-0 text-xl font-semibold tracking-tight text-foreground">世系统计</h1>
            <span class="text-xs text-muted-foreground">{{ pubData.title || '未命名族谱' }}</span>
            <span v-if="pubData.subtitle" class="text-xs text-muted-foreground">· {{ pubData.subtitle }}</span>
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
          <span v-if="clanHallInfo.motto" class="text-xs">「{{ clanHallInfo.motto }}」</span>
        </div>
      </div>

      <!-- Hairline-Divided Core Metrics Strip (Dynamic columns) -->
      <section
        class="mb-6 grid grid-cols-2 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card lg:divide-x lg:divide-y-0"
        :class="metricGridColsClass"
      >
        <div
          v-for="card in metricCards"
          :key="card.key"
          class="flex flex-col gap-1 px-4 py-3.5"
        >
          <span class="text-xs text-muted-foreground">{{ card.label }}</span>
          <span class="text-xl font-semibold tabular-nums text-foreground">
            {{ card.value }}<small v-if="card.unit" class="ml-0.5 text-xs font-normal text-muted-foreground">{{ card.unit }}</small>
          </span>
        </div>
      </section>

      <!-- Generation Distribution (Stacked Male/Female Bars + Click to Timeline) -->
      <section class="mb-6 rounded-xl border border-border bg-card p-5">
        <div class="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3.5">
          <div>
            <h2 class="m-0 text-sm font-semibold text-foreground">世代分布</h2>
            <p class="m-0 mt-0.5 text-xs text-muted-foreground">各世人口与性别构成；点击世代行可查看该世大事年表</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <span class="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <span class="inline-block size-2.5 rounded-sm bg-[var(--color-male)]" />男
              <span class="ml-1 inline-block size-2.5 rounded-sm bg-[var(--color-female)]" />女
            </span>
            <BaseTag v-if="peakGeneration" size="sm" variant="accent" pill>
              峰值：第 {{ peakGeneration[0] }} 世（{{ peakGeneration[1] }} 人）
            </BaseTag>
            <BaseTag size="sm" pill>共 {{ generationCount }} 世</BaseTag>
          </div>
        </div>

        <BaseEmptyState v-if="generationDistribution.length === 0" size="sm" title="暂无世代数据" />
        <div v-else class="flex flex-col gap-1.5">
          <button
            v-for="stat in generationDetails"
            :key="stat.generation"
            type="button"
            class="tone-focus group grid w-full grid-cols-[112px_1fr_68px] items-center gap-3 rounded-lg border-0 bg-transparent px-2 py-1.5 text-left transition-colors sm:grid-cols-[136px_1fr_76px]"
            :class="stat.generation > 0 ? 'cursor-pointer hover:bg-muted/50' : 'cursor-default'"
            :disabled="stat.generation <= 0"
            @click="goTimelineGeneration(stat.generation)"
          >
            <div class="flex flex-col">
              <strong class="text-xs font-medium text-foreground">
                {{ stat.generation === 0 ? '未归世' : `第 ${stat.generation} 世` }}
              </strong>
              <small class="text-xs text-muted-foreground tabular-nums">{{ stat.male }} 男 · {{ stat.female }} 女</small>
            </div>

            <div class="h-5 w-full overflow-hidden rounded-md bg-muted">
              <div
                class="flex h-full overflow-hidden rounded-md transition-[width] duration-300"
                :style="{ width: `${(stat.count / maxGenCount) * 100}%` }"
              >
                <div
                  v-if="stat.male > 0"
                  class="h-full bg-[var(--color-male)]"
                  :style="{ width: `${stat.maleRatio}%` }"
                />
                <div
                  v-if="stat.female > 0"
                  class="h-full bg-[var(--color-female)]"
                  :style="{ width: `${stat.femaleRatio}%` }"
                />
                <div
                  v-if="stat.unknown > 0"
                  class="h-full flex-1 bg-muted-foreground/40"
                />
              </div>
            </div>

            <span class="inline-flex items-center justify-end gap-0.5 text-right text-xs font-semibold tabular-nums text-foreground">
              <span>{{ stat.count }} 人</span>
              <ChevronRight
                v-if="stat.generation > 0"
                class="size-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
              />
            </span>
          </button>
        </div>
      </section>

      <!-- Dual Panel: Completeness & Lifespan -->
      <section class="mb-6 grid grid-cols-1 gap-6 md:grid-cols-2">
        <!-- 编修完整度体检 -->
        <div class="rounded-xl border border-border bg-card p-5">
          <div class="mb-4 flex items-center justify-between gap-2 border-b border-border/60 pb-3.5">
            <div>
              <h2 class="m-0 text-sm font-semibold text-foreground">编修完整度</h2>
              <p class="m-0 mt-0.5 text-xs text-muted-foreground">衡量各项核心史料字段的录入进度</p>
            </div>
            <BaseTag v-if="completenessItems.length > 0" size="sm" pill>综合 {{ completenessScore }}%</BaseTag>
          </div>

          <BaseEmptyState v-if="completenessItems.length === 0" size="sm" title="暂无成员资料" />
          <div v-else class="flex flex-col gap-3">
            <div
              v-for="item in completenessItems"
              :key="item.key"
              class="flex flex-col gap-1.5"
            >
              <div class="flex items-center justify-between text-xs">
                <span class="font-medium text-foreground">{{ item.label }}</span>
                <span class="tabular-nums text-muted-foreground">
                  {{ item.filled }} / {{ item.total }}（{{ item.percent }}%）
                </span>
              </div>
              <div class="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  class="h-full rounded-full bg-primary transition-[width] duration-300"
                  :style="{ width: `${item.percent}%` }"
                />
              </div>
            </div>
          </div>
        </div>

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
              class="tone-focus flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-border bg-muted/35 px-3 py-2 text-left transition-colors hover:bg-muted/70"
              @click="goPerson(oldestPerson.id)"
            >
              <div class="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
                <span class="text-muted-foreground">最长寿</span>
                <strong class="font-semibold text-foreground">{{ oldestPerson.name }}</strong>
                <span class="font-medium text-foreground tabular-nums">{{ oldestPerson.years }} 岁</span>
                <span class="font-mono text-xs text-muted-foreground tabular-nums">
                  ({{ oldestPerson.birth }}–{{ oldestPerson.death }})
                </span>
              </div>
              <ChevronRight class="size-3.5 shrink-0 text-muted-foreground" />
            </button>

            <div class="flex flex-col gap-2">
              <div
                v-for="[b, c] in lifespanBuckets"
                :key="b"
                class="grid grid-cols-[96px_1fr_44px] items-center gap-2.5"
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
      </section>

      <!-- Dual Panel: Name Characters & Surnames (Interactive click to inspect people) -->
      <section class="grid grid-cols-1 gap-6 md:grid-cols-2">
        <!-- Name Characters -->
        <div class="rounded-xl border border-border bg-card p-5">
          <div class="mb-4 flex items-center justify-between gap-2 border-b border-border/60 pb-3.5">
            <div>
              <h2 class="m-0 text-sm font-semibold text-foreground">常用字辈</h2>
              <p class="m-0 mt-0.5 text-xs text-muted-foreground">已过滤称谓字；点击任意字辈可查看对应族人</p>
            </div>
            <BaseTag v-if="nameCharDist.length > 0" size="sm" pill>Top {{ nameCharDist.length }}</BaseTag>
          </div>

          <BaseEmptyState v-if="nameCharDist.length === 0" size="sm" title="暂无足够姓名数据" />
          <template v-else>
            <div class="grid grid-cols-4 gap-2">
              <button
                v-for="[char, count] in nameCharDist"
                :key="char"
                type="button"
                class="tone-focus flex cursor-pointer flex-col items-center gap-0.5 rounded-lg border py-2.5 transition-colors"
                :class="
                  selectedNameChar === char
                    ? 'border-foreground bg-muted text-foreground'
                    : 'border-border/80 bg-muted/25 hover:bg-muted/60'
                "
                @click="toggleNameChar(char)"
              >
                <span class="text-lg font-semibold text-foreground">{{ char }}</span>
                <span class="text-xs tabular-nums text-muted-foreground">{{ count }} 人</span>
              </button>
            </div>

            <div
              v-if="selectedNameChar && selectedNameCharPeople.length > 0"
              class="mt-3 rounded-lg border border-border bg-muted/25 p-3"
            >
              <div class="mb-2 flex items-center justify-between text-xs">
                <span class="font-medium text-foreground">
                  含「{{ selectedNameChar }}」字族人（{{ selectedNameCharPeople.length }} 人）
                </span>
                <button
                  type="button"
                  class="tone-focus inline-flex size-5 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-muted-foreground hover:text-foreground"
                  aria-label="收起"
                  @click="selectedNameChar = null"
                >
                  <X class="size-3.5" />
                </button>
              </div>
              <div class="flex flex-wrap gap-1.5">
                <button
                  v-for="p in selectedNameCharPeople"
                  :key="p.id"
                  type="button"
                  class="tone-focus inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 text-xs text-foreground transition-colors hover:bg-muted"
                  @click="goPerson(p.id)"
                >
                  <span>{{ p.name }}</span>
                  <span v-if="generationMap.get(p.id)" class="text-muted-foreground tabular-nums">
                    {{ generationMap.get(p.id) }}世
                  </span>
                </button>
              </div>
            </div>
          </template>
        </div>

        <!-- Surnames -->
        <div class="rounded-xl border border-border bg-card p-5">
          <div class="mb-4 flex items-center justify-between gap-2 border-b border-border/60 pb-3.5">
            <div>
              <h2 class="m-0 text-sm font-semibold text-foreground">姓氏分布</h2>
              <p class="m-0 mt-0.5 text-xs text-muted-foreground">本宗姓氏与主要配偶氏族；点击可查看对应成员</p>
            </div>
            <BaseTag v-if="surnameDist.length > 0" size="sm" pill>Top {{ surnameDist.length }}</BaseTag>
          </div>

          <BaseEmptyState v-if="surnameDist.length === 0" size="sm" title="暂无姓氏数据" />
          <template v-else>
            <div class="grid grid-cols-2 gap-2.5">
              <button
                v-for="([s, c], idx) in surnameDist"
                :key="s"
                type="button"
                class="tone-focus flex cursor-pointer flex-col gap-2 rounded-lg border p-3 text-left transition-colors"
                :class="
                  selectedSurname === s
                    ? 'border-foreground bg-muted'
                    : 'border-border/80 bg-muted/20 hover:bg-muted/50'
                "
                @click="toggleSurname(s)"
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
                    <span class="truncate text-xs tabular-nums text-muted-foreground">{{ c }} 人</span>
                  </div>
                </div>
                <div class="h-1 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    class="h-full rounded-full bg-primary transition-[width] duration-300"
                    :style="{ width: `${(c / maxSurname) * 100}%` }"
                  />
                </div>
              </button>
            </div>

            <div
              v-if="selectedSurname && selectedSurnamePeople.length > 0"
              class="mt-3 rounded-lg border border-border bg-muted/25 p-3"
            >
              <div class="mb-2 flex items-center justify-between text-xs">
                <span class="font-medium text-foreground">
                  「{{ selectedSurname }}」姓成员（{{ selectedSurnamePeople.length }} 人）
                </span>
                <button
                  type="button"
                  class="tone-focus inline-flex size-5 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-muted-foreground hover:text-foreground"
                  aria-label="收起"
                  @click="selectedSurname = null"
                >
                  <X class="size-3.5" />
                </button>
              </div>
              <div class="flex flex-wrap gap-1.5">
                <button
                  v-for="p in selectedSurnamePeople.slice(0, 30)"
                  :key="p.id"
                  type="button"
                  class="tone-focus inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 text-xs text-foreground transition-colors hover:bg-muted"
                  @click="goPerson(p.id)"
                >
                  <span>{{ p.name }}</span>
                  <span v-if="generationMap.get(p.id)" class="text-muted-foreground tabular-nums">
                    {{ generationMap.get(p.id) }}世
                  </span>
                </button>
                <span
                  v-if="selectedSurnamePeople.length > 30"
                  class="self-center text-xs text-muted-foreground tabular-nums"
                >
                  等共 {{ selectedSurnamePeople.length }} 人
                </span>
              </div>
            </div>
          </template>
        </div>
      </section>
    </main>
  </div>
</template>
