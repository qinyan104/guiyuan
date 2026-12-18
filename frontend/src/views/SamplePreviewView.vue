<script setup lang="ts">
import { Check, Copy, Loader2 } from 'lucide-vue-next'
import { computed, inject, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Button } from '@/components/ui/button'
import { getUsername } from '../api/auth'
import { getUserErrorMessage } from '../api/http'
import { createPublication } from '../api/publication'
import FeedbackStrip from '../components/FeedbackStrip.vue'
import KinshipCalculatorDialog from '../components/KinshipCalculatorDialog.vue'
import PublicationCanvas from '../components/PublicationCanvas.vue'
import WorkbenchHeader from '../components/WorkbenchHeader.vue'
import WorkbenchPanels from '../components/WorkbenchPanels.vue'
import { useFeedback } from '../composables/useFeedback'
import { useFileOperations } from '../composables/useFileOperations'
import { usePanelState } from '../composables/usePanelState'
import { getBuiltinSampleById } from '../data/builtinDynastySamples'
import { PUBLICATION_CONTEXT_KEY, type PublicationSettings } from '../types/family'

const route = useRoute()
const router = useRouter()
const context = inject(PUBLICATION_CONTEXT_KEY)!

const sampleId = computed(() => String(route.params.sampleId ?? ''))
const sample = computed(() => getBuiltinSampleById(sampleId.value))

const pub = context.pub
const viewportPan = context.viewportPan
const currentUsername = ref(getUsername() ?? '')

const panels = usePanelState()
const feedback = useFeedback()
const canvasRef = ref<InstanceType<typeof PublicationCanvas> | null>(null)

const validationOpen = ref(false)
const showKinshipDialog = ref(false)

const clonedId = ref<number | null>(null)
const cloning = ref(false)

let redirectTimer: ReturnType<typeof setTimeout> | null = null

const publicationLayout = computed(() => pub.layout.value)

const fileOps = useFileOperations({
  pub,
  statusMessage: feedback.statusMessage,
  errorMessage: feedback.errorMessage,
  getErrorMessage: feedback.getErrorMessage,
  initializeHistoryBaseline: context.history.initializeHistoryBaseline,
  markHistory: context.history.markHistory,
  canvasRef,
  layout: pub.layout,
  serverPublicationId: context.serverPublicationId,
})

function revealPersonInCanvas(personId: string, options: { center?: boolean } = {}) {
  nextTick(() => {
    const leftInset = panels.historyOpen.value ? 388 : panels.layoutPanelOpen.value ? 360 : 24
    canvasRef.value?.revealPerson?.(personId, {
      padding: 40,
      leftInset,
      rightInset: 24,
      topInset: 72,
      bottomInset: 48,
      center: options.center,
    })
  })
}

function resetCanvasView() {
  canvasRef.value?.resetView?.()
}

function adjustZoom(delta: number) {
  const nextValue = Number((pub.settings.zoom + delta).toFixed(2))
  pub.settings.zoom = Math.min(1.35, Math.max(0.1, nextValue))
}

function handleSelectPerson(personId: string) {
  if (pub.selectedPersonId.value === personId) {
    feedback.setStatus('范本为只读预览，点「以此建谱」后可编辑人物资料')
    return
  }
  pub.selectedPersonId.value = personId
}

function openEditor() {
  feedback.setStatus('范本为只读预览，点「以此建谱」后可编辑人物资料')
}

function revealSelectedPerson() {
  if (pub.selectedPerson.value) {
    revealPersonInCanvas(pub.selectedPerson.value.id, { center: true })
  }
}

function locateAndSelectPerson(personId: string) {
  pub.selectedPersonId.value = personId
  revealPersonInCanvas(personId, { center: true })
}

function updateSettings(patch: Partial<PublicationSettings>) {
  // 范本数据只读，但版式设置只作用于本地预览与「以此建谱」的初始配置，不回写内置范本。
  Object.assign(pub.settings, patch)
  pub.invalidateLayout()
}

function goBack() {
  router.push({ name: 'publications' })
}

function goSampleRoute(name: 'sample-stats' | 'sample-timeline' | 'sample-book-editor') {
  router.push({ name, params: { sampleId: sampleId.value } })
}

function handleViewActivity() {
  feedback.setStatus('范本为内置只读示例，没有协作动态记录')
}

function handleExportGedcom() {
  feedback.setStatus('范本尚未入库，请先「以此建谱」再导出 GEDCOM')
}

// 统计、年表里点击人物后回到画布并居中显示该人物。
function focusPersonFromQuery(personId: unknown) {
  if (typeof personId !== 'string' || !personId) return
  if (!pub.publication.people[personId]) return
  pub.selectedPersonId.value = personId
  revealPersonInCanvas(personId, { center: true })
}

watch(() => route.query.personId, focusPersonFromQuery, { immediate: true })

async function handleClone() {
  if (cloning.value || !sample.value) return
  cloning.value = true

  const baseTitle = sample.value.publication.title || sample.value.label
  const newTitle = baseTitle + ' (副本)'

  try {
    const id = await createPublication(sample.value.publication, pub.settings, newTitle)
    clonedId.value = id
    feedback.setStatus(`已创建「${newTitle}」，正在跳转...`)
    redirectTimer = setTimeout(() => {
      router.push({ name: 'workbench', params: { id } })
    }, 900)
  } catch (err: unknown) {
    feedback.setError('创建失败: ' + getUserErrorMessage(err, '未知错误'))
  } finally {
    cloning.value = false
  }
}

onBeforeUnmount(() => {
  if (redirectTimer) {
    clearTimeout(redirectTimer)
    redirectTimer = null
  }
})
</script>

<template>
  <div class="app-shell relative flex h-screen w-screen min-w-0 flex-col overflow-hidden bg-background text-foreground">
    <WorkbenchHeader
      :currentUsername="currentUsername"
      :syncStatus="context.syncStatus.value"
      :readOnly="context.isReadOnly.value"
      :exporting="fileOps.isExporting.value"
      @download-png="fileOps.downloadPng"
      @download-svg="fileOps.downloadSvg"
      @export-json="fileOps.exportJson"
      @export-share-html="fileOps.exportShareHtml"
      @export-pdf="fileOps.exportPdf"
      @export-gedcom="handleExportGedcom"
      @logout="goBack"
      @go-back="goBack"
      @view-stats="goSampleRoute('sample-stats')"
      @view-timeline="goSampleRoute('sample-timeline')"
      @view-activity="handleViewActivity"
    >
      <template #actions>
        <Button
          type="button"
          size="sm"
          class="h-8 gap-1.5 text-xs"
          :disabled="cloning || !!clonedId"
          @click="handleClone"
        >
          <Loader2 v-if="cloning" class="size-3.5 animate-spin" />
          <Check v-else-if="clonedId" class="size-3.5" />
          <Copy v-else class="size-3.5" />
          <span>{{ cloning ? '创建中...' : clonedId ? '已创建副本' : '以此建谱' }}</span>
        </Button>
      </template>
    </WorkbenchHeader>

    <FeedbackStrip
      floating
      :autoDismissMs="3500"
      :errorMessage="feedback.errorMessage.value"
      :statusMessage="feedback.statusMessage.value"
      @dismiss="feedback.dismiss"
    />

    <main class="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <section class="relative min-h-0 flex-1 overflow-hidden bg-[var(--color-canvas-bg)]">
        <WorkbenchPanels
          :layoutPanelOpen="panels.layoutPanelOpen.value"
          :historyOpen="panels.historyOpen.value"
          :validationOpen="validationOpen"
          :pubId="context.serverPublicationId.value"
          :focusFamilyLabel="pub.focusFamilyLabel.value"
          :canReturnToMainBranch="false"
          :canUndo="context.history.canUndo.value"
          :canRedo="context.history.canRedo.value"
          :zoom="pub.settings.zoom"
          :hasSelectedPerson="Boolean(pub.selectedPerson.value)"
          :selectedPersonName="pub.selectedPerson.value?.name || ''"
          :selectedPersonMeta="pub.selectedPersonMeta.value"
          :relationshipToSelected="pub.relationshipToSelected.value"
          :canFocusSelectedBranch="false"
          :settings="pub.settings"
          :historyPastCount="context.history.historyPast.value.length"
          :historyFutureCount="context.history.historyFuture.value.length"
          :readOnly="false"
          :canEditPerson="false"
          :visibleHistoryEntries="context.history.visibleHistoryEntries.value"
          @toggle-layout="panels.toggleLayoutPanel"
          @toggle-history="panels.toggleHistoryPanel"
          @toggle-validation="validationOpen = !validationOpen"
          @return-main-branch="() => undefined"
          @reset-canvas-view="resetCanvasView"
          @undo="context.history.undoChange"
          @redo="context.history.redoChange"
          @adjust-zoom="adjustZoom"
          @update-settings="updateSettings"
          @open-editor="openEditor"
          @reveal-selected-person="revealSelectedPerson"
          @focus-selected-branch="() => undefined"
          @close-layout="panels.layoutPanelOpen.value = false"
          @open-kinship="showKinshipDialog = true"
          @close-history="panels.historyOpen.value = false"
          @close-validation="validationOpen = false"
          @locate-person="locateAndSelectPerson"
        />

        <PublicationCanvas
          ref="canvasRef"
          v-model:panX="viewportPan.x"
          v-model:panY="viewportPan.y"
          class="!min-h-0 h-full w-full"
          :publication="pub.publication"
          :settings="pub.settings"
          :layout="publicationLayout"
          :selectedPersonId="pub.selectedPersonId.value"
          :hoveredPersonId="pub.hoveredPersonId.value"
          :relationshipToSelected="pub.relationshipToSelected.value"
          :kinshipNotes="pub.kinshipNotes?.value ?? null"
          @update-zoom="pub.settings.zoom = $event"
          @select-person="handleSelectPerson"
          @hover-person="pub.setHoveredPerson"
        />
      </section>
    </main>

    <KinshipCalculatorDialog
      v-if="showKinshipDialog"
      :publication="pub.publication"
      :egoPersonId="pub.selectedPersonId.value ?? undefined"
      @close="showKinshipDialog = false"
    />
  </div>
</template>
