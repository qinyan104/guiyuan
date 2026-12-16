<script setup lang="ts">
import { computed, provide, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { getBuiltinSampleById } from '../data/builtinDynastySamples'
import { defaultSettings } from '../data/sampleFamily'
import { PUBLICATION_CONTEXT_KEY, type PublicationData } from '../types/family'
import { usePublicationState } from '../composables/usePublicationState'

const route = useRoute()
const router = useRouter()

const sampleId = computed(() => String(route.params.sampleId ?? ''))
const sample = computed(() => getBuiltinSampleById(sampleId.value) ?? null)
const activeSampleId = computed(() => (sample.value ? sampleId.value : null))

const emptyPublication: PublicationData = {
  title: '',
  subtitle: '',
  focusFamilyId: '',
  people: {},
  families: {},
}

const pub = usePublicationState(sample.value?.publication ?? emptyPublication, defaultSettings)

// 范本只读：历史记录保持空实现，避免只读语境下误提供撤销/重做能力。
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
const viewportPan = ref({ x: 0, y: 0 })

provide(PUBLICATION_CONTEXT_KEY, {
  pub,
  history,
  currentAccessRole: ref<'VIEWER'>('VIEWER'),
  isReadOnly: ref(true),
  syncStatus,
  saveToServer: () => Promise.resolve(),
  serverPublicationId: ref<number | null>(null),
  sampleId: activeSampleId,
  viewportPan,
})

watch(
  sample,
  nextSample => {
    if (!nextSample) return
    pub.replaceReactiveObject(pub.publication, structuredClone(nextSample.publication))
    pub.replaceReactiveObject(pub.settings, structuredClone(defaultSettings))
    pub.selectedPersonId.value = pub.getDefaultSelectedPersonId(nextSample.publication)
  },
  { immediate: true },
)

function goBackToList() {
  router.push({ name: 'publications' })
}
</script>

<template>
  <router-view v-if="sample" />

  <div v-else class="flex h-dvh flex-col items-center justify-center gap-4 bg-background px-6 text-center text-foreground">
    <div class="flex flex-col gap-1">
      <h1 class="m-0 text-lg font-semibold">未找到该范本</h1>
      <p class="m-0 text-sm text-muted-foreground">范本可能已下线，请返回族谱列表重新选择。</p>
    </div>
    <Button type="button" variant="secondary" size="sm" class="gap-1.5" @click="goBackToList">
      <ArrowLeft class="size-3.5" />
      <span>返回族谱列表</span>
    </Button>
  </div>
</template>
