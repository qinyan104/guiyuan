<script setup lang="ts">
import { computed, inject } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowLeft } from 'lucide-vue-next'
import { PUBLICATION_CONTEXT_KEY, type PublicationData } from '../types/family'
import DarkModeToggle from '../components/DarkModeToggle.vue'
import BaseEmptyState from '../components/BaseEmptyState.vue'
import BaseButton from '../components/BaseButton.vue'
import BaseTag from '../components/BaseTag.vue'
import { usePublicationStats } from '../composables/usePublicationStats'

const props = defineProps<{ publicationId: number }>()
const router = useRouter()
const context = inject(PUBLICATION_CONTEXT_KEY)!
const pubData = computed<PublicationData>(() => context.pub.publication)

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
  router.push({ name: 'workbench', params: { id: props.publicationId } })
}

function goPerson(personId: string) {
  router.push({
    name: 'workbench',
    params: { id: props.publicationId },
    query: { personId },
  })
}
</script>

<template>
  <div class="chronicle-root min-h-screen w-full bg-background text-foreground" data-testid="stats-view">
    <div class="mx-auto max-w-[1040px] px-4 pt-4 pb-20 sm:px-6">
      <!-- Topbar -->
      <header
        class="sticky top-3.5 z-30 mb-6 flex items-center justify-between gap-4 rounded-xl border border-border bg-card/95 px-4 py-2.5 backdrop-blur-md"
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
            <span class="shrink-0 font-semibold text-primary">宗族洞察数据</span>
          </div>
        </div>
        <DarkModeToggle />
      </header>

      <!-- Hero Card -->
      <header class="mb-6 flex flex-col gap-5 rounded-xl border border-border bg-card p-6 sm:flex-row sm:items-start">
        <div
          class="flex size-12 shrink-0 items-center justify-center rounded-xl border border-border bg-muted text-xl font-bold text-foreground"
        >
          谱
        </div>
        <div class="min-w-0 flex-1">
          <div class="mb-1 text-xs font-semibold tracking-wider text-muted-foreground">宗族洞察</div>
          <h1 class="m-0 mb-2 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            {{ pubData.title || '未命名族谱' }}
          </h1>
          <p v-if="narrativeSummary" class="m-0 mb-1 text-sm leading-relaxed text-muted-foreground">
            {{ narrativeSummary }}
          </p>
          <p v-if="pubData.subtitle" class="m-0 text-xs text-muted-foreground">{{ pubData.subtitle }}</p>
        </div>

        <div
          v-if="clanHallInfo && (clanHallInfo.hall || clanHallInfo.origin)"
          class="flex shrink-0 flex-col items-center justify-center gap-1 self-start rounded-xl border border-border bg-muted/50 px-5 py-3 text-center sm:self-center"
        >
          <span v-if="clanHallInfo.origin" class="text-[11px] font-medium text-muted-foreground">
            {{ clanHallInfo.origin }}郡望
          </span>
          <strong v-if="clanHallInfo.hall" class="text-base font-bold text-foreground">
            {{ clanHallInfo.hall }}
          </strong>
          <span v-if="clanHallInfo.motto" class="text-[11px] text-muted-foreground">
            “{{ clanHallInfo.motto }}”
          </span>
        </div>
      </header>

      <!-- Core Metrics Strip -->
      <section class="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div class="flex flex-col gap-1 rounded-xl border border-border bg-card p-4">
          <span class="text-xs font-medium text-muted-foreground">谱载族人</span>
          <span class="text-2xl font-bold tabular-nums text-foreground">{{ totalCount }}</span>
        </div>
        <div class="flex flex-col gap-1 rounded-xl border border-border bg-card p-4">
          <span class="text-xs font-medium text-muted-foreground">传承世代</span>
          <span class="text-2xl font-bold tabular-nums text-foreground">{{ generationCount || '—' }}</span>
        </div>
        <div class="flex flex-col gap-1 rounded-xl border border-border bg-card p-4">
          <span class="text-xs font-medium text-muted-foreground">在世 / 归真</span>
          <span class="text-2xl font-bold tabular-nums text-foreground">{{ aliveCount }} / {{ deceasedCount }}</span>
        </div>
        <div class="flex flex-col gap-1 rounded-xl border border-border bg-card p-4">
          <span class="text-xs font-medium text-muted-foreground">男丁比例 ({{ maleCount }}人)</span>
          <span class="text-2xl font-bold tabular-nums text-foreground">
            {{ malePercent }}<small class="ml-0.5 text-xs font-normal text-muted-foreground">%</small>
          </span>
        </div>
        <div v-if="timelineSpan !== null" class="flex flex-col gap-1 rounded-xl border border-border bg-card p-4">
          <span class="text-xs font-medium text-muted-foreground">历代跨度</span>
          <span class="text-2xl font-bold tabular-nums text-foreground">
            {{ timelineSpan }}<small class="ml-0.5 text-xs font-normal text-muted-foreground">年</small>
          </span>
        </div>
        <div v-if="avgLifespan !== null" class="flex flex-col gap-1 rounded-xl border border-border bg-card p-4">
          <span class="text-xs font-medium text-muted-foreground">族人平均寿数</span>
          <span class="text-2xl font-bold tabular-nums text-foreground">
            {{ avgLifespan }}<small class="ml-0.5 text-xs font-normal text-muted-foreground">岁</small>
          </span>
        </div>
      </section>

      <!-- Generation Progression -->
      <section class="mb-6 rounded-xl border border-border bg-card p-6">
        <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            <div class="flex size-8 items-center justify-center rounded-xl bg-muted text-sm font-semibold text-foreground">
              代
            </div>
            <div>
              <h2 class="m-0 text-base font-semibold text-foreground">世代繁衍金字塔</h2>
              <p class="m-0 mt-0.5 text-xs text-muted-foreground">历代人口阶梯繁衍，开枝散叶传承脉络</p>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <BaseTag v-if="peakGeneration" variant="accent" pill>
              繁衍鼎盛：第 {{ peakGeneration[0] }} 代 ({{ peakGeneration[1] }}人)
            </BaseTag>
            <BaseTag pill>{{ generationCount }} 代共承</BaseTag>
          </div>
        </div>

        <BaseEmptyState v-if="generationDistribution.length === 0" size="sm" title="暂无世代数据" />
        <div v-else class="flex flex-col gap-2.5">
          <div
            v-for="stat in generationDetails"
            :key="stat.generation"
            class="grid grid-cols-[110px_1fr_56px] items-center gap-3 sm:grid-cols-[130px_1fr_64px]"
          >
            <div class="flex flex-col">
              <strong class="text-xs font-semibold text-foreground">
                {{ stat.generation === 0 ? '未归世' : `第 ${stat.generation} 世` }}
              </strong>
              <small class="text-[11px] text-muted-foreground">{{ stat.male }} 男 · {{ stat.female }} 女</small>
            </div>

            <div class="h-6 w-full overflow-hidden rounded-lg bg-muted">
              <div
                class="flex h-full items-center rounded-lg bg-primary px-2.5 transition-[width] duration-300"
                :style="{ width: `${(stat.count / maxGenCount) * 100}%` }"
              >
                <span
                  v-if="stat.count / maxGenCount > 0.15"
                  class="whitespace-nowrap text-[11px] font-semibold text-primary-foreground"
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
        <div class="rounded-xl border border-border bg-card p-6">
          <div class="mb-5 flex items-center justify-between gap-2">
            <div class="flex items-center gap-3">
              <div class="flex size-8 items-center justify-center rounded-xl bg-muted text-sm font-semibold text-foreground">
                寿
              </div>
              <div>
                <h2 class="m-0 text-base font-semibold text-foreground">寿数考录</h2>
                <p class="m-0 mt-0.5 text-xs text-muted-foreground">有生卒年记载之先祖享寿分布</p>
              </div>
            </div>
            <BaseTag v-if="avgLifespan !== null" pill>均寿 {{ avgLifespan }} 岁</BaseTag>
          </div>

          <BaseEmptyState
            v-if="lifespans.length === 0"
            size="sm"
            title="补充生卒年数据后将在此展现寿数分布"
          />
          <div v-else class="flex flex-col gap-4">
            <div
              v-if="oldestPerson"
              class="flex cursor-pointer flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/50 px-3.5 py-2.5 transition-colors hover:bg-muted"
              @click="goPerson(oldestPerson.id)"
            >
              <BaseTag size="sm" variant="accent" pill>最高寿先祖</BaseTag>
              <strong class="text-xs font-semibold text-foreground">{{ oldestPerson.name }}</strong>
              <span class="text-xs font-semibold text-primary">享寿 {{ oldestPerson.years }} 岁</span>
              <small class="ml-auto text-[11px] text-muted-foreground">
                ({{ oldestPerson.birth }}—{{ oldestPerson.death }})
              </small>
            </div>

            <div class="flex flex-col gap-2">
              <div
                v-for="[b, c] in lifespanBuckets"
                :key="b"
                class="grid grid-cols-[80px_1fr_48px] items-center gap-2.5"
              >
                <span class="text-xs text-muted-foreground">{{ b }}</span>
                <div class="h-3.5 overflow-hidden rounded-full bg-muted">
                  <div
                    class="h-full rounded-full bg-primary/80 transition-[width] duration-300"
                    :style="{ width: `${(c / maxBucket) * 100}%` }"
                  />
                </div>
                <span class="text-right text-xs font-semibold tabular-nums text-foreground">{{ c }} 人</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Name Characters -->
        <div class="rounded-xl border border-border bg-card p-6">
          <div class="mb-5 flex items-center justify-between gap-2">
            <div class="flex items-center gap-3">
              <div class="flex size-8 items-center justify-center rounded-xl bg-muted text-sm font-semibold text-foreground">
                派
              </div>
              <div>
                <h2 class="m-0 text-base font-semibold text-foreground">昭穆字派高频字</h2>
                <p class="m-0 mt-0.5 text-xs text-muted-foreground">名讳字辈传承用字洞察</p>
              </div>
            </div>
            <BaseTag pill>字辈前列</BaseTag>
          </div>

          <BaseEmptyState v-if="nameCharDist.length === 0" size="sm" title="暂无足够名讳数据" />
          <div v-else class="grid grid-cols-4 gap-2">
            <div
              v-for="[char, count] in nameCharDist"
              :key="char"
              class="flex flex-col items-center gap-1 rounded-xl border border-border bg-muted/40 py-2.5 transition-colors hover:bg-muted"
            >
              <span class="text-xl font-bold text-foreground">{{ char }}</span>
              <span class="text-[11px] tabular-nums text-muted-foreground">{{ count }} 人</span>
            </div>
          </div>
        </div>
      </section>

      <!-- Surnames -->
      <section class="rounded-xl border border-border bg-card p-6">
        <div class="mb-5 flex items-center justify-between gap-2">
          <div class="flex items-center gap-3">
            <div class="flex size-8 items-center justify-center rounded-xl bg-muted text-sm font-semibold text-foreground">
              宗
            </div>
            <div>
              <h2 class="m-0 text-base font-semibold text-foreground">姓氏与通婚氏族</h2>
              <p class="m-0 mt-0.5 text-xs text-muted-foreground">本宗宗支与主要配偶氏族源流</p>
            </div>
          </div>
          <BaseTag pill>Top {{ surnameDist.length }}</BaseTag>
        </div>

        <BaseEmptyState v-if="surnameDist.length === 0" size="sm" title="暂无姓氏数据" />
        <div v-else class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div
            v-for="([s, c], idx) in surnameDist"
            :key="s"
            class="flex flex-col gap-2 rounded-xl border border-border bg-muted/30 p-3.5"
          >
            <div class="flex items-center gap-2.5">
              <div
                class="flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold"
                :class="idx === 0 ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground'"
              >
                {{ s }}
              </div>
              <div class="flex min-w-0 flex-col">
                <strong class="truncate text-sm font-semibold text-foreground">{{ s }}氏</strong>
                <span class="truncate text-[11px] text-muted-foreground">{{ c }} 位族人 / 配偶</span>
              </div>
            </div>
            <div class="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                class="h-full rounded-full bg-primary transition-[width] duration-300"
                :style="{ width: `${(c / maxSurname) * 100}%` }"
              />
            </div>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>
