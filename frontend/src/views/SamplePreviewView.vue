<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, Check, Copy, Loader2, Minus, Plus } from 'lucide-vue-next'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import DarkModeToggle from '../components/DarkModeToggle.vue'
import { getBuiltinSampleById } from '../data/builtinDynastySamples'
import { defaultSettings } from '../data/sampleFamily'
import { PUBLICATION_CONTEXT_KEY } from '../types/family'
import { usePublicationState } from '../composables/usePublicationState'
import { createPublication } from '../api/publication'
import { getUserErrorMessage } from '../api/http'
import PublicationCanvas from '../components/PublicationCanvas.vue'
import FeedbackStrip from '../components/FeedbackStrip.vue'

const route = useRoute()
const router = useRouter()

const sampleId = computed(() => route.params.sampleId as string)
const sample = computed(() => getBuiltinSampleById(sampleId.value))

const clonedId = ref<number | null>(null)
const cloning = ref(false)
const cloneError = ref('')

const feedbackMessage = ref('')
const feedbackError = ref('')

const viewportPan = ref({ x: 0, y: 0 })

const pub = usePublicationState(
  sample.value?.publication ?? { title: '', subtitle: '', focusFamilyId: '', people: {}, families: {} },
  defaultSettings,
)

const history = {
  historyPast: ref([]),
  historyFuture: ref([]),
  canUndo: computed(() => false),
  canRedo: computed(() => false),
  visibleHistoryEntries: computed(() => []),
  initializeHistoryBaseline: () => {},
  scheduleHistoryCommit: () => {},
  markHistory: () => {},
  undoChange: () => {},
  redoChange: () => {},
  disposeHistory: () => {},
}

const syncStatus = ref<'saved'>('saved')

provide(PUBLICATION_CONTEXT_KEY, {
  pub,
  history,
  currentAccessRole: ref<'VIEWER'>('VIEWER'),
  isReadOnly: ref(true),
  syncStatus,
  saveToServer: () => Promise.resolve(),
  serverPublicationId: ref<number | null>(null),
  viewportPan,
})

watch(sampleId, newId => {
  const s = getBuiltinSampleById(newId)
  if (s) {
    pub.replaceReactiveObject(pub.publication, s.publication)
    pub.replaceReactiveObject(pub.settings, defaultSettings)
    pub.selectedPersonId.value = pub.getDefaultSelectedPersonId(s.publication)
  }
})

let redirectTimer: ReturnType<typeof setTimeout> | null = null

async function handleClone() {
  if (cloning.value || !sample.value) return
  cloning.value = true
  cloneError.value = ''

  const baseTitle = sample.value.publication.title || sample.value.label
  const newTitle = baseTitle + ' (副本)'

  try {
    const id = await createPublication(sample.value.publication, defaultSettings, newTitle)
    clonedId.value = id
    feedbackMessage.value = `已创建「${newTitle}」，正在跳转...`
    redirectTimer = setTimeout(() => {
      router.push({ name: 'workbench', params: { id } })
    }, 900)
  } catch (err: unknown) {
    cloneError.value = '创建失败: ' + getUserErrorMessage(err, '未知错误')
    feedbackError.value = cloneError.value
  } finally {
    cloning.value = false
  }
}

function goBack() {
  router.push({ name: 'publications' })
}

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    goBack()
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
  if (redirectTimer) {
    clearTimeout(redirectTimer)
    redirectTimer = null
  }
})

const canvasRef = ref<InstanceType<typeof PublicationCanvas> | null>(null)
const publicationLayout = computed(() => pub.layout.value)

function handleSelectPerson(personId: string) {
  pub.selectedPersonId.value = personId
}

function handleUpdateZoom(zoom: number) {
  pub.settings.zoom = Math.min(2, Math.max(0.25, Math.round(zoom * 100) / 100))
}

function zoomOut() {
  handleUpdateZoom((pub.settings.zoom || 1) - 0.15)
}

function zoomIn() {
  handleUpdateZoom((pub.settings.zoom || 1) + 0.15)
}

function resetZoom() {
  handleUpdateZoom(1)
  viewportPan.value = { x: 0, y: 0 }
}
</script>

<template>
  <div class="relative flex h-dvh flex-col bg-background text-foreground">
    <!-- Top bar -->
    <header class="z-10 flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4">
      <div class="flex min-w-0 items-center gap-2.5">
        <Button type="button" variant="ghost" size="sm" class="h-8 gap-1.5 px-2.5 text-xs text-muted-foreground hover:text-foreground" title="返回族谱列表" @click="goBack">
          <ArrowLeft class="size-3.5" />
          <span>返回列表</span>
        </Button>
        <span class="h-4 w-px shrink-0 bg-border" aria-hidden="true" />
        <div class="flex min-w-0 items-center gap-2">
          <Badge variant="secondary" size="sm">范本预览</Badge>
          <h2 class="m-0 truncate text-sm font-semibold tracking-tight text-foreground">
            {{ sample?.publication.title || sample?.label || '未知示例' }}
          </h2>
          <span v-if="sample?.publication.subtitle" class="hidden truncate text-xs text-muted-foreground sm:inline">
            {{ sample.publication.subtitle }}
          </span>
        </div>
      </div>

      <div class="flex shrink-0 items-center gap-2">
        <DarkModeToggle />
        <Button type="button" size="sm" class="h-8 gap-1.5 text-xs" :disabled="cloning || !!clonedId" @click="handleClone">
          <Loader2 v-if="cloning" class="size-3.5 animate-spin" />
          <Check v-else-if="clonedId" class="size-3.5" />
          <Copy v-else class="size-3.5" />
          <span>{{ cloning ? '创建中...' : clonedId ? '已创建副本' : '以此建谱' }}</span>
        </Button>
      </div>
    </header>

    <FeedbackStrip
      floating
      :autoDismissMs="3500"
      :statusMessage="feedbackMessage"
      :errorMessage="feedbackError"
      @dismiss="feedbackMessage = ''; feedbackError = ''"
    />

    <!-- Canvas area -->
    <div class="relative flex-1 overflow-hidden">
      <PublicationCanvas
        ref="canvasRef"
        :publication="pub.publication"
        :settings="pub.settings"
        :layout="publicationLayout"
        :selectedPersonId="pub.selectedPersonId.value"
        :panX="viewportPan.x"
        :panY="viewportPan.y"
        @select-person="handleSelectPerson"
        @update-zoom="handleUpdateZoom"
        @update:pan-x="viewportPan.x = $event"
        @update:pan-y="viewportPan.y = $event"
      />

      <!-- Bottom-left hint -->
      <div class="pointer-events-none absolute bottom-4 left-4 z-10 hidden items-center gap-1.5 rounded-lg border border-border bg-card/95 px-3 py-1.5 text-xs text-muted-foreground shadow-xs backdrop-blur-md sm:inline-flex">
        <span>拖拽平移 · 滚轮缩放 · 按</span>
        <kbd class="rounded border border-border bg-muted px-1 py-0.5 font-mono text-[10px] text-foreground">ESC</kbd>
        <span>返回</span>
      </div>

      <!-- Bottom-right zoom dock -->
      <div class="absolute right-4 bottom-4 z-10 inline-flex h-9 items-center gap-0.5 rounded-xl border border-border bg-card/95 px-1 shadow-sm backdrop-blur-md">
        <button
          type="button"
          class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          title="缩小"
          aria-label="缩小"
          @click="zoomOut"
        >
          <Minus class="size-3.5" />
        </button>
        <button
          type="button"
          class="inline-flex h-7 min-w-12 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent px-1.5 font-mono text-xs tabular-nums text-foreground transition-colors hover:bg-accent"
          title="重置视图"
          @click="resetZoom"
        >
          {{ Math.round((pub.settings.zoom || 1) * 100) }}%
        </button>
        <button
          type="button"
          class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          title="放大"
          aria-label="放大"
          @click="zoomIn"
        >
          <Plus class="size-3.5" />
        </button>
      </div>
    </div>
  </div>
</template>
