<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, Check, Copy, Info, Loader2 } from 'lucide-vue-next'
import BaseButton from '../components/BaseButton.vue'
import BaseTag from '../components/BaseTag.vue'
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
    setTimeout(() => {
      router.push({ name: 'workbench', params: { id } })
    }, 1200)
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
})

const canvasRef = ref<InstanceType<typeof PublicationCanvas> | null>(null)
const publicationLayout = computed(() => pub.layout.value)

function handleSelectPerson(personId: string) {
  pub.selectedPersonId.value = personId
}

function handleUpdateZoom(zoom: number) {
  pub.settings.zoom = zoom
}
</script>

<template>
  <div class="relative flex h-dvh flex-col bg-background text-foreground">
    <!-- Top bar -->
    <header class="z-10 flex shrink-0 items-center justify-between gap-3 border-b border-border bg-card/95 px-5 py-3 backdrop-blur-md">
      <div class="flex min-w-0 items-center gap-3">
        <BaseButton variant="secondary" size="sm" title="返回谱系列表" @click="goBack">
          <ArrowLeft class="size-3.5" />
          <span>返回</span>
        </BaseButton>
        <span class="h-5 w-px shrink-0 bg-border" aria-hidden="true" />
        <div class="flex min-w-0 items-center gap-2.5">
          <BaseTag size="sm" variant="accent" pill>示例</BaseTag>
          <h2 class="m-0 truncate text-sm font-semibold text-foreground sm:text-base">
            {{ sample?.publication.title || sample?.label || '未知示例' }}
          </h2>
          <span v-if="sample?.publication.subtitle" class="hidden truncate text-xs text-muted-foreground sm:inline">
            {{ sample.publication.subtitle }}
          </span>
        </div>
      </div>

      <div class="flex shrink-0 items-center gap-2.5">
        <DarkModeToggle />
        <BaseButton variant="primary" size="sm" :disabled="cloning || !!clonedId" @click="handleClone">
          <Loader2 v-if="cloning" class="size-3.5 animate-spin" />
          <Check v-else-if="clonedId" class="size-3.5" />
          <Copy v-else class="size-3.5" />
          <span>{{ cloning ? '创建中...' : clonedId ? '已创建副本' : '以此建谱' }}</span>
        </BaseButton>
      </div>
    </header>

    <FeedbackStrip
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
    </div>

    <!-- Bottom hint -->
    <div class="flex shrink-0 items-center justify-center gap-2 border-t border-border bg-card/95 px-4 py-2 text-xs text-muted-foreground">
      <Info class="size-3.5 shrink-0" />
      <span>
        预览模式 — 拖拽平移 · 滚轮缩放 · 点击人物查看详情 · 按
        <kbd class="mx-0.5 rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-foreground">ESC</kbd>
        返回
      </span>
    </div>
  </div>
</template>
