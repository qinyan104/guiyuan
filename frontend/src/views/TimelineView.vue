<script setup lang="ts">
import { computed, inject } from 'vue'
import { useRouter } from 'vue-router'
import { PUBLICATION_CONTEXT_KEY, type PublicationData } from '../types/family'
import DarkModeToggle from '../components/DarkModeToggle.vue'
import BaseEmptyState from '../components/BaseEmptyState.vue'
import BaseButton from '../components/BaseButton.vue'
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
  <div class="timeline-root" data-testid="timeline-view">
    <div class="page-container">
      <!-- Standard Top Navigation Bar -->
      <header class="topbar">
        <div class="topbar-left">
          <button class="back-btn" type="button" title="返回画布" @click="goBack">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="19" y1="12" x2="5" y2="12" />
              <polyline points="12 19 5 12 12 5" />
            </svg>
            <span>返回画布</span>
          </button>
          <div class="topbar-divider"></div>
          <div class="topbar-breadcrumb">
            <span class="topbar-pub-title">{{ pubData.title || '未命名族谱' }}</span>
            <span class="topbar-crumb-sep">/</span>
            <span class="topbar-page-label">宗谱编年史</span>
          </div>
        </div>

        <div class="topbar-right">
          <!-- View Mode Switch -->
          <div v-if="allEvents.length > 0" class="view-switch-pill">
            <button
              type="button"
              :class="['switch-btn', { active: viewMode === 'feed' }]"
              @click="viewMode = 'feed'"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <line x1="12" y1="2" x2="12" y2="22" /><circle cx="12" cy="7" r="3" /><circle cx="12" cy="17" r="3" />
              </svg>
              <span>编年史卷</span>
            </button>
            <button
              type="button"
              :class="['switch-btn', { active: viewMode === 'spectrum' }]"
              @click="viewMode = 'spectrum'"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <line x1="4" y1="6" x2="20" y2="6" /><line x1="4" y1="12" x2="16" y2="12" /><line x1="8" y1="18" x2="20" y2="18" />
              </svg>
              <span>先祖长河</span>
            </button>
          </div>
          <DarkModeToggle />
        </div>
      </header>

      <!-- Hero Card -->
      <header class="hero">
        <div class="hero-seal">历</div>
        <div class="hero-text">
          <div class="hero-eyebrow">宗谱编年史</div>
          <h1>{{ pubData.title || '未命名族谱' }}</h1>
          <p v-if="earliest && latest" class="hero-narrative">
            溯古及今，自 <strong>{{ earliest }}</strong> 年至 <strong>{{ latest }}</strong> 年，跨越 <strong>{{ span }}</strong> 载光阴，
            收录 <strong>{{ totalEvents }}</strong> 个纪事节点，汇聚 <strong>{{ distinctPeople }}</strong> 位先祖族人生卒岁华。
          </p>
          <p v-else class="hero-narrative">补充人物生卒年份后，编年史将在此徐徐展开。</p>
        </div>
      </header>

      <!-- Metric Strip -->
      <section v-if="allEvents.length > 0" class="metric-strip">
        <div class="metric-item">
          <span class="metric-num">{{ totalEvents }}</span>
          <span class="metric-label">纪事节点</span>
        </div>
        <div class="metric-item">
          <span class="metric-num">{{ distinctPeople }}</span>
          <span class="metric-label">有据族人</span>
        </div>
        <div class="metric-item">
          <span class="metric-num">{{ earliest }}</span>
          <span class="metric-label">肇始之年</span>
        </div>
        <div v-if="span !== null" class="metric-item">
          <span class="metric-num">{{ span }}<small> 年</small></span>
          <span class="metric-label">时空跨度</span>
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

      <!-- Main Content Area -->
      <template v-else>
        <!-- Filter & Search Toolbar -->
        <div class="filter-toolbar">
          <div class="filter-pills">
            <button
              type="button"
              :class="['filter-pill', { active: filterType === 'all' }]"
              @click="filterType = 'all'"
            >
              全部 ({{ allEvents.length }})
            </button>
            <button
              type="button"
              :class="['filter-pill', { active: filterType === 'birth' }]"
              @click="filterType = 'birth'"
            >
              诞辰 ({{ allEvents.filter(e => e.type === 'birth').length }})
            </button>
            <button
              type="button"
              :class="['filter-pill', { active: filterType === 'death' }]"
              @click="filterType = 'death'"
            >
              归真 ({{ allEvents.filter(e => e.type === 'death').length }})
            </button>
          </div>

          <div class="filter-right">
            <!-- Generation Selector -->
            <AppSelect
              v-if="availableGenerations.length > 1"
              v-model="generationModel"
              :options="generationOptions"
              aria-label="筛选世代"
              variant="compact"
              class="gen-select"
            />

            <!-- Search Input -->
            <div class="search-wrap">
              <svg class="search-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                v-model="searchQuery"
                type="search"
                class="timeline-search"
                placeholder="搜索名讳、年份或朝代..."
              />
            </div>
          </div>
        </div>

        <!-- Mode 1: 编年史卷 (Chronological Feed) -->
        <section v-if="viewMode === 'feed'" class="timeline">
          <div v-if="filteredEvents.length === 0" class="no-match">
            未检索到符合条件的纪事节点
          </div>

          <article v-for="g in centuryGroups" :key="g.centuryStart" class="era">
            <header class="era-head">
              <div class="era-dot"></div>
              <div class="era-title-block">
                <div class="era-title-row">
                  <h2>{{ centuryLabel(g.centuryStart) }}</h2>
                  <span v-if="g.eraName" class="dynasty-badge">{{ g.eraName }}</span>
                </div>
                <p class="era-summary">
                  谱载 <strong>{{ g.events.length }}</strong> 次生卒纪事 · <strong>{{ g.people }}</strong> 位族人 ·
                  {{ g.births }} 诞辰 / {{ g.deaths }} 归真
                </p>
              </div>
            </header>

            <div class="era-events">
              <div
                v-for="(e, idx) in g.events"
                :key="`${e.person.id}-${e.type}-${e.year}-${idx}`"
                :class="['event', `event--${e.type}`, `event--${e.person.gender || 'male'}`]"
                @click="goPerson(e.person.id)"
              >
                <div class="event-left-badge">
                  <div class="event-type-mark">
                    {{ e.type === 'birth' ? '诞' : '殁' }}
                  </div>
                </div>

                <div class="event-main">
                  <div class="event-meta-line">
                    <span class="event-year">{{ e.year }} 年</span>
                    <span v-if="e.era.fullLabel" class="event-era-tag">{{ e.era.fullLabel }}</span>
                    <span v-if="e.generation" class="event-gen-tag">第 {{ e.generation }} 世</span>
                  </div>

                  <div class="event-desc-line">
                    <strong class="event-name">{{ e.person.name }}</strong>
                    <span class="event-detail">{{ e.type === 'birth' ? '诞生' : '归真' }} · {{ e.label }}</span>
                    <span v-if="e.ageAtDeath !== undefined" class="event-age">享寿 {{ e.ageAtDeath }} 岁</span>
                  </div>
                </div>

                <div class="event-hint">
                  <span>画布定位</span>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </div>
              </div>
            </div>
          </article>
        </section>

        <!-- Mode 2: 先祖长河 (Lifespan Spectrum) -->
        <section v-else-if="viewMode === 'spectrum'" class="spectrum-view">
          <div class="spectrum-intro">
            <p>
              先祖长河图以时空为轴，直观展开每位族人的生平跨度与当代历史朝代对照。
              时空始于 <strong>{{ minYear }}</strong> 年，迄于 <strong>{{ maxYear }}</strong> 年。
            </p>
          </div>

          <div v-if="lifespanItems.length === 0" class="no-match">
            未检索到符合条件的族人生卒数据
          </div>

          <div v-else class="spectrum-list">
            <div
              v-for="item in lifespanItems"
              :key="item.person.id"
              class="spectrum-row"
              @click="goPerson(item.person.id)"
            >
              <div class="spectrum-person">
                <div :class="['spectrum-avatar', `spectrum-avatar--${item.person.gender || 'male'}`]">
                  {{ item.person.name.slice(0, 1) }}
                </div>
                <div class="spectrum-name-col">
                  <strong class="spectrum-name">{{ item.person.name }}</strong>
                  <span class="spectrum-gen">
                    {{ item.generation ? `第${item.generation}世` : '' }}
                    {{ item.lifespan !== null ? `· 享寿${item.lifespan}岁` : '' }}
                  </span>
                </div>
              </div>

              <div class="spectrum-bar-area">
                <div
                  :class="['spectrum-bar', `spectrum-bar--${item.person.gender || 'male'}`]"
                  :style="{
                    left: `${getLifespanBarLeft(item.birthYear)}%`,
                    width: `${getLifespanBarWidth(item)}%`
                  }"
                  :title="`${item.person.name}: ${item.birthYear} — ${item.deathYear ?? '今'}`"
                >
                  <span class="spectrum-bar-text">
                    {{ item.birthYear }}{{ item.deathYear ? `-${item.deathYear}` : '' }}
                  </span>
                </div>
              </div>

              <div class="spectrum-era-label">
                {{ item.era.eraName || item.era.reign || item.era.dynasty || `${item.birthYear}年` }}
              </div>
            </div>
          </div>
        </section>
      </template>

      <!-- Back to top -->
      <button v-show="showTop" class="top-btn" @click="toTop">↑ 顶部</button>
    </div>
  </div>
</template>

<style scoped>
.timeline-root {
  min-height: 100vh;
  width: 100%;
  background-color: var(--color-canvas-bg);
  color: var(--color-neutral-9);
  box-sizing: border-box;
  position: relative;
  transition: background-color var(--duration-normal) ease, color var(--duration-normal) ease;
}

.page-container {
  max-width: 1020px;
  margin: 0 auto;
  padding: 16px 24px 80px;
  box-sizing: border-box;
}

/* ── Standard Topbar ── */
.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 10px 20px;
  background: var(--workbench-header-bg, var(--color-panel-bg));
  border: 1px solid var(--workbench-header-border, var(--color-card-stroke));
  border-radius: var(--radius-2xl);
  box-shadow: var(--workbench-header-shadow, var(--shadow-whisper));
  backdrop-filter: blur(18px) saturate(135%);
  -webkit-backdrop-filter: blur(18px) saturate(135%);
  position: sticky;
  top: 14px;
  z-index: var(--z-popover);
  margin-bottom: 24px;
  transition: background-color var(--duration-normal) ease, border-color var(--duration-normal) ease;
}

.topbar-left {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.back-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--color-neutral-8);
  background: var(--color-card-fill);
  border: 1px solid var(--color-neutral-4);
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: all var(--duration-fast) ease;
  white-space: nowrap;
  flex-shrink: 0;
}

.back-btn:hover {
  background: var(--color-neutral-9);
  color: var(--color-neutral-1);
  border-color: var(--color-neutral-9);
  box-shadow: var(--shadow-whisper);
}

.topbar-divider {
  width: 1px;
  height: 18px;
  background: var(--color-neutral-4);
  flex-shrink: 0;
}

.topbar-breadcrumb {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--text-copy-13);
  min-width: 0;
}

.topbar-pub-title {
  font-family: var(--font-serif);
  font-weight: 600;
  color: var(--color-neutral-10);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 220px;
}

.topbar-crumb-sep {
  color: var(--color-neutral-5);
  font-size: var(--text-label-12);
}

.topbar-page-label {
  color: var(--color-accent);
  font-weight: 600;
  font-size: 12.5px;
  white-space: nowrap;
}

.topbar-right {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-shrink: 0;
}

.view-switch-pill {
  display: flex;
  gap: 2px;
  padding: 4px;
  border-radius: var(--radius-md);
  background: var(--color-neutral-3);
  border: 1px solid var(--color-neutral-4);
}

.switch-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 12px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-neutral-7);
  font-size: var(--text-label-12);
  font-weight: 600;
  cursor: pointer;
  transition: all var(--duration-fast) ease;
}

.switch-btn:hover {
  color: var(--color-neutral-9);
}

.switch-btn.active {
  background: var(--color-card-fill);
  color: var(--color-neutral-10);
  box-shadow: var(--shadow-ring);
}

/* ── Hero Card ── */
.hero {
  display: flex;
  align-items: flex-start;
  gap: 20px;
  padding: 24px 28px;
  background: var(--color-card-fill);
  border: 1px solid var(--color-card-stroke);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-whisper);
  margin-bottom: 24px;
  position: relative;
  transition: background-color var(--duration-normal) ease, border-color var(--duration-normal) ease;
}

.hero-seal {
  width: 48px;
  height: 48px;
  display: grid;
  place-items: center;
  border-radius: var(--radius-lg);
  background: var(--color-accent-muted);
  border: 1.5px solid var(--color-accent);
  color: var(--color-accent);
  font-family: var(--font-serif);
  font-size: var(--text-title-24);
  font-weight: 700;
  box-shadow: var(--shadow-accent);
  flex-shrink: 0;
  margin-top: 2px;
}

.hero-text {
  flex: 1;
  min-width: 0;
}

.hero-eyebrow {
  font-size: 11px;
  font-weight: 700;
  color: var(--color-accent);
  letter-spacing: 0.1em;
  text-transform: uppercase;
  margin-bottom: 4px;
}

.hero h1 {
  font-family: var(--font-serif);
  font-size: clamp(24px, 3.2vw, 32px);
  font-weight: 700;
  color: var(--color-neutral-10);
  margin: 0 0 8px;
  letter-spacing: 0.02em;
  line-height: 1.25;
}

.hero-narrative {
  font-family: var(--font-serif);
  font-size: var(--text-copy-14);
  color: var(--color-neutral-7);
  margin: 0;
  line-height: 1.8;
}

.hero-narrative strong {
  color: var(--color-neutral-9);
  font-weight: 700;
}

/* ── Metric Strip ── */
.metric-strip {
  display: flex;
  gap: 32px;
  padding: 20px 28px;
  background: var(--color-card-fill);
  border: 1px solid var(--color-card-stroke);
  border-radius: var(--radius-lg);
  margin-bottom: 24px;
  flex-wrap: wrap;
  box-shadow: var(--shadow-whisper);
  transition: background-color var(--duration-normal) ease, border-color var(--duration-normal) ease;
}

.metric-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.metric-num {
  font-family: var(--font-serif);
  font-size: 26px;
  font-weight: 700;
  color: var(--color-neutral-10);
  line-height: 1;
}

.metric-num small {
  font-size: var(--text-copy-14);
  font-weight: 500;
  color: var(--color-neutral-6);
}

.metric-label {
  font-size: 11px;
  color: var(--color-neutral-6);
  letter-spacing: 0.06em;
  font-weight: 600;
}

/* ── Filter Toolbar ── */
.filter-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 24px;
  flex-wrap: wrap;
}

.filter-pills {
  display: flex;
  gap: 6px;
}

.filter-pill {
  padding: 6px 14px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-neutral-4);
  background: var(--color-card-fill);
  color: var(--color-neutral-7);
  font-size: var(--text-label-12);
  font-weight: 600;
  cursor: pointer;
  transition: all var(--duration-fast) ease;
}

.filter-pill:hover {
  border-color: var(--color-neutral-5);
  background: var(--color-neutral-3);
  color: var(--color-neutral-9);
}

.filter-pill.active {
  background: var(--color-accent);
  color: var(--color-text-on-accent);
  border-color: var(--color-accent);
}

.filter-right {
  display: flex;
  align-items: center;
  gap: 10px;
}

.gen-select :deep(.app-select__trigger) {
  background: var(--color-card-fill);
  color: var(--color-neutral-8);
  font-weight: 600;
}

.search-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.search-icon {
  position: absolute;
  left: 9px;
  color: var(--color-neutral-6);
  pointer-events: none;
}

.timeline-search {
  padding: 6px 10px 6px 28px;
  border: 1px solid var(--color-neutral-4);
  border-radius: var(--radius-sm);
  background: var(--color-card-fill);
  color: var(--color-neutral-9);
  font-size: var(--text-label-12);
  outline: none;
  width: 170px;
  transition: all var(--duration-fast) ease;
  color-scheme: light dark;
}

.timeline-search:focus {
  border-color: var(--color-accent);
  width: 220px;
  box-shadow: 0 0 0 2px var(--color-accent-muted);
}

/* ── Timeline (Chronological Feed) ── */
.timeline {
  position: relative;
  padding-left: 40px;
}

.timeline::before {
  content: '';
  position: absolute;
  left: 11px;
  top: 8px;
  bottom: 12px;
  width: 2px;
  background: linear-gradient(180deg, var(--color-accent), var(--color-neutral-4) 20%, var(--color-neutral-4) 80%, var(--color-accent));
}

.era {
  margin-bottom: 40px;
  position: relative;
}

.era:last-child {
  margin-bottom: 0;
}

.era-head {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  margin-bottom: 20px;
  margin-left: -36px;
  padding-left: 2px;
}

.era-dot {
  flex-shrink: 0;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--color-accent);
  border: 3px solid var(--color-canvas-bg);
  box-shadow: 0 0 0 2px var(--color-accent-muted);
  margin-top: 2px;
  transition: border-color var(--duration-normal) ease;
}

.era-title-block {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.era-title-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.era-head h2 {
  font-family: var(--font-serif);
  font-size: var(--text-title-18);
  font-weight: 700;
  color: var(--color-neutral-10);
  margin: 0;
}

.dynasty-badge {
  padding: 1px 8px;
  border-radius: var(--radius-sm);
  background: var(--color-accent-muted);
  border: 1px solid var(--color-accent);
  color: var(--color-accent);
  font-size: 11px;
  font-weight: 700;
}

.era-summary {
  font-size: var(--text-label-12);
  color: var(--color-neutral-6);
  margin: 0;
}

.era-events {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.event {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 20px;
  border-radius: var(--radius-md);
  border: 1px solid var(--color-card-stroke);
  background: var(--color-card-fill);
  cursor: pointer;
  text-align: left;
  transition: all var(--duration-fast) ease;
  box-shadow: var(--shadow-whisper);
}

.event:hover {
  background: var(--color-neutral-3);
  border-color: var(--color-accent);
  transform: translateX(4px);
  box-shadow: 0 4px 14px var(--color-accent-muted);
}

.event-left-badge {
  flex-shrink: 0;
}

.event-type-mark {
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border-radius: var(--radius-sm);
  font-size: 12.5px;
  font-weight: 700;
  font-family: var(--font-serif);
}

.event--birth .event-type-mark {
  background: var(--color-male-muted);
  color: var(--color-male);
  border: 1px solid var(--color-male);
}

.event--female.event--birth .event-type-mark {
  background: var(--color-female-muted);
  color: var(--color-female);
  border: 1px solid var(--color-female);
}

.event--death .event-type-mark {
  background: var(--color-accent-muted);
  color: var(--color-accent);
  border: 1px solid var(--color-accent);
}

.event-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.event-meta-line {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.event-year {
  font-family: var(--font-serif);
  font-size: var(--text-copy-15);
  font-weight: 700;
  color: var(--color-neutral-10);
  font-variant-numeric: tabular-nums;
}

.event-era-tag {
  font-size: 11px;
  color: var(--color-neutral-7);
  background: var(--color-neutral-3);
  padding: 1px 6px;
  border-radius: var(--radius-sm);
}

.event-gen-tag {
  font-size: var(--text-caption-10);
  font-weight: 600;
  color: var(--color-accent);
  background: var(--color-accent-muted);
  padding: 1px 6px;
  border-radius: var(--radius-sm);
}

.event-desc-line {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex-wrap: wrap;
}

.event-name {
  font-size: var(--text-copy-14);
  font-weight: 700;
  color: var(--color-neutral-10);
}

.event-detail {
  font-size: 12.5px;
  color: var(--color-neutral-7);
}

.event-age {
  font-size: 11.5px;
  color: var(--color-accent);
  font-weight: 600;
}

.event-hint {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--color-neutral-6);
  opacity: 0;
  transition: opacity var(--duration-fast) ease;
  flex-shrink: 0;
}

.event:hover .event-hint {
  opacity: 1;
  color: var(--color-accent);
}

/* ── Mode 2: 先祖长河 (Lifespan Spectrum) ── */
.spectrum-view {
  background: var(--color-card-fill);
  border: 1px solid var(--color-card-stroke);
  border-radius: var(--radius-lg);
  padding: 24px;
  box-shadow: var(--shadow-whisper);
  transition: background-color var(--duration-normal) ease, border-color var(--duration-normal) ease;
}

.spectrum-intro {
  margin-bottom: 20px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--color-neutral-3);
}

.spectrum-intro p {
  margin: 0;
  font-size: var(--text-copy-13);
  color: var(--color-neutral-7);
  line-height: 1.6;
}

.spectrum-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.spectrum-row {
  display: grid;
  grid-template-columns: 140px 1fr 130px;
  align-items: center;
  gap: 16px;
  padding: 8px 12px;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: background var(--duration-fast) ease;
}

.spectrum-row:hover {
  background: var(--color-neutral-3);
}

.spectrum-person {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.spectrum-avatar {
  width: 26px;
  height: 26px;
  display: grid;
  place-items: center;
  border-radius: var(--radius-sm);
  background: var(--color-male-muted);
  color: var(--color-male);
  border: 1px solid var(--color-male);
  font-family: var(--font-serif);
  font-size: var(--text-copy-13);
  font-weight: 700;
  flex-shrink: 0;
}

.spectrum-avatar--female {
  background: var(--color-female-muted);
  color: var(--color-female);
  border-color: var(--color-female);
}

.spectrum-name-col {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.spectrum-name {
  font-size: var(--text-copy-13);
  font-weight: 700;
  color: var(--color-neutral-10);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.spectrum-gen {
  font-size: 9.5px;
  color: var(--color-neutral-6);
}

.spectrum-bar-area {
  position: relative;
  height: 20px;
  background: var(--color-neutral-3);
  border-radius: var(--radius-sm);
}

.spectrum-bar {
  position: absolute;
  top: 2px;
  bottom: 2px;
  min-width: 14px;
  border-radius: var(--radius-sm);
  background: var(--color-accent-gradient);
  display: flex;
  align-items: center;
  padding: 0 6px;
  overflow: hidden;
  box-shadow: 0 1px 3px var(--color-accent-muted);
}

.spectrum-bar--female {
  background: linear-gradient(145deg, var(--color-female), var(--color-accent));
}

.spectrum-bar-text {
  font-size: 9.5px;
  color: var(--color-text-on-accent);
  font-weight: 600;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.spectrum-era-label {
  font-size: 11px;
  color: var(--color-neutral-6);
  text-align: right;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ── Empty State ── */
.back-link-btn {
  margin-top: 8px;
  padding: 8px 20px;
  border-radius: var(--radius-md);
  background: var(--color-accent);
  color: var(--color-text-on-accent);
  border: none;
  font-size: var(--text-copy-13);
  font-weight: 600;
  cursor: pointer;
  transition: all var(--duration-fast) ease;
}

.back-link-btn:hover {
  opacity: 0.9;
  box-shadow: var(--shadow-accent);
}

.no-match {
  text-align: center;
  padding: 40px 0;
  font-size: var(--text-copy-13);
  color: var(--color-neutral-6);
}

/* ── Back to Top ── */
.top-btn {
  position: fixed;
  bottom: 24px;
  right: 28px;
  padding: 8px 14px;
  font-size: var(--text-label-12);
  font-weight: 600;
  color: var(--color-neutral-8);
  background: var(--color-card-fill);
  border: 1px solid var(--color-neutral-4);
  border-radius: var(--radius-md);
  cursor: pointer;
  box-shadow: var(--shadow-whisper);
  transition: all var(--duration-fast) ease;
  z-index: var(--z-popover);
}

.top-btn:hover {
  background: var(--color-neutral-9);
  color: var(--color-neutral-1);
}

@media (max-width: 640px) {
  .page-container {
    padding: 12px 14px 64px;
  }
  .topbar {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
  }
  .topbar-left, .topbar-right {
    justify-content: space-between;
  }
  .metric-strip {
    gap: 16px;
  }
  .spectrum-row {
    grid-template-columns: 110px 1fr 80px;
  }
}
</style>
