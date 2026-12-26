<script setup lang="ts">
import { computed, inject, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowUp, ChevronRight, GanttChart, GitCommitVertical, Search } from 'lucide-vue-next'
import { PUBLICATION_CONTEXT_KEY, type PublicationData } from '../types/family'
import PublicationSubHeader from '../components/PublicationSubHeader.vue'
import BaseEmptyState from '../components/BaseEmptyState.vue'
import BaseButton from '../components/BaseButton.vue'
import BaseTag from '../components/BaseTag.vue'
import AppSelect from '../components/AppSelect.vue'
import { useAdminHeader } from '../composables/useAdminHeader'
import { usePublicationShell } from '../composables/usePublicationShell'
import { useTimelineData } from '../composables/useTimelineData'
import { useBackToTop } from '../composables/useBackToTop'

const props = defineProps<{ publicationId: number }>()
const router = useRouter()
const route = useRoute()
const inAdminShell = Boolean(useAdminHeader() || usePublicationShell())
const context = inject(PUBLICATION_CONTEXT_KEY)!
const pubData = computed<PublicationData>(() => context.pub.publication)
const sampleId = computed(() => context.sampleId?.value ?? null)

const timeline = useTimelineData(pubData)
const {
  viewMode,
  filterType,
  searchQuery,
  selectedGeneration,
  totalPeopleCount,
  coveragePercent,
  allEvents,
  availableGenerations,
  filteredEvents,
  centuryGroups,
  lifespanItems,
  spectrumTicks,
  minYear,
  maxYear,
  earliest,
  latest,
  span,
  totalEvents,
  distinctPeople,
  centuryLabel,
  getLifespanBarLeft,
  getLifespanBarWidth,
} = timeline

// 支持从「世系统计」点击某一世带 query.generation 跳转过来时自动筛选
watch(
  () => route.query?.generation,
  raw => {
    if (raw === undefined || raw === null || raw === '') return
    const parsed = Number(Array.isArray(raw) ? raw[0] : raw)
    if (Number.isInteger(parsed) && parsed > 0) {
      selectedGeneration.value = parsed
    }
  },
  { immediate: true },
)

const birthEventCount = computed(() => allEvents.value.filter(e => e.type === 'birth').length)
const deathEventCount = computed(() => allEvents.value.filter(e => e.type === 'death').length)

const generationModel = computed({
  get: () => (selectedGeneration.value === null ? '' : String(selectedGeneration.value)),
  set: (value: string) => {
    selectedGeneration.value = value === '' ? null : Number(value)
  },
})

const generationOptions = computed(() => [
  { value: '', label: '全部世代' },
  ...availableGenerations.value.map(generation => ({ value: String(generation), label: `第 ${generation} 世` })),
])

const metricColsClass = computed(() =>
  span.value !== null ? 'sm:grid-cols-4' : 'sm:grid-cols-3',
)

function scrollToCentury(centuryStart: number) {
  const el = document.getElementById(`timeline-century-${centuryStart}`)
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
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

const { visible: showTop, scrollToTop: toTop } = useBackToTop()
</script>

<template>
  <div
    :class="inAdminShell ? 'timeline-root w-full text-foreground' : 'timeline-root min-h-screen w-full bg-background text-foreground'"
    data-testid="timeline-view"
  >
    <PublicationSubHeader
      v-if="!inAdminShell"
      :publicationId="publicationId"
      :sampleId="sampleId ?? undefined"
      :title="pubData.title"
      :subtitle="pubData.subtitle"
      activeTab="timeline"
      @back="goBack"
    />

    <main :class="inAdminShell ? 'pb-12' : 'mx-auto max-w-[1000px] px-4 pt-6 pb-20 sm:px-6'">
      <!-- Page Intro -->
      <div class="mb-5 flex flex-col gap-1">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h1 class="m-0 text-xl font-semibold tracking-tight text-foreground">大事年表</h1>
          <span v-if="totalPeopleCount > 0 && allEvents.length > 0" class="text-xs text-muted-foreground tabular-nums">
            年份覆盖 {{ distinctPeople }} / {{ totalPeopleCount }} 人（{{ coveragePercent }}%）
          </span>
        </div>
        <p v-if="earliest && latest" class="m-0 text-xs leading-relaxed text-muted-foreground">
          {{ pubData.title || '未命名族谱' }} ·
          {{ earliest }} 年至 {{ latest }} 年（跨度 {{ span }} 年），共收录 {{ totalEvents }} 条生卒记录、{{ distinctPeople }} 位族人
        </p>
        <p v-else class="m-0 text-xs leading-relaxed text-muted-foreground">
          {{ pubData.title || '未命名族谱' }} · 补充人物生卒年份后，这里将按时间顺序自动梳理家族年表与生平跨度。
        </p>
      </div>

      <!-- Hairline-Divided Metric Strip (dynamic columns, no trailing blank cell) -->
      <section
        v-if="allEvents.length > 0"
        class="mb-6 grid grid-cols-2 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card sm:divide-x sm:divide-y-0"
        :class="metricColsClass"
      >
        <div class="flex flex-col gap-1 px-4 py-3.5">
          <span class="text-xs text-muted-foreground">生卒记录</span>
          <span class="text-xl font-semibold tabular-nums text-foreground">{{ totalEvents }}</span>
        </div>
        <div class="flex flex-col gap-1 border-l border-border px-4 py-3.5 sm:border-l-0">
          <span class="text-xs text-muted-foreground">涉及族人</span>
          <span class="text-xl font-semibold tabular-nums text-foreground">{{ distinctPeople }}</span>
        </div>
        <div class="flex flex-col gap-1 px-4 py-3.5">
          <span class="text-xs text-muted-foreground">最早年份</span>
          <span class="text-xl font-semibold tabular-nums text-foreground">{{ earliest }}</span>
        </div>
        <div v-if="span !== null" class="flex flex-col gap-1 border-l border-border px-4 py-3.5 sm:border-l-0">
          <span class="text-xs text-muted-foreground">时间跨度</span>
          <span class="text-xl font-semibold tabular-nums text-foreground">
            {{ span }}<small class="ml-0.5 text-xs font-normal text-muted-foreground">年</small>
          </span>
        </div>
      </section>

      <!-- Empty State -->
      <BaseEmptyState
        v-if="allEvents.length === 0"
        size="lg"
        title="暂无带年份的生卒记录"
        description="在画布中为人物补充出生或逝世年份后，年表会自动按世纪与朝代排列展示。"
      >
        <BaseButton variant="secondary" @click="goBack">前往画布补充</BaseButton>
      </BaseEmptyState>

      <!-- Main Content -->
      <template v-else>
        <!-- Filter & Search Toolbar -->
        <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-2">
            <!-- View Mode Switch -->
            <div class="inline-flex gap-0.5 rounded-lg bg-muted p-0.5">
              <button
                type="button"
                class="tone-focus inline-flex cursor-pointer items-center gap-1.5 rounded-md border-0 px-2.5 py-1 text-xs transition-colors"
                :class="
                  viewMode === 'feed'
                    ? 'bg-background font-semibold text-foreground shadow-xs'
                    : 'bg-transparent font-medium text-muted-foreground hover:text-foreground'
                "
                @click="viewMode = 'feed'"
              >
                <GitCommitVertical class="size-3.5" />
                <span>时间轴</span>
              </button>
              <button
                type="button"
                class="tone-focus inline-flex cursor-pointer items-center gap-1.5 rounded-md border-0 px-2.5 py-1 text-xs transition-colors"
                :class="
                  viewMode === 'spectrum'
                    ? 'bg-background font-semibold text-foreground shadow-xs'
                    : 'bg-transparent font-medium text-muted-foreground hover:text-foreground'
                "
                @click="viewMode = 'spectrum'"
              >
                <GanttChart class="size-3.5" />
                <span>生平跨度</span>
              </button>
            </div>

            <!-- Event Type Filter -->
            <div v-if="viewMode === 'feed'" class="inline-flex gap-0.5 rounded-lg bg-muted p-0.5">
              <button
                type="button"
                class="tone-focus cursor-pointer rounded-md border-0 px-2.5 py-1 text-xs transition-colors"
                :class="
                  filterType === 'all'
                    ? 'bg-background font-semibold text-foreground shadow-xs'
                    : 'bg-transparent font-medium text-muted-foreground hover:text-foreground'
                "
                @click="filterType = 'all'"
              >
                全部 {{ allEvents.length }}
              </button>
              <button
                type="button"
                class="tone-focus cursor-pointer rounded-md border-0 px-2.5 py-1 text-xs transition-colors"
                :class="
                  filterType === 'birth'
                    ? 'bg-background font-semibold text-foreground shadow-xs'
                    : 'bg-transparent font-medium text-muted-foreground hover:text-foreground'
                "
                @click="filterType = 'birth'"
              >
                出生 {{ birthEventCount }}
              </button>
              <button
                type="button"
                class="tone-focus cursor-pointer rounded-md border-0 px-2.5 py-1 text-xs transition-colors"
                :class="
                  filterType === 'death'
                    ? 'bg-background font-semibold text-foreground shadow-xs'
                    : 'bg-transparent font-medium text-muted-foreground hover:text-foreground'
                "
                @click="filterType = 'death'"
              >
                逝世 {{ deathEventCount }}
              </button>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <AppSelect
              v-if="availableGenerations.length > 1"
              v-model="generationModel"
              :options="generationOptions"
              aria-label="筛选世代"
              variant="compact"
            />

            <div class="relative flex items-center">
              <Search class="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
              <input
                v-model="searchQuery"
                data-plain
                type="search"
                class="tone-focus h-8 w-48 rounded-md border border-input bg-card pl-8 pr-2.5 text-xs text-foreground outline-none transition-colors placeholder:text-muted-foreground hover:border-ring/50 focus:border-ring"
                placeholder="搜索姓名、年份或朝代..."
              />
            </div>
          </div>
        </div>

        <!-- 世纪快捷跳转锚点 -->
        <div
          v-if="viewMode === 'feed' && centuryGroups.length >= 2"
          class="mb-5 flex flex-wrap items-center gap-1.5"
        >
          <span class="text-xs text-muted-foreground">快速跳转：</span>
          <button
            v-for="g in centuryGroups"
            :key="`jump-${g.centuryStart}`"
            type="button"
            class="tone-focus inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-card px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-ring/50 hover:text-foreground"
            @click="scrollToCentury(g.centuryStart)"
          >
            <span class="tabular-nums">{{ g.centuryStart }}年代</span>
            <span v-if="g.eraName" class="text-muted-foreground/80">· {{ g.eraName }}</span>
            <span class="tabular-nums text-muted-foreground/80">({{ g.events.length }})</span>
          </button>
        </div>

        <!-- Mode 1: Chronological Feed (同一年份归并，清晰降噪) -->
        <section v-if="viewMode === 'feed'" class="relative pl-6">
          <div class="absolute bottom-3 left-2 top-2 w-px bg-border" aria-hidden="true" />

          <BaseEmptyState v-if="filteredEvents.length === 0" size="sm" title="未找到符合条件的记录" />

          <article
            v-for="g in centuryGroups"
            :id="`timeline-century-${g.centuryStart}`"
            :key="g.centuryStart"
            class="relative mb-8 scroll-mt-24 last:mb-0"
          >
            <header class="-ml-6 mb-3 flex items-center gap-3">
              <div class="size-4 shrink-0 rounded-full border-[3px] border-background bg-foreground ring-1 ring-border" />
              <div class="flex flex-wrap items-baseline gap-2">
                <h2 class="m-0 text-sm font-semibold text-foreground">{{ centuryLabel(g.centuryStart) }}</h2>
                <BaseTag v-if="g.eraName" size="sm" pill>{{ g.eraName }}</BaseTag>
                <span class="text-xs text-muted-foreground tabular-nums">
                  {{ g.events.length }} 条记录 · {{ g.people }} 人（{{ g.births }} 生 / {{ g.deaths }} 卒）
                </span>
              </div>
            </header>

            <div class="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
              <div
                v-for="yg in g.yearGroups"
                :key="yg.year"
                class="grid grid-cols-1 sm:grid-cols-[148px_1fr]"
              >
                <!-- 左侧同一年份锚点 -->
                <div class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 border-b border-border/60 bg-muted/20 px-4 py-2.5 sm:flex-col sm:border-r sm:border-b-0 sm:py-3">
                  <span class="font-mono text-sm font-semibold tabular-nums text-foreground">{{ yg.year }} 年</span>
                  <span v-if="yg.eraLabel" class="text-xs leading-snug text-muted-foreground">
                    {{ yg.eraLabel }}
                  </span>
                </div>

                <!-- 右侧同一年内全部事件 -->
                <div class="divide-y divide-border/60">
                  <div
                    v-for="(e, idx) in yg.events"
                    :key="`${e.person.id}-${e.type}-${e.year}-${idx}`"
                    class="event group flex cursor-pointer items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/40"
                    @click="goPerson(e.person.id)"
                  >
                    <span
                      class="flex size-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold"
                      :class="
                        e.type === 'birth'
                          ? e.person.gender === 'female'
                            ? 'bg-[var(--color-female-muted)] text-[var(--color-female)]'
                            : 'bg-[var(--color-male-muted)] text-[var(--color-male)]'
                          : 'bg-muted text-muted-foreground'
                      "
                    >
                      {{ e.type === 'birth' ? '生' : '卒' }}
                    </span>

                    <div class="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm">
                      <strong class="font-semibold text-foreground">{{ e.person.name }}</strong>
                      <span v-if="e.generation" class="text-xs text-muted-foreground tabular-nums">
                        第 {{ e.generation }} 世
                      </span>
                      <span class="text-xs text-muted-foreground">
                        {{ e.type === 'birth' ? '出生' : '逝世' }}
                        <template v-if="e.label && e.label !== `${e.year}年` && e.label !== String(e.year)">
                          · {{ e.label }}
                        </template>
                      </span>
                      <span v-if="e.ageAtDeath !== undefined" class="text-xs font-medium text-foreground tabular-nums">
                        享年 {{ e.ageAtDeath }} 岁
                      </span>
                    </div>

                    <div
                      class="hidden shrink-0 items-center gap-0.5 text-xs text-muted-foreground transition-colors group-hover:text-foreground sm:flex"
                    >
                      <span>定位</span>
                      <ChevronRight class="size-3.5" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </article>
        </section>

        <!-- Mode 2: Lifespan Spectrum (带年份刻度尺与在世渐隐标示) -->
        <section v-else-if="viewMode === 'spectrum'" class="overflow-hidden rounded-xl border border-border bg-card">
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3.5">
            <div class="flex flex-wrap items-center gap-3">
              <span class="text-xs font-medium text-foreground">族人生平跨度图</span>
              <span class="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <span class="inline-block size-2.5 rounded-sm bg-[var(--color-male)]" />男
                <span class="ml-1 inline-block size-2.5 rounded-sm bg-[var(--color-female)]" />女
              </span>
            </div>
            <span class="font-mono text-xs tabular-nums text-muted-foreground">{{ minYear }} — {{ maxYear }} 年</span>
          </div>

          <BaseEmptyState v-if="lifespanItems.length === 0" size="sm" title="未找到符合条件的生卒数据" />

          <template v-else>
            <!-- 年份参考刻度尺行 -->
            <div class="hidden grid-cols-[164px_1fr_84px] items-center gap-3 border-b border-border bg-muted/25 px-5 py-2 sm:grid">
              <span class="text-xs text-muted-foreground">族人</span>
              <div class="relative h-4 w-full">
                <span class="absolute left-0 top-0 font-mono text-xs tabular-nums text-muted-foreground">{{ minYear }}</span>
                <span
                  v-for="tick in spectrumTicks"
                  :key="tick.year"
                  class="absolute top-0 -translate-x-1/2 font-mono text-xs tabular-nums text-muted-foreground"
                  :style="{ left: `${tick.leftPercent}%` }"
                >
                  {{ tick.year }}
                </span>
                <span class="absolute right-0 top-0 font-mono text-xs tabular-nums text-muted-foreground">{{ maxYear }}</span>
              </div>
              <span class="text-right text-xs text-muted-foreground">年代</span>
            </div>

            <div class="divide-y divide-border">
              <div
                v-for="item in lifespanItems"
                :key="item.person.id"
                class="grid cursor-pointer grid-cols-1 items-center gap-3 px-5 py-2.5 transition-colors hover:bg-muted/40 sm:grid-cols-[164px_1fr_84px]"
                @click="goPerson(item.person.id)"
              >
                <div class="flex min-w-0 items-center gap-2.5">
                  <div
                    class="flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
                    :class="
                      item.person.gender === 'female'
                        ? 'bg-[var(--color-female-muted)] text-[var(--color-female)]'
                        : 'bg-[var(--color-male-muted)] text-[var(--color-male)]'
                    "
                  >
                    {{ item.person.name.slice(0, 1) }}
                  </div>
                  <div class="flex min-w-0 flex-col">
                    <strong class="truncate text-xs font-semibold text-foreground">{{ item.person.name }}</strong>
                    <span class="truncate text-xs text-muted-foreground tabular-nums">
                      {{ item.generation ? `第${item.generation}世` : '' }}
                      {{ item.lifespan !== null ? `· ${item.lifespan}岁` : item.isOngoing ? '· 在世' : '' }}
                    </span>
                  </div>
                </div>

                <div class="relative h-6 w-full overflow-hidden rounded-md bg-muted">
                  <!-- 纵向年份参考刻度线 -->
                  <span
                    v-for="tick in spectrumTicks"
                    :key="`line-${tick.year}`"
                    class="pointer-events-none absolute bottom-0 top-0 w-px bg-border/70"
                    :style="{ left: `${tick.leftPercent}%` }"
                    aria-hidden="true"
                  />

                  <div
                    class="absolute bottom-0.5 top-0.5 flex items-center overflow-hidden rounded-sm px-2 text-xs font-medium text-[var(--tone-neutral-0)]"
                    :class="[
                      item.person.gender === 'female' ? 'bg-[var(--color-female)]' : 'bg-[var(--color-male)]',
                      item.isOngoing && 'spectrum-bar-ongoing',
                    ]"
                    :style="{
                      left: `${getLifespanBarLeft(item.birthYear)}%`,
                      width: `${getLifespanBarWidth(item)}%`,
                    }"
                    :title="`${item.person.name}: ${item.birthYear} — ${item.deathYear ?? (item.isOngoing ? '至今' : '卒年不详')}`"
                  >
                    <span class="truncate tabular-nums">
                      {{ item.birthYear }}{{ item.deathYear ? `–${item.deathYear}` : item.isOngoing ? '–今' : '' }}
                    </span>
                  </div>
                </div>

                <div class="truncate text-right text-xs text-muted-foreground">
                  {{ item.era.eraName || item.era.reign || item.era.dynasty || `${item.birthYear}年` }}
                </div>
              </div>
            </div>
          </template>
        </section>
      </template>

      <!-- Back to top -->
      <button
        v-show="showTop"
        type="button"
        class="tone-focus fixed bottom-5 right-5 z-40 inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card/95 px-3 text-xs font-medium text-foreground shadow-sm backdrop-blur-md transition-colors hover:bg-muted"
        @click="toTop"
      >
        <ArrowUp class="size-3.5" />
        <span>顶部</span>
      </button>
    </main>
  </div>
</template>

<style scoped>
.spectrum-bar-ongoing {
  border-right: 2px dashed var(--tone-neutral-0);
}
</style>
