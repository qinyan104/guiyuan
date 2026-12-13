<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, ref, toRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import FeedbackStrip from '../components/FeedbackStrip.vue'
import PersonEditorDrawer from '../components/PersonEditorDrawer.vue'
import PublicationCanvas from '../components/PublicationCanvas.vue'
import WorkbenchHeader from '../components/WorkbenchHeader.vue'
import WorkbenchPanels from '../components/WorkbenchPanels.vue'

import { usePanelState } from '../composables/usePanelState'
import { useFeedback } from '../composables/useFeedback'
import { usePersonEditor } from '../composables/usePersonEditor'
import { useFileOperations } from '../composables/useFileOperations'
import { useRelationshipActions } from '../composables/useRelationshipActions'
import { useWorkbenchRouteFocus } from '../composables/useWorkbenchRouteFocus'
import { getUsername } from '../api/auth'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import KinshipCalculatorDialog from '../components/KinshipCalculatorDialog.vue'
import { downloadGedcom } from '../features/gedcom/gedcom'
import { findUnreachedPeople } from '../lib/unreachedPeople'

import { PUBLICATION_CONTEXT_KEY, type PublicationSettings } from '../types/family'

const props = defineProps<{
  publicationId: number
}>()

const route = useRoute()
const router = useRouter()

const currentUsername = ref(getUsername() ?? '')

// ─── Confirm Dialog State ─────────────────────────────────────
const showKinshipDialog = ref(false)
const validationOpen = ref(false)
const unreachedPanelOpen = ref(false)
const confirmMessage = ref<string | null>(null)
let confirmResolve: ((value: boolean) => void) | null = null

async function confirmAsync(message: string): Promise<boolean> {
  confirmMessage.value = message
  return new Promise(resolve => {
    confirmResolve = resolve
  })
}

function onConfirmDialogResult(result: boolean) {
  confirmMessage.value = null
  if (confirmResolve) {
    confirmResolve(result)
    confirmResolve = null
  }
}

defineExpose({ confirmAsync })

// Clean up pending confirm promise and timers on unmount
onBeforeUnmount(() => {
  if (confirmResolve) {
    confirmResolve(false)
    confirmResolve = null
  }
  if (egoScrollTimer) {
    clearTimeout(egoScrollTimer)
    egoScrollTimer = null
  }
})

// ─── Shared Context ─────────────────────────────────────────────

const context = inject(PUBLICATION_CONTEXT_KEY)!

// ─── Core Composables ───────────────────────────────────────────
const panels = usePanelState()
const feedback = useFeedback()
const canvasRef = ref<InstanceType<typeof PublicationCanvas> | null>(null)

// ─── Canvas Controls ────────────────────────────────────────────
function revealPersonInCanvas(personId: string, options: { center?: boolean } = {}) {
  nextTick(() => {
    const leftInset = panels.historyOpen.value ? 388 : panels.layoutPanelOpen.value ? 360 : 24
    const rightInset = 24

    canvasRef.value?.revealPerson?.(personId, {
      padding: 40,
      leftInset,
      rightInset,
      topInset: 84,
      bottomInset: 48,
      center: options.center,
    })
  })
}

function resetCanvasView() {
  canvasRef.value?.resetView?.()
}

function adjustZoom(delta: number) {
  const nextValue = Number((context.pub.settings.zoom + delta).toFixed(2))
  context.pub.settings.zoom = Math.min(1.35, Math.max(0.1, nextValue))
  fileOps.hasUnsavedFileChanges.value = true
}

let egoScrolled = false
let egoScrollTimer: ReturnType<typeof setTimeout> | null = null
watch(
  () => context.pub.viewerPersonId?.value,
  egoId => {
    if (egoId && !egoScrolled) {
      egoScrolled = true
      egoScrollTimer = setTimeout(() => revealPersonInCanvas(egoId), 600)
    }
  },
  { immediate: true },
)

// ─── File Operations ────────────────────────────────────────────
const fileOps = useFileOperations({
  pub: context.pub,
  statusMessage: feedback.statusMessage,
  errorMessage: feedback.errorMessage,
  getErrorMessage: feedback.getErrorMessage,
  initializeHistoryBaseline: context.history.initializeHistoryBaseline,
  markHistory: context.history.markHistory,
  canvasRef,
  layout: context.pub.layout,
  serverPublicationId: context.serverPublicationId,
  onImport() {
    // 在已有族谱中导入 JSON 时保留服务器 ID，确保数据持久化到数据库
    if (context.serverPublicationId.value && !context.isReadOnly.value) {
      setTimeout(context.saveToServer, 100)
    }
  },
})

// ─── Relationship Actions ───────────────────────────────────────
const relActions = useRelationshipActions({
  pub: context.pub,
  statusMessage: feedback.statusMessage,
  errorMessage: feedback.errorMessage,
  editorOpen: panels.editorOpen,
  layoutPanelOpen: panels.layoutPanelOpen,
  historyOpen: panels.historyOpen,
  markHistory: context.history.markHistory,
  canvasRef,
  revealPersonInCanvas,
  shouldReplaceCurrentDraft: fileOps.shouldReplaceCurrentDraft,
  draftFileHandle: fileOps.draftFileHandle,
  draftFileName: fileOps.draftFileName,
  hasUnsavedFileChanges: fileOps.hasUnsavedFileChanges,
  confirmFn: confirmAsync,
})

const personEditor = usePersonEditor(context.pub, () => {
  fileOps.hasUnsavedFileChanges.value = true
  context.markDirty?.()
})

const selectedKinshipLabel = computed(() => context.pub.getKinshipNote(context.pub.selectedPersonId.value))
const selectedPersonIsFederated = computed(() => context.pub.selectedPersonId.value.startsWith('branch_'))
const unreachedPeopleList = computed(() => {
  const { unreachedPersonIds } = findUnreachedPeople(context.pub.publication)
  return unreachedPersonIds
    .map(id => context.pub.publication.people[id])
    .filter((p): p is NonNullable<typeof p> => Boolean(p))
})

function showFederatedReadOnlyMessage() {
  feedback.statusMessage.value = '挂载分支人物为只读，请进入来源族谱编辑'
}

// ─── UI Action Handlers ─────────────────────────────────────────
function handleSelectPerson(personId: string) {
  if (context.pub.selectedPersonId.value === personId) {
    if (context.isReadOnly.value) {
      feedback.statusMessage.value = '当前为只读查阅模式，不能编辑人物资料'
      return
    }
    if (selectedPersonIsFederated.value) {
      showFederatedReadOnlyMessage()
      return
    }
    panels.editorOpen.value = true
  } else {
    context.pub.selectedPersonId.value = personId
    // Removed auto-reveal here to prevent annoying viewport jumps
  }
}

function openEditor() {
  if (!context.pub.selectedPerson.value) return
  if (context.isReadOnly.value) {
    feedback.statusMessage.value = '当前为只读查阅模式，不能编辑人物资料'
    return
  }
  if (selectedPersonIsFederated.value) {
    showFederatedReadOnlyMessage()
    return
  }
  panels.editorOpen.value = true
}

function closeEditor() {
  panels.editorOpen.value = false
  if (fileOps.hasUnsavedFileChanges.value && !context.isReadOnly.value) {
    void context.saveToServer().catch(() => undefined)
  }
}

function updateSettings(patch: Partial<PublicationSettings>) {
  if (context.isReadOnly.value) return
  Object.assign(context.pub.settings, patch)
  context.pub.invalidateLayout()
  fileOps.hasUnsavedFileChanges.value = true
}

function revealSelectedPerson() {
  if (context.pub.selectedPerson.value) {
    revealPersonInCanvas(context.pub.selectedPerson.value.id, { center: true })
  }
}

function locateAndSelectPerson(personId: string) {
  context.pub.selectedPersonId.value = personId
  revealPersonInCanvas(personId, { center: true })
}

// ─── Navigation ─────────────────────────────────────────────────
function goBackToList() {
  router.push({ name: 'publications' })
}

function goPublicationRoute(name: 'publication-stats' | 'publication-timeline') {
  router.push({ name, params: { id: props.publicationId } })
}

// ─── GEDCOM Export ─────────────────────────────────────────────
async function handleExportGedcom() {
  const pubId = context.serverPublicationId.value
  if (!pubId) return
  try {
    await downloadGedcom(pubId)
  } catch (err: unknown) {
    feedback.setError(feedback.getErrorMessage(err, 'GEDCOM 导出失败'))
  }
}

useWorkbenchRouteFocus({
  route,
  router,
  publication: context.pub.publication,
  targetPublicationId: toRef(props, 'publicationId'),
  loadedPublicationId: context.serverPublicationId,
  selectedPersonId: context.pub.selectedPersonId,
  editorOpen: panels.editorOpen,
  revealPersonInCanvas,
})

// ─── Watchers ───────────────────────────────────────────────────
watch(
  () => context.pub.selectedPerson.value,
  person => {
    if (!person || person.id.startsWith('branch_')) {
      panels.editorOpen.value = false
    }
  },
)
</script>

<template>
  <div class="app-shell">
    <WorkbenchHeader
      :fileName="fileOps.draftFileName.value"
      :dirty="fileOps.hasUnsavedFileChanges.value"
      :nativeFileAccess="fileOps.nativeFileAccessSupported"
      :currentUsername="currentUsername"
      :syncStatus="context.syncStatus.value"
      :readOnly="context.isReadOnly.value"
      :exporting="fileOps.isExporting.value"
      @import-json="fileOps.importDraftFromFileEvent"
      @open-file="fileOps.openDraftFile"
      @create-blank="relActions.createBlankDraft"
      @save-file="fileOps.saveDraftFile()"
      @save-file-as="fileOps.saveDraftFile(true)"
      @download-png="fileOps.downloadPng"
      @download-svg="fileOps.downloadSvg"
      @export-json="fileOps.exportJson"
      @export-share-html="fileOps.exportShareHtml"
      @export-pdf="fileOps.exportPdf"
      @export-gedcom="handleExportGedcom"
      @logout="goBackToList"
      @go-back="goBackToList"
      @view-stats="goPublicationRoute('publication-stats')"
      @view-timeline="goPublicationRoute('publication-timeline')"
    />

    <FeedbackStrip
      :errorMessage="feedback.errorMessage.value"
      :statusMessage="feedback.statusMessage.value"
      @dismiss="feedback.dismiss"
    />

    <main class="workspace">
      <section class="editor-workspace">
        <WorkbenchPanels
          :layoutPanelOpen="panels.layoutPanelOpen.value"
          :historyOpen="panels.historyOpen.value"
          :validationOpen="validationOpen"
          :pubId="context.serverPublicationId.value"
          :focusFamilyLabel="context.pub.focusFamilyLabel.value"
          :canReturnToMainBranch="!context.pub.isRootFamilyFocused.value"
          :canUndo="context.history.canUndo.value"
          :canRedo="context.history.canRedo.value"
          :zoom="context.pub.settings.zoom"
          :hasSelectedPerson="Boolean(context.pub.selectedPerson.value)"
          :selectedPersonName="context.pub.selectedPerson.value?.name || ''"
          :selectedPersonMeta="context.pub.selectedPersonMeta.value"
          :relationshipToSelected="context.pub.relationshipToSelected.value"
          :canFocusSelectedBranch="Boolean(context.pub.selectedPerson.value && !selectedPersonIsFederated && !context.pub.isSelectedBranchFocused.value)"
          :settings="context.pub.settings"
          :historyPastCount="context.history.historyPast.value.length"
          :historyFutureCount="context.history.historyFuture.value.length"
          :readOnly="context.isReadOnly.value"
          :visibleHistoryEntries="context.history.visibleHistoryEntries.value"
          @toggle-layout="panels.toggleLayoutPanel"
          @toggle-history="panels.toggleHistoryPanel"
          @toggle-validation="validationOpen = !validationOpen"
          @return-main-branch="() => { if (!context.isReadOnly.value) relActions.returnToMainBranch() }"
          @reset-canvas-view="resetCanvasView"
          @undo="context.history.undoChange"
          @redo="context.history.redoChange"
          @adjust-zoom="adjustZoom"
          @update-settings="updateSettings"
          @open-editor="openEditor"
          @reveal-selected-person="revealSelectedPerson"
          @focus-selected-branch="() => { if (!context.isReadOnly.value) relActions.focusSelectedBranch() }"
          @close-layout="panels.layoutPanelOpen.value = false" @open-kinship="showKinshipDialog = true"
          @close-history="panels.historyOpen.value = false"
          @close-validation="validationOpen = false"
          @locate-person="locateAndSelectPerson"
        />

        <PublicationCanvas
          ref="canvasRef"
          v-model:panX="context.viewportPan.value.x"
          v-model:panY="context.viewportPan.value.y"
          :publication="context.pub.publication"
          :settings="context.pub.settings"
          :layout="context.pub.layout.value"
          :selectedPersonId="context.pub.selectedPersonId.value"
          :hoveredPersonId="context.pub.hoveredPersonId.value"
          :relationshipToSelected="context.pub.relationshipToSelected.value"
          :kinshipNotes="context.pub.kinshipNotes?.value ?? null"
          @update-zoom="context.pub.settings.zoom = $event"
          @select-person="handleSelectPerson"
          @hover-person="context.pub.setHoveredPerson"
        />

        <PersonEditorDrawer
          v-if="context.pub.selectedPerson.value && !context.isReadOnly.value"
          :open="panels.editorOpen.value"
          :person="context.pub.selectedPerson.value"
          :publicationId="context.serverPublicationId.value"
          :suggestion="personEditor.editorSelectedPersonSuggestion.value"
          :lineageSuggestion="context.pub.selectedPersonLineageSuggestion.value"
          :details="personEditor.editorSelectedPersonDetails.value"
          :spouse="context.pub.selectedSpouse.value"
          :extraSpouses="context.pub.selectedExtraSpouses?.value"
          :parents="context.pub.selectedParents.value"
          :parentFamilies="context.pub.selectedParentFamilies?.value"
          :children="context.pub.selectedChildren.value"
          :childItems="context.pub.selectedChildItems.value"
          :canAddSpouse="context.pub.canAddSpouse.value"
          :hasCompleteParents="context.pub.hasCompleteParents.value"
          :canSwapAdults="context.pub.canSwapAdults.value"
          :isSelectedBranchFocused="context.pub.isSelectedBranchFocused.value"
          :canSetBranchMode="context.pub.canSetSelectedBranchMode.value"
          :branchMode="context.pub.selectedBranchMode.value"
          :parentActionLabel="context.pub.parentActionLabel.value"
          :branchActionLabel="personEditor.editorBranchActionLabel.value"
          :kinshipLabel="selectedKinshipLabel"
          :allPeople="Object.values(context.pub.publication.people)"
          @close="closeEditor"
          @select-person="handleSelectPerson"
          @add-spouse="relActions.addSpouse"
          @add-remarriage-spouse="relActions.addRemarriageSpouse"
          @link-existing-spouse="relActions.linkExistingSpouse($event.spousePersonId, $event.remarried)"
          @add-child="relActions.addChild"
          @add-children-batch="relActions.addChildrenBatch"
          @add-parents="relActions.addParents"
          @reparent-person="relActions.reparentSelectedPerson"
          @merge-person="relActions.mergeSelectedPersonInto"
          @remove-spouse="relActions.removeSpouseRelation"
          @remove-parents="relActions.removeParentsRelation"
          @focus-branch="relActions.focusSelectedBranch"
          @update-branch-mode="relActions.updateSelectedBranchMode"
          @swap-partners="relActions.swapPartnerOrder"
          @move-child="relActions.moveChild($event.childId, $event.direction)"
          @set-child-relation="relActions.setChildRelation($event.childId, $event.relationType)"
          @set-primary-parent-family="relActions.setPrimaryParentFamily"
          @update-person-field="personEditor.updateSelectedPersonField"
          @update-person-gender="personEditor.updateSelectedPersonGender"
          @apply-note-suggestion="personEditor.updateSelectedPersonField({ field: 'note', value: $event })"
          @delete-person="relActions.deleteSelectedPerson"
        />

        <div
          v-if="!context.isReadOnly.value && unreachedPeopleList.length > 0"
          class="unreached-dock"
        >
          <button
            type="button"
            class="unreached-pill"
            @click="unreachedPanelOpen = !unreachedPanelOpen"
          >
            未接入主图 · {{ unreachedPeopleList.length }} 人
          </button>
          <div v-if="unreachedPanelOpen" class="unreached-popover">
            <div class="unreached-popover__head">点击人物可在右侧抽屉「改挂父母」或「关联已有配偶」接入主树</div>
            <div class="unreached-popover__list">
              <button
                v-for="p in unreachedPeopleList"
                :key="p.id"
                type="button"
                class="unreached-item"
                @click="handleSelectPerson(p.id)"
              >
                <span>{{ p.name }}</span>
                <span v-if="p.birth" class="unreached-item__meta">{{ p.birth }}</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    </main>

    <ConfirmDialog
      :modelValue="confirmMessage !== null"
      title="确认操作"
      :message="confirmMessage || ''"
      confirmLabel="确认"
      tone="danger"
      @confirm="onConfirmDialogResult(true)"
      @cancel="onConfirmDialogResult(false)"
      @update:model-value="(v: boolean) => { if (!v) onConfirmDialogResult(false) }"
    />

    <KinshipCalculatorDialog
      v-if="showKinshipDialog"
      :publication="context.pub.publication"
      :egoPersonId="context.pub.selectedPersonId.value ?? undefined"
      @close="showKinshipDialog = false"
    />
  </div>
</template>

<style scoped>
.app-shell {
  --workbench-header-bg: var(--color-panel-bg);
  --workbench-header-border: var(--color-card-stroke);
  --workbench-header-shadow: var(--shadow-whisper);
  --workbench-panel-bg: var(--color-panel-bg);
  --workbench-panel-strong: var(--color-card-fill);
  --workbench-panel-muted: var(--color-neutral-3);
  --workbench-line-soft: var(--color-card-stroke);
  --workbench-text-main: var(--color-neutral-10);
  --workbench-text-sub: var(--color-neutral-8);
  --workbench-text-soft: var(--color-neutral-7);
  --workbench-accent-strong: var(--color-accent);
  --workbench-accent-bg: var(--color-accent-gradient);
  --workbench-accent-text: var(--color-text-on-accent);
  --bg-panel: var(--workbench-panel-bg);
  --bg-panel-strong: var(--workbench-panel-strong);
  --bg-paper: var(--color-card-fill);
  --line-soft: var(--workbench-line-soft);
  --text-main: var(--workbench-text-main);
  --text-sub: var(--workbench-text-sub);
  --text-soft: var(--workbench-text-soft);
  --accent-earth: var(--workbench-accent-strong);
  --accent-btn-bg: var(--workbench-accent-bg);
  --accent-btn-color: var(--workbench-accent-text);
  --glass-border-highlight: var(--color-glass-border-highlight);
  --glass-border-shadow: var(--color-glass-border-shadow);
  min-width: 0;
  min-height: 100vh;
  padding: 12px 12px 24px;
  background: var(--color-neutral-1);
  color: var(--workbench-text-main);
  position: relative;
}

.workspace {
  display: block;
  position: relative;
}

.editor-workspace {
  position: relative;
  min-height: calc(100vh - 140px);
  border-radius: var(--radius-2xl);
  overflow: hidden;
  background: var(--color-canvas-bg);
  border: 1px solid var(--color-card-stroke);
}

.unreached-dock {
  position: absolute;
  left: 16px;
  bottom: 16px;
  z-index: var(--z-popover);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
}

.unreached-pill {
  padding: 6px 12px;
  border-radius: var(--radius-xl);
  border: 1px solid var(--color-card-stroke);
  background: var(--color-panel-bg);
  color: var(--color-neutral-9);
  font-size: var(--text-label-12);
  font-weight: 600;
  cursor: pointer;
  box-shadow: var(--shadow-whisper);
  transition: all var(--duration-fast);
}

.unreached-pill:hover {
  border-color: var(--color-accent);
  color: var(--color-accent);
}

.unreached-popover {
  width: 260px;
  max-height: 240px;
  overflow-y: auto;
  padding: 8px;
  border-radius: var(--radius-lg);
  border: 1px solid var(--color-card-stroke);
  background: var(--color-panel-bg);
  box-shadow: var(--shadow-whisper);
}

.unreached-popover__head {
  font-size: var(--text-label-12);
  color: var(--color-neutral-6);
  padding: 2px 4px 6px;
  border-bottom: 1px dashed var(--color-card-stroke);
  margin-bottom: 6px;
}

.unreached-popover__list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.unreached-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  padding: 6px 8px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-neutral-9);
  font-size: var(--text-label-12);
  cursor: pointer;
  text-align: left;
  transition: background var(--duration-fast);
}

.unreached-item:hover {
  background: var(--color-accent-muted);
  color: var(--color-accent);
}

.unreached-item__meta {
  font-size: var(--text-label-12);
  color: var(--color-neutral-6);
}

@media (max-width: 960px) {
  .app-shell {
    padding: 8px 8px 20px;
  }

  .editor-workspace {
    min-height: calc(100vh - 128px);
    border-radius: var(--radius-2xl);
  }
}
</style>
