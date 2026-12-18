<script setup lang="ts">
import { computed, type Component } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowLeft, BarChart3, BookOpen, Clock, History, LayoutDashboard } from 'lucide-vue-next'
import { Badge } from '@/components/ui/badge'
import BaseButton from './BaseButton.vue'
import DarkModeToggle from './DarkModeToggle.vue'

export type PublicationSubTab = 'canvas' | 'timeline' | 'stats' | 'activity' | 'book'

interface SubTabItem {
  id: PublicationSubTab
  label: string
  routeName: string
  icon: Component
}

const props = withDefaults(
  defineProps<{
    publicationId?: number
    sampleId?: string
    title?: string
    subtitle?: string
    activeTab: PublicationSubTab
    backLabel?: string
    backTestId?: string
  }>(),
  {
    publicationId: 0,
    sampleId: undefined,
    title: '',
    subtitle: '',
    backLabel: '返回画布',
    backTestId: undefined,
  },
)

const emit = defineEmits<{
  (event: 'back'): void
}>()

const router = useRouter()

const PUBLICATION_TABS: SubTabItem[] = [
  { id: 'timeline', label: '大事年表', routeName: 'publication-timeline', icon: Clock },
  { id: 'stats', label: '族谱统计', routeName: 'publication-stats', icon: BarChart3 },
  { id: 'activity', label: '协作动态', routeName: 'publication-activity', icon: History },
]

// 范本没有服务端协作记录，用「画布 / 年表 / 统计 / 谱书」四个只读页面替代。
const SAMPLE_TABS: SubTabItem[] = [
  { id: 'canvas', label: '画布', routeName: 'sample-preview', icon: LayoutDashboard },
  { id: 'timeline', label: '大事年表', routeName: 'sample-timeline', icon: Clock },
  { id: 'stats', label: '族谱统计', routeName: 'sample-stats', icon: BarChart3 },
  { id: 'book', label: '谱书排版', routeName: 'sample-book-editor', icon: BookOpen },
]

const tabs = computed(() => (props.sampleId ? SAMPLE_TABS : PUBLICATION_TABS))

function switchTab(tab: SubTabItem) {
  if (tab.id === props.activeTab) return
  const params = props.sampleId ? { sampleId: props.sampleId } : { id: props.publicationId }
  router.push({ name: tab.routeName, params })
}
</script>

<template>
  <header
    class="sticky top-0 z-30 flex h-12 w-full items-center justify-between gap-3 border-b border-border bg-card/95 px-4 backdrop-blur-md sm:px-5"
  >
    <div class="flex min-w-0 items-center gap-2.5">
      <BaseButton
        size="sm"
        variant="secondary"
        :title="backLabel"
        :data-testid="backTestId"
        @click="emit('back')"
      >
        <ArrowLeft class="size-3.5" />
        <span>{{ backLabel }}</span>
      </BaseButton>
      <span class="h-4 w-px shrink-0 bg-border" aria-hidden="true" />
      <Badge v-if="sampleId" variant="secondary" size="sm" class="hidden lg:inline-flex">范本预览</Badge>
      <div class="flex min-w-0 items-baseline gap-2">
        <span class="max-w-[160px] truncate text-sm font-semibold text-foreground sm:max-w-[240px]">
          {{ title || '未命名族谱' }}
        </span>
        <span v-if="subtitle" class="hidden max-w-[180px] truncate text-xs text-muted-foreground lg:inline">
          {{ subtitle }}
        </span>
      </div>
    </div>

    <nav
      class="hidden items-center gap-0.5 rounded-lg bg-muted p-0.5 md:inline-flex"
      aria-label="族谱视图切换"
    >
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        class="inline-flex cursor-pointer items-center gap-1.5 rounded-md border-0 px-2.5 py-1 text-xs whitespace-nowrap transition-colors"
        :class="
          activeTab === tab.id
            ? 'bg-background font-semibold text-foreground shadow-xs'
            : 'bg-transparent font-medium text-muted-foreground hover:text-foreground'
        "
        :aria-current="activeTab === tab.id ? 'page' : undefined"
        @click="switchTab(tab)"
      >
        <component :is="tab.icon" class="size-3.5 shrink-0" />
        <span>{{ tab.label }}</span>
      </button>
    </nav>

    <div class="flex shrink-0 items-center gap-2">
      <slot name="actions" />
      <DarkModeToggle />
    </div>
  </header>
</template>
