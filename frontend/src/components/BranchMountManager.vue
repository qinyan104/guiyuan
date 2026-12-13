<script setup lang="ts">
import { useFeedback } from '../composables/useFeedback'
import FeedbackStrip from '../components/FeedbackStrip.vue'

const feedback = useFeedback()
import { computed, inject, onMounted, onUnmounted, ref, watch } from 'vue'

import { mergeBranch } from '../api/accessManage'
import { getUserErrorMessage } from '../api/errorClassifier'
import { splitBranch } from '../api/branchStewardship'
import { getPublication, listPublications, type PublicationSummary } from '../api/publication'
import { buildBranchMergePreview, type BranchMergePreview } from '../features/branch/mergePreview'
import { layoutPublication } from '../lib/layout'
import { PUBLICATION_CONTEXT_KEY, type MountPointTarget, type Person, type PublicationSettings } from '../types/family'
import ConfirmDialog from './ConfirmDialog.vue'
import PublicationCanvas from './PublicationCanvas.vue'
import SubtreeRootSelector from './SubtreeRootSelector.vue'

const props = defineProps<{
  person: Person
  publicationId: number | null
}>()

const context = inject(PUBLICATION_CONTEXT_KEY)

const publications = ref<PublicationSummary[]>([])
const loading = ref(false)
const mergePending = ref(false)
const feedbackMessage = ref('')
const showMergeConfirm = ref(false)
const showMergePreview = ref(false)
const showRootSelector = ref(false)
const selectedTargetId = ref('')
const isDropdownOpen = ref(false)
const previewLoading = ref(false)
const splitPending = ref(false)
const splitBranchTitle = ref('')
const splitStewardUserId = ref('')
const mergePreview = ref<BranchMergePreview | null>(null)
const previewSettings = ref<PublicationSettings | null>(null)

const previewLayout = computed(() => {
  if (!mergePreview.value || !previewSettings.value) return null
  return layoutPublication(mergePreview.value.publication, previewSettings.value)
})
const canExecuteMerge = computed(() => Boolean(mergePreview.value && mergePreview.value.blockers.length === 0))

const availablePublications = computed(() =>
  publications.value.filter(item => item.id !== props.publicationId && item.accessRole !== 'VIEWER'),
)

const groupedPublications = computed(() => {
  const groups: Record<string, PublicationSummary[]> = {
    OWNER: [],
    EDITOR: [],
  }
  availablePublications.value.forEach(pub => {
    if (groups[pub.accessRole]) {
      groups[pub.accessRole].push(pub)
    } else {
      if (!groups.OTHER) groups.OTHER = []
      groups.OTHER.push(pub)
    }
  })
  return groups
})

const selectedTarget = computed(
  () => availablePublications.value.find(item => String(item.id) === selectedTargetId.value) ?? null,
)
const mountPointTarget = computed<MountPointTarget | null>(() => props.person.mountPointTarget ?? null)
const rootPersonName = computed(() => mountPointTarget.value?.rootPersonName ?? '')

function updateMountPerson(patch: Partial<Person>) {
  if (!context) return
  context.pub.publication.people[props.person.id] = { ...props.person, ...patch }
}

function selectPublication(pub: PublicationSummary) {
  selectedTargetId.value = String(pub.id)
  applyTargetPublication(pub)
  isDropdownOpen.value = false
}

function clearSelection() {
  selectedTargetId.value = ''
  applyTargetPublication(null)
  isDropdownOpen.value = false
}

watch(
  () => props.person.mountPointTarget?.publicationId,
  nextId => {
    selectedTargetId.value = nextId ? String(nextId) : ''
  },
  { immediate: true },
)

async function loadAccessiblePublications() {
  if (!props.publicationId) return

  loading.value = true
  try {
    publications.value = await listPublications()
  } catch (err) {
    feedbackMessage.value = getUserErrorMessage(err, '加载可挂载族谱列表失败')
  } finally {
    loading.value = false
  }
}

function applyTargetPublication(publication: PublicationSummary | null) {
  const currentMountPointTarget = mountPointTarget.value

  if (!publication) {
    updateMountPerson({ isMountPoint: false, mountPointTarget: undefined })
    invalidateMergePreview()
    feedbackMessage.value = '已清除挂载目标。'
    return
  }

  const keepRoot = currentMountPointTarget?.publicationId === publication.id
  updateMountPerson({
    isMountPoint: true,
    mountPointTarget: {
      publicationId: publication.id,
      publicationTitle: publication.title,
      rootPersonId: keepRoot ? currentMountPointTarget?.rootPersonId : undefined,
      rootPersonName: keepRoot ? currentMountPointTarget?.rootPersonName : undefined,
    },
  })
  invalidateMergePreview()
  feedbackMessage.value = `已选择目标族谱：${publication.title}`
}

function handleRootSelected(dbId: number, name: string) {
  if (props.person.mountPointTarget) {
    updateMountPerson({
      mountPointTarget: { ...props.person.mountPointTarget, rootPersonId: dbId, rootPersonName: name },
    })
    invalidateMergePreview()
    feedbackMessage.value = `已选择目标合并人物：${name}`
  }
}

function clearRootSelection() {
  if (props.person.mountPointTarget) {
    updateMountPerson({
      mountPointTarget: { ...props.person.mountPointTarget, rootPersonId: undefined, rootPersonName: undefined },
    })
    invalidateMergePreview()
    feedbackMessage.value = '已清除合并人物，请重新选择。'
  }
}

function handleToggleMountPoint(enabled: boolean) {
  feedbackMessage.value = ''
  if (!enabled) {
    updateMountPerson({ isMountPoint: false, mountPointTarget: undefined })
    selectedTargetId.value = ''
    invalidateMergePreview()
    feedbackMessage.value = '已关闭挂载点。'
    return
  }

  const target = selectedTarget.value ?? availablePublications.value[0] ?? null
  if (!target) {
    feedback.errorMessage.value = '当前没有可挂载的其他自有族谱。'
    return
  }

  selectedTargetId.value = String(target.id)
  applyTargetPublication(target)
}

async function refreshPublicationFromServer() {
  if (!props.publicationId || !context) return

  const result = await getPublication(props.publicationId)
  context.pub.replaceReactiveObject(context.pub.publication, result.publication)
  context.pub.replaceReactiveObject(context.pub.settings, result.settings)
  context.pub.selectedPersonId.value = result.publication.people[props.person.id]
    ? props.person.id
    : context.pub.getDefaultSelectedPersonId(result.publication)
}

function invalidateMergePreview() {
  mergePreview.value = null
  previewSettings.value = null
  showMergePreview.value = false
}

async function handleMerge() {
  if (!props.publicationId) {
    feedback.errorMessage.value = '请先保存族谱到服务器，再执行物理合并。'
    return
  }
  if (!props.person.isMountPoint || !props.person.mountPointTarget?.publicationId) {
    feedback.errorMessage.value = '请先将当前人物设置为有效挂载点。'
    return
  }
  if (!props.person.mountPointTarget.rootPersonId) {
    feedback.errorMessage.value = '请先在目标族谱中选择与当前人物对应的合并人物。'
    return
  }
  if (!context) return

  previewLoading.value = true
  showMergePreview.value = true
  mergePreview.value = null
  try {
    const target = await getPublication(props.person.mountPointTarget.publicationId)
    mergePreview.value = buildBranchMergePreview(
      context.pub.publication,
      props.person.id,
      target.publication,
      target.id,
      props.person.mountPointTarget.rootPersonId,
    )
    previewSettings.value = { ...context.pub.settings }
    if (!mergePreview.value) {
      throw new Error('找不到目标合并人物')
    }
  } catch (error) {
    console.error('branch merge preview failed', error)
    showMergePreview.value = false
    feedback.errorMessage.value = '生成合并预览失败，请重新选择目标人物。'
  } finally {
    previewLoading.value = false
  }
}

function confirmPreviewMerge() {
  if (!canExecuteMerge.value) return
  showMergePreview.value = false
  showMergeConfirm.value = true
}

async function executeMerge() {
  if (
    !context ||
    !canExecuteMerge.value ||
    !props.publicationId ||
    !props.person.isMountPoint ||
    !props.person.mountPointTarget?.publicationId
  )
    return

  showMergeConfirm.value = false
  mergePending.value = true
  feedbackMessage.value = ''
  try {
    await context.saveToServer()
    if (context.syncStatus.value !== 'saved') {
      feedback.errorMessage.value = '挂载设置尚未保存成功，请保存后再合并。'
      return
    }
    await mergeBranch(props.publicationId, props.person.id)
    if (context.reloadFromServer) {
      await context.reloadFromServer()
    } else {
      await refreshPublicationFromServer()
    }
    invalidateMergePreview()
    feedbackMessage.value = '物理合并已完成。'
  } catch (error) {
    console.error('branch merge failed', error)
    feedback.errorMessage.value = '物理合并失败，请检查权限或稍后重试。'
  } finally {
    mergePending.value = false
  }
}

async function handleSplitBranch() {
  if (!props.publicationId || props.person.isMountPoint) return
  splitPending.value = true
  feedbackMessage.value = ''
  try {
    const stewardId = Number(splitStewardUserId.value)
    const res = await splitBranch(props.publicationId, {
      rootPersonId: props.person.id,
      branchTitle: splitBranchTitle.value.trim() || `${props.person.name}支谱`,
      stewardUserId: Number.isInteger(stewardId) && stewardId > 0 ? stewardId : undefined,
    })
    updateMountPerson({
      isMountPoint: true,
      mountPointTarget: {
        publicationId: res.branchPublicationId,
        publicationTitle: res.branchTitle,
        rootPersonId: res.targetRootPersonId,
      },
    })
    selectedTargetId.value = String(res.branchPublicationId)
    splitBranchTitle.value = ''
    splitStewardUserId.value = ''
    await loadAccessiblePublications()
    feedbackMessage.value = `已分房独立维护：「${res.branchTitle}」（共复制 ${res.copiedPersonCount} 人）。`
  } catch (error) {
    console.error('branch split failed', error)
    feedback.errorMessage.value = '分房裂变失败，请确认当前人物所属族谱已保存且具备管理权限。'
  } finally {
    splitPending.value = false
  }
}

const closeDropdown = (e: MouseEvent) => {
  if (!(e.target as HTMLElement).closest('.custom-select')) {
    isDropdownOpen.value = false
  }
}

onMounted(() => {
  loadAccessiblePublications()
  window.addEventListener('click', closeDropdown)
})

onUnmounted(() => {
  window.removeEventListener('click', closeDropdown)
})
</script>

<template>
  <FeedbackStrip :errorMessage="feedback.errorMessage.value" :statusMessage="feedback.statusMessage.value" @dismiss="feedback.dismiss" />
  <section class="branch-mount-panel">
    <div class="branch-mount-panel__header">
      <div>
        <p class="branch-mount-panel__eyebrow">Branch Mount</p>
        <h4>分支挂载与物理合并</h4>
      </div>
      <label class="branch-mount-toggle">
        <input
          :checked="Boolean(person.isMountPoint)"
          type="checkbox"
          @change="handleToggleMountPoint(($event.target as HTMLInputElement).checked)"
        />
        <span>{{ person.isMountPoint ? '已启用' : '未启用' }}</span>
      </label>
    </div>

    <div class="branch-mount-panel__grid">
      <div class="branch-mount-field">
        <span>目标族谱</span>
        <div class="custom-select" :class="{ 'is-open': isDropdownOpen }">
          <button
            class="custom-select__trigger"
            type="button"
            :disabled="loading || !availablePublications.length"
            @click="isDropdownOpen = !isDropdownOpen"
          >
            <span>{{ selectedTarget?.title || '选择一个目标族谱' }}</span>
            <svg
              class="chevron"
              fill="none"
              height="12"
              stroke="currentColor"
              stroke-width="2"
              viewBox="0 0 24 24"
              width="12"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>

          <div v-if="isDropdownOpen" class="custom-select__options">
            <div v-if="groupedPublications.OWNER.length" class="custom-select__group">
              <label>我的族谱</label>
              <button
                v-for="pub in groupedPublications.OWNER"
                :key="pub.id"
                class="custom-select__option"
                @click="selectPublication(pub)"
              >
                {{ pub.title }}
              </button>
            </div>
            <div v-if="groupedPublications.EDITOR.length" class="custom-select__group">
              <label>共享 - 编辑</label>
              <button
                v-for="pub in groupedPublications.EDITOR"
                :key="pub.id"
                class="custom-select__option"
                @click="selectPublication(pub)"
              >
                {{ pub.title }}
              </button>
            </div>
            <button class="custom-select__option custom-select__option--clear" @click="clearSelection">
              清除选择
            </button>
          </div>
        </div>
        <div v-if="person.isMountPoint && selectedTarget" class="subtree-config">
          <div class="subtree-info">
            <span class="label">合并人物</span>
            <div class="root-display">
              <strong v-if="rootPersonName" class="root-name">
                {{ rootPersonName }}
              </strong>
              <em v-else class="root-none">必须指定</em>
              <button
                v-if="rootPersonName"
                class="clear-root-btn"
                title="清除起点"
                @click="clearRootSelection"
              >
                &times;
              </button>
            </div>
          </div>
          <button
            class="select-root-btn"
            type="button"
            @click="showRootSelector = true"
          >
            {{ rootPersonName ? '更换人物' : '预览并选择人物' }}
          </button>
        </div>
      </div>

      <article class="branch-mount-meta">
        <span>当前状态</span>
        <strong>{{ person.isMountPoint ? '挂载点已建立' : '普通人物节点' }}</strong>
        <em>{{ person.mountPointTarget?.publicationTitle || '尚未选择目标族谱' }}</em>
      </article>
    </div>

    <p v-if="feedbackMessage" class="branch-mount-panel__feedback">{{ feedbackMessage }}</p>

    <div v-if="!person.isMountPoint && publicationId" class="branch-split-box">
      <div class="branch-split-head">
        <strong>一键分房独立维护</strong>
        <span>从当前人物起提取子树生成独立支谱并自动挂载</span>
      </div>
      <div class="branch-split-fields">
        <input
          v-model="splitBranchTitle"
          type="text"
          class="branch-split-input"
          :placeholder="`${person.name}支谱`"
        />
        <input
          v-model="splitStewardUserId"
          type="number"
          min="1"
          class="branch-split-input branch-split-input--sm"
          placeholder="房头用户 ID（可选）"
        />
        <button
          type="button"
          class="select-root-btn"
          :disabled="splitPending"
          @click="handleSplitBranch"
        >
          {{ splitPending ? '正在分房...' : '分房独立维护' }}
        </button>
      </div>
    </div>
  </section>

  <section v-if="person.isMountPoint && selectedTargetId" class="advanced-merge-zone">
    <div class="advanced-merge-zone__header">
      <svg
        fill="none"
        height="18"
        stroke="currentColor"
        stroke-linecap="round"
        stroke-linejoin="round"
        stroke-width="2"
        viewBox="0 0 24 24"
        width="18"
      >
        <path d="M11 17l5 5 5-5M11 7l5-5 5 5M16 22V2M8 2H1.5a.5.5 0 0 0-.5.5v19a.5.5 0 0 0 .5.5H8M4 12h4" />
      </svg>
      <strong>高级合并操作</strong>
    </div>
    <p>
      先预览“{{ person.name }}”与目标人物合并后的完整族谱；姓名一致且没有关系冲突时才能执行物理合并。
    </p>
    <button
      class="relation-btn relation-btn--accent"
      type="button"
      :disabled="mergePending || previewLoading || !mountPointTarget?.rootPersonId"
      @click="handleMerge"
    >
      {{ previewLoading ? '正在生成预览...' : '预览合并效果' }}
    </button>
  </section>

  <Teleport to="body">
    <div v-if="showMergePreview" class="merge-preview-overlay" role="dialog" aria-modal="true" aria-label="合并效果预览" @click.self="showMergePreview = false" @keydown.escape="showMergePreview = false">
      <article class="merge-preview-dialog">
        <header class="merge-preview-header">
          <div>
            <h3>合并效果预览</h3>
            <p>仅供预览，确认前不会修改任何族谱数据。</p>
          </div>
          <button type="button" aria-label="关闭预览" @click="showMergePreview = false">×</button>
        </header>

        <div v-if="previewLoading" class="merge-preview-loading">正在生成合并后的族谱...</div>
        <template v-else-if="mergePreview && previewSettings && previewLayout">
          <section class="merge-preview-summary">
            <div class="merge-preview-anchor">
              <span>主谱</span><strong>{{ person.name }}</strong><i>合并为同一人</i><strong>{{ mergePreview.targetPerson.name }}</strong><span>目标谱</span>
            </div>
            <p>预计新增 {{ mergePreview.addedPeople }} 人、{{ mergePreview.addedFamilies }} 个家庭，目标锚点不会重复复制。</p>
            <ul v-if="mergePreview.blockers.length" class="merge-preview-issues merge-preview-issues--error">
              <li v-for="issue in mergePreview.blockers" :key="issue">{{ issue }}</li>
            </ul>
            <ul v-if="mergePreview.warnings.length" class="merge-preview-issues">
              <li v-for="issue in mergePreview.warnings" :key="issue">{{ issue }}</li>
            </ul>
          </section>
          <div class="merge-preview-canvas">
            <PublicationCanvas
              :publication="mergePreview.publication"
              :settings="previewSettings"
              :layout="previewLayout"
              :selectedPersonId="person.id"
              :panX="0"
              :panY="0"
            />
          </div>
        </template>

        <footer class="merge-preview-footer">
          <button type="button" class="relation-btn" @click="showMergePreview = false">返回调整</button>
          <button type="button" class="relation-btn relation-btn--accent" :disabled="!canExecuteMerge" @click="confirmPreviewMerge">
            确认物理合并
          </button>
        </footer>
      </article>
    </div>
  </Teleport>

  <ConfirmDialog
    :modelValue="showMergeConfirm"
    title="物理合并确认"
    :message="`将保留主谱人物“${person.name}”，并接入目标人物“${mergePreview?.targetPerson.name || ''}”的后代关系。此操作不可撤销，确定继续吗？`"
    confirmLabel="确认合并"
    tone="danger"
    @confirm="executeMerge"
    @cancel="showMergeConfirm = false"
    @update:model-value="(v: boolean) => { if (!v) showMergeConfirm = false }"
  />

  <SubtreeRootSelector
    v-if="showRootSelector"
    v-model="showRootSelector"
    :publicationId="Number(selectedTargetId)"
    :publicationTitle="selectedTarget?.title"
    :anchorPersonName="person.name"
    @selected="handleRootSelected"
  />
</template>

<style scoped>
/* ── Panel ── */
.branch-mount-panel {
  border: 1px solid var(--color-card-stroke);
  border-radius: var(--radius-lg);
  padding: 16px;
  background: var(--color-neutral-1);
  display: flex;
  flex-direction: column;
  gap: 14px;
  position: relative;
}
.branch-mount-panel::before {
  content: "";
  position: absolute;
  left: 0; top: 12px; bottom: 12px;
  width: 3px;
  background: var(--color-warning);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
}

/* ── Header ── */
.branch-mount-panel__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}
.branch-mount-panel__eyebrow { display: none; }
.branch-mount-panel__header h4 {
  margin: 0;
  font-size: var(--text-copy-13);
  font-weight: 500;
  color: var(--color-neutral-9);
}

/* ── Toggle ── */
.branch-mount-toggle {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: var(--text-label-12);
  font-weight: 500;
  color: var(--color-neutral-9);
  cursor: pointer;
}
.branch-mount-toggle input[type="checkbox"] {
  appearance: none;
  width: 38px;
  height: 22px;
  border-radius: var(--radius-lg);
  background: var(--color-neutral-4);
  position: relative;
  cursor: pointer;
  transition: background .2s;
  flex-shrink: 0;
}
.branch-mount-toggle input[type="checkbox"]::after {
  content: "";
  position: absolute;
  top: 2px; left: 2px;
  width: 18px; height: 18px;
  border-radius: 50%;
  background: var(--color-neutral-1);
  box-shadow: var(--shadow-float);
  transition: transform .2s;
}
.branch-mount-toggle input[type="checkbox"]:checked {
  background: var(--color-success);
}
.branch-mount-toggle input[type="checkbox"]:checked::after {
  transform: translateX(16px);
}

/* ── Grid ── */
.branch-mount-panel__grid {
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
  gap: 12px;
}

.branch-mount-field,
.branch-mount-meta {
  display: flex;
  flex-direction: column;
  gap: 8px;
  border-radius: var(--radius-md);
  padding: 14px;
  background: var(--color-neutral-2);
  border: 1px solid var(--color-card-stroke);
}

.branch-mount-field > span:first-child,
.branch-mount-meta > span:first-child {
  font-size: var(--text-caption-10);
  font-weight: 500;
  color: var(--color-neutral-6);
  text-transform: none;
  letter-spacing: 0;
}

/* ── Custom Select ── */
.custom-select { position: relative; width: 100%; }
.custom-select__trigger {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  border: 1px solid var(--color-card-stroke);
  border-radius: var(--radius-md);
  padding: 8px 12px;
  background: var(--color-neutral-1);
  color: var(--color-neutral-9);
  font-size: var(--text-copy-13);
  font-family: inherit;
  cursor: pointer;
  text-align: left;
  transition: border-color .15s, box-shadow .15s;
}
.custom-select__trigger:hover { border-color: var(--color-neutral-4); }
.custom-select.is-open .custom-select__trigger {
  border-color: var(--color-warning);
  box-shadow: var(--shadow-ring);
}
.custom-select__trigger:disabled { opacity: .4; cursor: not-allowed; }

.custom-select .chevron {
  flex-shrink: 0;
  transition: transform .2s;
  color: var(--color-neutral-6);
}
.custom-select.is-open .chevron { transform: rotate(180deg); }

.custom-select__options {
  background: var(--color-neutral-1);
  border: 1px solid var(--color-card-stroke);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-float);
  z-index: var(--z-modal);
  max-height: 260px;
  overflow-y: auto;
  padding: 6px;
}
.custom-select__options::-webkit-scrollbar { width: 4px; }
.custom-select__options::-webkit-scrollbar-thumb { background: var(--color-neutral-4); border-radius: var(--radius-sm); }

.custom-select__group label {
  display: block;
  padding: 6px 10px 2px;
  font-size: var(--text-caption-10);
  font-weight: 500;
  color: var(--color-neutral-6);
  text-transform: none;
  letter-spacing: 0;
}

.custom-select__option {
  width: 100%;
  padding: 8px 10px;
  text-align: left;
  background: none;
  border: none;
  border-radius: var(--radius-md);
  font-size: var(--text-copy-13);
  font-family: inherit;
  cursor: pointer;
  color: var(--color-neutral-9);
  transition: background .12s;
}
.custom-select__option:hover { background: var(--color-warning-ghost); }

.custom-select__option--clear {
  color: var(--color-error);
  border-top: 1px solid var(--color-card-stroke);
  margin-top: 4px;
  border-radius: 0 0 var(--radius-md) var(--radius-md);
  font-weight: 500;
}
.custom-select__option--clear:hover { background: var(--color-error-ghost); }

/* ── Subtree ── */
.subtree-config {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--color-card-stroke);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.subtree-info { display: flex; align-items: center; justify-content: space-between; }
.subtree-info .label { font-size: var(--text-caption-10); font-weight: 500; color: var(--color-neutral-6); }
.root-display { display: flex; align-items: center; gap: 6px; }
.root-name { font-size: var(--text-copy-13); color: var(--color-warning); font-weight: 500; }
.root-none { font-size: var(--text-label-12); color: var(--color-neutral-6); font-style: normal; }
.clear-root-btn {
  background: var(--color-card-stroke);
  border: none;
  width: 18px; height: 18px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  font-size: var(--text-label-12);
  color: var(--color-neutral-6);
  font-family: inherit;
  line-height: 1;
}
.clear-root-btn:hover { background: var(--color-error-ghost); color: var(--color-error); }

.select-root-btn {
  width: 100%;
  padding: 8px 12px;
  border: 1px solid var(--color-warning-ghost);
  background: var(--color-warning-ghost);
  color: var(--color-warning);
  border-radius: var(--radius-md);
  font-size: var(--text-label-12);
  font-weight: 500;
  font-family: inherit;
  cursor: pointer;
  transition: all .15s;
}
.select-root-btn:hover { background: var(--color-warning-ghost); border-color: var(--color-warning-ghost); }

/* ── Meta ── */
.branch-mount-meta strong { font-size: var(--text-copy-14); color: var(--color-neutral-9); font-weight: 500; }
.branch-mount-meta em { font-style: normal; font-size: var(--text-label-12); color: var(--color-neutral-6); }

.branch-mount-panel__feedback { margin: 0; font-size: var(--text-label-12); color: var(--color-warning); font-weight: 500; }

/* ── Advanced Merge ── */
.advanced-merge-zone {
  margin-top: 0;
  padding: 14px;
  background: rgba(255,59,48,.03);
  border: 1px solid rgba(196,58,49,0.12);
  border-radius: var(--radius-lg);
}
.advanced-merge-zone__header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  color: var(--color-error);
}
.advanced-merge-zone__header strong { font-size: var(--text-copy-13); font-weight: 500; }
.advanced-merge-zone p {
  margin: 0 0 12px;
  font-size: var(--text-label-12);
  line-height: 1.5;
  color: var(--color-neutral-6);
}

/* ── Buttons ── */
.relation-btn {
  padding: 6px 14px;
  border-radius: var(--radius-md);
  border: 1px solid var(--color-card-stroke);
  background: var(--color-neutral-1);
  color: var(--color-neutral-9);
  font-size: var(--text-copy-13);
  font-family: inherit;
  cursor: pointer;
  transition: all .15s;
}
.relation-btn:hover { background: var(--color-warning-ghost); }
.relation-btn--accent {
  background: var(--color-error);
  color: var(--color-text-on-accent);
  border: none;
  font-weight: 500;
}
.relation-btn--accent:hover { opacity: .85; }
.relation-btn--accent:disabled { opacity: .4; cursor: not-allowed; }

.merge-preview-overlay {
  position: fixed;
  inset: 0;
  z-index: var(--z-critical);
  display: grid;
  place-items: center;
  padding: 4vh 4vw;
  background: var(--overlay-scrim);
  backdrop-filter: blur(var(--overlay-blur));
}
.merge-preview-dialog {
  width: 92vw;
  height: 92vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--line-soft, var(--color-neutral-4));
  border-radius: var(--radius-xl);
  background: var(--bg-panel-strong, var(--color-neutral-1));
  box-shadow: var(--shadow-whisper);
}
.merge-preview-header,
.merge-preview-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 20px;
  background: var(--bg-panel, var(--color-neutral-1));
}
.merge-preview-header { border-bottom: 1px solid var(--line-soft, var(--color-neutral-2)); }
.merge-preview-header h3 { margin: 0; font-size: var(--text-title-18); color: var(--text-main, var(--color-neutral-9)); }
.merge-preview-header p { margin: 4px 0 0; font-size: var(--text-label-12); color: var(--text-soft, var(--color-neutral-6)); }
.merge-preview-header > button { border: 0; background: none; color: var(--text-soft); font-size: 26px; cursor: pointer; }
.merge-preview-summary { padding: 12px 20px; border-bottom: 1px solid var(--line-soft, var(--color-neutral-2)); }
.merge-preview-summary > p { margin: 8px 0 0; color: var(--text-soft, var(--color-neutral-6)); font-size: var(--text-label-12); }
.merge-preview-anchor { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; color: var(--text-sub, var(--color-neutral-7)); font-size: var(--text-label-12); }
.merge-preview-anchor strong { color: var(--text-main, var(--color-neutral-9)); font-size: var(--text-copy-14); }
.merge-preview-anchor i { color: var(--color-success); font-style: normal; }
.merge-preview-issues { margin: 8px 0 0; padding-left: 20px; color: var(--color-warning); font-size: var(--text-label-12); }
.merge-preview-issues--error { color: var(--color-error); }
.merge-preview-canvas { flex: 1; min-height: 0; overflow: hidden; background: var(--bg-shell); }
.merge-preview-loading { flex: 1; display: grid; place-items: center; color: var(--text-soft); }
.merge-preview-footer { border-top: 1px solid var(--line-soft, var(--color-neutral-2)); justify-content: flex-end; }

.branch-split-box {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px dashed var(--color-card-stroke);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.branch-split-head {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: var(--text-label-12);
}

.branch-split-head span {
  font-size: 11px;
  color: var(--color-neutral-6);
}

.branch-split-fields {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.branch-split-input {
  flex: 1;
  min-width: 140px;
  padding: 6px 10px;
  border-radius: var(--radius-md);
  border: 1px solid var(--color-card-stroke);
  background: var(--color-panel-bg);
  font-size: 12.5px;
}

.branch-split-input--sm {
  max-width: 140px;
}

@media (max-width: 640px) {
  .branch-mount-panel__grid { grid-template-columns: 1fr; }
}
</style>

