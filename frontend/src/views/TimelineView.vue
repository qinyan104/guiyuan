<script setup lang="ts">
import { computed, inject } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowLeft, ArrowUp, ChevronRight, GitCommitVertical, GanttChart, Search } from 'lucide-vue-next'
import { PUBLICATION_CONTEXT_KEY, type PublicationData } from '../types/family'
import DarkModeToggle from '../components/DarkModeToggle.vue'
import BaseEmptyState from '../components/BaseEmptyState.vue'
import BaseButton from '../components/BaseButton.vue'
import BaseTag from '../components/BaseTag.vue'
import AppSelect from '../components/AppSelect.vue'
import { useTimelineData } from '../composables/useTimelineData'
import { useBackToTop } from '../composables/useBackToTop'

const props = defineProps<{ publicationId: number }>()
const router = useRouter()
const context = inject(PUBLICATION_CONTEXT_KEY)!
const pubData = computed<PublicationData>(() => context.pub.publication)

const timeline = useTimelineData(pubData)
const {
  viewMode,
  filterType,
  searchQuery,
  selectedGeneration,
  allEvents,
  availableGenerations,
  filteredEvents,
  centuryGroups,
  lifespanItems,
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

function goBack() {
  router.push({ name: 'workbench', params: { id: props.publicationId } })
}

function goPerson(personId: string) {
  router.push({
    name: 'workbench',
    params: { id: props.publicationId },
    query: { personId },
  })
}

const { visible: showTop, scrollToTop: toTop } = useBackToTop()
</script>

<template>
  <div class="timeline-root min-h-screen w-full bg-background text-foreground" data-testid="timeline-view">
    <div class="mx-auto max-w-[1040px] px-4 pt-4 pb-20 sm:px-6">
      <!-- Topbar -->
      <header
        class="sticky top-3.5 z-30 mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/95 px-4 py-2.5 backdrop-blur-md"
      >
        <div class="flex min-w-0 items-center gap-3">
          <BaseButton size="sm" variant="secondary" title="返回画布" @click="goBack">
            <ArrowLeft class="size-3.5" />
            <span>返回画布</span>
          </BaseButton>
          <span class="h-4 w-px shrink-0 bg-border" aria-hidden="true" />
          <div class="flex min-w-0 items-center gap-2 text-xs">
            <span class="max-w-[220px] truncate font-semibold text-foreground">
              {{ pubData.title || '未命名族谱' }}
            </span>
            <span class="text-muted-foreground">/</span>
            <span class="shrink-0 font-semibold text-primary">宗谱编年史</span>
          </div>
        </div>

        <div class="flex shrink-0 items-center gap-2.5">
          <div v-if="allEvents.length > 0" class="inline-flex gap-0.5 rounded-md border border-border bg-muted/60 p-0.5">
            <button
              type="button"
              class="inline-flex cursor-pointer items-center gap-1.5 rounded-full border-0 px-3 py-1 text-xs transition-colors"
              :class="
                viewMode === 'feed'
                  ? 'bg-background font-semibold text-foreground shadow-xs'
                  : 'bg-transparent font-medium text-muted-foreground hover:text-foreground'
              "
              @click="viewMode = 'feed'"
            >
              <GitCommitVertical class="size-3.5" />
              <span>编年史卷</span>
            </button>
            <button
              type="button"
              class="inline-flex cursor-pointer items-center gap-1.5 rounded-full border-0 px-3 py-1 text-xs transition-colors"
              :class="
                viewMode === 'spectrum'
                  ? 'bg-background font-semibold text-foreground shadow-xs'
                  : 'bg-transparent font-medium text-muted-foreground hover:text-foreground'
              "
              @click="viewMode = 'spectrum'"
            >
              <GanttChart class="size-3.5" />
              <span>先祖长河</span>
            </button>
          </div>
          <DarkModeToggle />
        </div>
      </header>

      <!-- Hero Card -->
      <header class="mb-6 flex items-start gap-5 rounded-xl border border-border bg-card p-6">
        <div
          class="flex size-12 shrink-0 items-center justify-center rounded-xl border border-border bg-muted text-xl font-bold text-foreground"
        >
          历
        </div>
        <div class="min-w-0 flex-1">
          <div class="mb-1 text-xs font-semibold tracking-wider text-muted-foreground">宗谱编年史</div>
          <h1 class="m-0 mb-2 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            {{ pubData.title || '未命名族谱' }}
          </h1>
          <p v-if="earliest && latest" class="m-0 text-sm leading-relaxed text-muted-foreground">
            溯古及今，自 <strong class="font-semibold text-foreground">{{ earliest }}</strong> 年至
            <strong class="font-semibold text-foreground">{{ latest }}</strong> 年，跨越
            <strong class="font-semibold text-foreground">{{ span }}</strong> 载光阴，
            收录 <strong class="font-semibold text-foreground">{{ totalEvents }}</strong> 个纪事节点，汇聚
            <strong class="font-semibold text-foreground">{{ distinctPeople }}</strong> 位先祖族人生卒岁华。
          </p>
          <p v-else class="m-0 text-sm text-muted-foreground">补充人物生卒年份后，编年史将在此徐徐展开。</p>
        </div>
      </header>

      <!-- Metric Strip -->
      <section v-if="allEvents.length > 0" class="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div class="flex flex-col gap-1 rounded-xl border border-border bg-card p-4">
          <span class="text-xs font-medium text-muted-foreground">纪事节点</span>
          <span class="text-2xl font-bold tabular-nums text-foreground">{{ totalEvents }}</span>
        </div>
        <div class="flex flex-col gap-1 rounded-xl border border-border bg-card p-4">
          <span class="text-xs font-medium text-muted-foreground">有据族人</span>
          <span class="text-2xl font-bold tabular-nums text-foreground">{{ distinctPeople }}</span>
        </div>
        <div class="flex flex-col gap-1 rounded-xl border border-border bg-card p-4">
          <span class="text-xs font-medium text-muted-foreground">肇始之年</span>
          <span class="text-2xl font-bold tabular-nums text-foreground">{{ earliest }}</span>
        </div>
        <div v-if="span !== null" class="flex flex-col gap-1 rounded-xl border border-border bg-card p-4">
          <span class="text-xs font-medium text-muted-foreground">时空跨度</span>
          <span class="text-2xl font-bold tabular-nums text-foreground">
            {{ span }}<small class="ml-0.5 text-xs font-normal text-muted-foreground">年</small>
          </span>
        </div>
      </section>

      <!-- Empty State -->
      <BaseEmptyState
        v-if="allEvents.length === 0"
        seal="纪"
        size="lg"
        title="暂无带年份的族人纪事"
        description="在画布中为先祖人物补充生卒年或干支纪年后，编年史将在此自动排定朝代纪年与时空长卷。"
      >
        <BaseButton variant="secondary" @click="goBack">前往画布补充</BaseButton>
      </BaseEmptyState>

      <!-- Main Content -->
      <template v-else>
        <!-- Filter & Search Toolbar -->
        <div class="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap gap-1.5">
            <button
              type="button"
              class="cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors"
              :class="
                filterType === 'all'
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground'
              "
              @click="filterType = 'all'"
            >
              全部 ({{ allEvents.length }})
            </button>
            <button
              type="button"
              class="cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors"
              :class="
                filterType === 'birth'
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground'
              "
              @click="filterType = 'birth'"
            >
              诞辰 ({{ allEvents.filter(e => e.type === 'birth').length }})
            </button>
            <button
              type="button"
              class="cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors"
              :class="
                filterType === 'death'
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground'
              "
              @click="filterType = 'death'"
            >
              归真 ({{ allEvents.filter(e => e.type === 'death').length }})
            </button>
          </div>

          <div class="flex flex-wrap items-center gap-2.5">
            <AppSelect
              v-if="availableGenerations.length > 1"
              v-model="generationModel"
              :options="generationOptions"
              aria-label="筛选世代"
              variant="compact"
            />

            <div class="relative flex items-center">
              <Search class="pointer-events-none absolute left-3 size-3.5 text-muted-foreground" />
              <input
                v-model="searchQuery"
                data-plain
                type="search"
                class="h-9 w-48 rounded-md border border-input bg-card pl-8 pr-3 text-xs text-foreground outline-none transition-all placeholder:text-muted-foreground hover:border-ring/50 focus:w-56 focus:border-ring focus:ring-2 focus:ring-ring/15"
                placeholder="搜索名讳、年份或朝代..."
              />
            </div>
          </div>
        </div>

        <!-- Mode 1: Chronological Feed -->
        <section v-if="viewMode === 'feed'" class="relative pl-8">
          <div class="absolute bottom-3 left-2.5 top-2 w-0.5 bg-border" aria-hidden="true" />

          <BaseEmptyState v-if="filteredEvents.length === 0" size="sm" title="未检索到符合条件的纪事节点" />

          <article v-for="g in centuryGroups" :key="g.centuryStart" class="relative mb-9 last:mb-0">
            <header class="-ml-8 mb-4 flex items-start gap-4">
              <div class="mt-1 size-5 shrink-0 rounded-full border-4 border-background bg-primary ring-2 ring-border" />
              <div class="flex flex-col gap-1">
                <div class="flex items-center gap-2.5">
                  <h2 class="m-0 text-base font-semibold text-foreground">{{ centuryLabel(g.centuryStart) }}</h2>
                  <BaseTag v-if="g.eraName" size="sm" variant="accent" pill>{{ g.eraName }}</BaseTag>
                </div>
                <p class="m-0 text-xs text-muted-foreground">
                  谱载 <strong class="font-semibold text-foreground">{{ g.events.length }}</strong> 次生卒纪事 ·
                  <strong class="font-semibold text-foreground">{{ g.people }}</strong> 位族人 ·
                  {{ g.births }} 诞辰 / {{ g.deaths }} 归真
                </p>
              </div>
            </header>

            <div class="flex flex-col gap-2">
              <div
                v-for="(e, idx) in g.events"
                :key="`${e.person.id}-${e.type}-${e.year}-${idx}`"
                class="event flex cursor-pointer items-center gap-3.5 rounded-xl border border-border bg-card px-4 py-3 text-left transition-colors hover:border-foreground/25 hover:bg-muted/40"
                @click="goPerson(e.person.id)"
              >
                <div
                  class="flex size-8 shrink-0 items-center justify-center rounded-xl text-xs font-bold"
                  :class="
                    e.type === 'birth'
                      ? e.person.gender === 'female'
                        ? 'bg-[var(--color-female-muted)] text-[var(--color-female)]'
                        : 'bg-[var(--color-male-muted)] text-[var(--color-male)]'
                      : 'bg-muted text-muted-foreground'
                  "
                >
                  {{ e.type === 'birth' ? '诞' : '殁' }}
                </div>

                <div class="min-w-0 flex-1">
                  <div class="mb-1 flex flex-wrap items-center gap-1.5">
                    <span class="font-mono text-xs font-semibold tabular-nums text-foreground">{{ e.year }} 年</span>
                    <BaseTag v-if="e.era.fullLabel" size="sm" pill>{{ e.era.fullLabel }}</BaseTag>
                    <BaseTag v-if="e.generation" size="sm" variant="accent" pill>第 {{ e.generation }} 世</BaseTag>
                  </div>
                  <div class="flex flex-wrap items-baseline gap-2 text-sm">
                    <strong class="font-semibold text-foreground">{{ e.person.name }}</strong>
                    <span class="text-xs text-muted-foreground">
                      {{ e.type === 'birth' ? '诞生' : '归真' }} · {{ e.label }}
                    </span>
                    <span v-if="e.ageAtDeath !== undefined" class="text-xs font-medium text-primary">
                      享寿 {{ e.ageAtDeath }} 岁
                    </span>
                  </div>
                </div>

                <div class="hidden shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground sm:flex">
                  <span>画布定位</span>
                  <ChevronRight class="size-3.5" />
                </div>
              </div>
            </div>
          </article>
        </section>

        <!-- Mode 2: Lifespan Spectrum -->
        <section v-else-if="viewMode === 'spectrum'" class="rounded-xl border border-border bg-card p-6">
          <p class="m-0 mb-5 text-xs leading-relaxed text-muted-foreground">
            先祖长河图以时空为轴，直观展开每位族人的生平跨度与当代历史朝代对照。
            时空始于 <strong class="font-semibold text-foreground">{{ minYear }}</strong> 年，迄于
            <strong class="font-semibold text-foreground">{{ maxYear }}</strong> 年。
          </p>

          <BaseEmptyState v-if="lifespanItems.length === 0" size="sm" title="未检索到符合条件的族人生卒数据" />

          <div v-else class="flex flex-col gap-2">
            <div
              v-for="item in lifespanItems"
              :key="item.person.id"
              class="grid cursor-pointer grid-cols-1 items-center gap-3 rounded-xl border border-border bg-muted/25 px-3.5 py-2.5 transition-colors hover:bg-muted/60 sm:grid-cols-[170px_1fr_90px]"
              @click="goPerson(item.person.id)"
            >
              <div class="flex items-center gap-2.5 min-w-0">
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
                  <span class="truncate text-[11px] text-muted-foreground">
                    {{ item.generation ? `第${item.generation}世` : '' }}
                    {{ item.lifespan !== null ? `· 享寿${item.lifespan}岁` : '' }}
                  </span>
                </div>
              </div>

              <div class="relative h-6 w-full overflow-hidden rounded-full bg-muted">
                <div
                  class="absolute top-0.5 bottom-0.5 flex items-center overflow-hidden rounded-full px-2 text-[10px] font-semibold text-primary-foreground"
                  :class="item.person.gender === 'female' ? 'bg-rose-500/80' : 'bg-primary'"
                  :style="{
                    left: `${getLifespanBarLeft(item.birthYear)}%`,
                    width: `${getLifespanBarWidth(item)}%`,
                  }"
                  :title="`${item.person.name}: ${item.birthYear} — ${item.deathYear ?? '今'}`"
                >
                  <span class="truncate tabular-nums">
                    {{ item.birthYear }}{{ item.deathYear ? `-${item.deathYear}` : '' }}
                  </span>
                </div>
              </div>

              <div class="truncate text-right text-[11px] font-medium text-muted-foreground">
                {{ item.era.eraName || item.era.reign || item.era.dynasty || `${item.birthYear}年` }}
              </div>
            </div>
          </div>
        </section>
      </template>

      <!-- Back to top -->
      <button
        v-show="showTop"
        type="button"
        class="fixed bottom-6 right-6 z-40 inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground shadow-md transition-colors hover:bg-muted"
        @click="toTop"
      >
        <ArrowUp class="size-3.5" />
        <span>顶部</span>
      </button>
    </div>
  </div>
</template>
