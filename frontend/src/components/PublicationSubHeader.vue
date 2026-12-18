<script setup lang="ts">
import { computed, type Component } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowLeft, BarChart3, BookOpen, Clock, History, LayoutDashboard } from 'lucide-vue-next'
import { Badge } from '@/components/ui/badge'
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
  { id: 'canvas', label: '画布', routeName: 'workbench', icon: LayoutDashboard },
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
    class="sticky top-0 z-30 flex h-12 w-full items-center justify-between gap-3 border-b border-border/60 bg-card px-3 sm:px-4"
  >
    <div class="flex min-w-0 flex-1 items-center gap-2">
      <button
        type="button"
        class="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md border border-transparent bg-transparent text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        :title="backLabel"
        :aria-label="backLabel"
        :data-testid="backTestId"
        @click="emit('back')"
      >
        <ArrowLeft class="size-4" />
      </button>
      <div class="flex min-w-0 items-center gap-1.5 text-[13px]">
        <button
          type="button"
          class="hidden shrink-0 cursor-pointer border-0 bg-transparent p-0 text-muted-foreground transition-colors hover:text-foreground sm:inline"
          @click="emit('back')"
        >
          {{ backLabel }}
        </button>
        <span class="hidden text-muted-foreground/45 sm:inline" aria-hidden="true">/</span>
        <span class="max-w-[160px] truncate font-medium text-foreground sm:max-w-[240px]">
          {{ title || '未命名族谱' }}
        </span>
        <Badge v-if="sampleId" variant="secondary" size="sm" class="hidden lg:inline-flex">范本预览</Badge>
      </div>
    </div>

    <nav
      class="hidden h-full shrink-0 items-center gap-1 md:inline-flex"
      aria-label="族谱视图切换"
    >
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        class="relative inline-flex h-full cursor-pointer items-center gap-1.5 border-0 bg-transparent px-3 text-[13px] whitespace-nowrap transition-colors"
        :class="
          activeTab === tab.id
            ? 'font-medium text-foreground'
            : 'font-normal text-muted-foreground hover:text-foreground'
        "
        :aria-current="activeTab === tab.id ? 'page' : undefined"
        @click="switchTab(tab)"
      >
        <component :is="tab.icon" class="size-3.5 shrink-0" />
        <span>{{ tab.label }}</span>
        <span
          v-if="activeTab === tab.id"
          class="absolute right-2.5 bottom-0 left-2.5 h-[2px] rounded-full bg-foreground"
          aria-hidden="true"
        />
      </button>
    </nav>

    <div class="flex flex-1 shrink-0 items-center justify-end gap-2">
      <slot name="actions" />
      <DarkModeToggle compact />
    </div>
  </header>
</template>
