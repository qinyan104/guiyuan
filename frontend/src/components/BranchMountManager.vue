<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, ref, watch } from 'vue'
import { ChevronDown, GitMerge, X } from 'lucide-vue-next'
import { useFeedback } from '../composables/useFeedback'
import FeedbackStrip from '../components/FeedbackStrip.vue'
import { mergeBranch } from '../api/accessManage'
import { getUserErrorMessage } from '../api/errorClassifier'
import { splitBranch } from '../api/branchStewardship'
import { getPublication, listPublications, type PublicationSummary } from '../api/publication'
import { buildBranchMergePreview, type BranchMergePreview } from '../features/branch/mergePreview'
import { layoutPublication } from '../lib/layout'
import { PUBLICATION_CONTEXT_KEY, type MountPointTarget, type Person, type PublicationSettings } from '../types/family'
import BaseButton from './BaseButton.vue'
import ConfirmDialog from './ConfirmDialog.vue'
import PublicationCanvas from './PublicationCanvas.vue'
import SubtreeRootSelector from './SubtreeRootSelector.vue'

const feedback = useFeedback()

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
  <FeedbackStrip
    :errorMessage="feedback.errorMessage.value"
    :statusMessage="feedback.statusMessage.value"
    @dismiss="feedback.dismiss"
  />

  <section class="flex flex-col gap-3.5 rounded-xl border border-border bg-muted/30 p-4">
    <div class="flex items-center justify-between gap-4">
      <h4 class="m-0 text-xs font-semibold text-foreground">分支挂载与物理合并</h4>
      <label class="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
        <span class="relative inline-flex items-center">
          <input
            class="sr-only"
            :checked="Boolean(person.isMountPoint)"
            type="checkbox"
            @change="handleToggleMountPoint(($event.target as HTMLInputElement).checked)"
          />
          <span
            class="block h-5 w-9 rounded-full transition-colors"
            :class="person.isMountPoint ? 'bg-primary' : 'bg-muted-foreground/30'"
          >
            <span
              class="block size-4 translate-y-0.5 rounded-full bg-background shadow-xs transition-transform"
              :class="person.isMountPoint ? 'translate-x-4.5' : 'translate-x-0.5'"
            />
          </span>
        </span>
        <span>{{ person.isMountPoint ? '已启用' : '未启用' }}</span>
      </label>
    </div>

    <div class="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <div class="flex flex-col gap-2 rounded-xl border border-border bg-card p-3.5">
        <span class="text-[11px] font-medium text-muted-foreground">目标族谱</span>
        <div class="custom-select relative w-full">
          <button
            class="flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-input bg-card px-3 text-left text-xs font-medium text-foreground transition-colors hover:border-ring/50 disabled:cursor-not-allowed disabled:opacity-45"
            type="button"
            :disabled="loading || !availablePublications.length"
            @click="isDropdownOpen = !isDropdownOpen"
          >
            <span class="truncate">{{ selectedTarget?.title || '选择一个目标族谱' }}</span>
            <ChevronDown
              class="size-3.5 shrink-0 text-muted-foreground transition-transform"
              :class="isDropdownOpen ? 'rotate-180' : ''"
            />
          </button>

          <div
            v-if="isDropdownOpen"
            class="mt-1.5 max-h-60 overflow-y-auto rounded-xl border border-border bg-card p-1 shadow-md"
          >
            <div v-if="groupedPublications.OWNER.length">
              <div class="px-2.5 py-1 text-[10px] font-semibold text-muted-foreground">我的族谱</div>
              <button
                v-for="pub in groupedPublications.OWNER"
                :key="pub.id"
                type="button"
                class="w-full cursor-pointer rounded-lg border-0 bg-transparent px-2.5 py-1.5 text-left text-xs text-foreground transition-colors hover:bg-muted"
                @click="selectPublication(pub)"
              >
                {{ pub.title }}
              </button>
            </div>
            <div v-if="groupedPublications.EDITOR.length">
              <div class="px-2.5 py-1 text-[10px] font-semibold text-muted-foreground">共享 - 编辑</div>
              <button
                v-for="pub in groupedPublications.EDITOR"
                :key="pub.id"
                type="button"
                class="w-full cursor-pointer rounded-lg border-0 bg-transparent px-2.5 py-1.5 text-left text-xs text-foreground transition-colors hover:bg-muted"
                @click="selectPublication(pub)"
              >
                {{ pub.title }}
              </button>
            </div>
            <button
              type="button"
              class="mt-1 w-full cursor-pointer rounded-lg border-0 border-t border-border bg-transparent px-2.5 py-1.5 text-left text-xs font-medium text-destructive transition-colors hover:bg-destructive/10"
              @click="clearSelection"
            >
              清除选择
            </button>
          </div>
        </div>

        <div v-if="person.isMountPoint && selectedTarget" class="mt-1 flex flex-col gap-2 border-t border-border pt-2.5">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-medium text-muted-foreground">合并人物</span>
            <div class="flex items-center gap-1.5">
              <strong v-if="rootPersonName" class="text-xs font-semibold text-foreground">{{ rootPersonName }}</strong>
              <em v-else class="text-xs not-italic text-muted-foreground">必须指定</em>
              <button
                v-if="rootPersonName"
                type="button"
                class="inline-flex size-5 cursor-pointer items-center justify-center rounded-md border-0 bg-muted text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
                title="清除起点"
                @click="clearRootSelection"
              >
                <X class="size-3" />
              </button>
            </div>
          </div>
          <BaseButton size="sm" variant="secondary" block @click="showRootSelector = true">
            {{ rootPersonName ? '更换人物' : '预览并选择人物' }}
          </BaseButton>
        </div>
      </div>

      <article class="flex flex-col gap-1.5 rounded-xl border border-border bg-card p-3.5">
        <span class="text-[11px] font-medium text-muted-foreground">当前状态</span>
        <strong class="text-xs font-semibold text-foreground">
          {{ person.isMountPoint ? '挂载点已建立' : '普通人物节点' }}
        </strong>
        <em class="text-xs not-italic text-muted-foreground">
          {{ person.mountPointTarget?.publicationTitle || '尚未选择目标族谱' }}
        </em>
      </article>
    </div>

    <p v-if="feedbackMessage" class="m-0 text-xs font-medium text-primary">{{ feedbackMessage }}</p>

    <div
      v-if="!person.isMountPoint && publicationId"
      class="flex flex-col gap-2.5 rounded-xl border border-border bg-card p-3.5"
    >
      <div class="flex flex-col gap-0.5">
        <strong class="text-xs font-semibold text-foreground">一键分房独立维护</strong>
        <span class="text-[11px] text-muted-foreground">从当前人物起提取子树生成独立支谱并自动挂载</span>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <input
          v-model="splitBranchTitle"
          data-plain
          type="text"
          class="h-8 min-w-[140px] flex-1 rounded-md border border-input bg-card px-2.5 text-xs text-foreground outline-none placeholder:text-muted-foreground hover:border-ring/50 focus:border-ring"
          :placeholder="`${person.name}支谱`"
        />
        <input
          v-model="splitStewardUserId"
          data-plain
          type="number"
          min="1"
          class="h-8 w-36 rounded-md border border-input bg-card px-2.5 text-xs text-foreground outline-none placeholder:text-muted-foreground hover:border-ring/50 focus:border-ring"
          placeholder="房头用户 ID（可选）"
        />
        <BaseButton size="sm" variant="secondary" :disabled="splitPending" @click="handleSplitBranch">
          {{ splitPending ? '正在分房...' : '分房独立维护' }}
        </BaseButton>
      </div>
    </div>
  </section>

  <section
    v-if="person.isMountPoint && selectedTargetId"
    class="mt-3 flex flex-col gap-2.5 rounded-xl border border-destructive/25 bg-destructive/5 p-4"
  >
    <div class="flex items-center gap-2 text-xs font-semibold text-destructive">
      <GitMerge class="size-4" />
      <strong>高级合并操作</strong>
    </div>
    <p class="m-0 text-xs leading-relaxed text-muted-foreground">
      先预览“{{ person.name }}”与目标人物合并后的完整族谱；姓名一致且没有关系冲突时才能执行物理合并。
    </p>
    <div>
      <BaseButton
        variant="danger"
        size="sm"
        :disabled="mergePending || previewLoading || !mountPointTarget?.rootPersonId"
        @click="handleMerge"
      >
        {{ previewLoading ? '正在生成预览...' : '预览合并效果' }}
      </BaseButton>
    </div>
  </section>

  <Teleport to="body">
    <div
      v-if="showMergePreview"
      class="fixed inset-0 z-[1200] flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="合并效果预览"
      @click.self="showMergePreview = false"
      @keydown.escape="showMergePreview = false"
    >
      <article class="flex h-[90vh] w-[90vw] flex-col overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-lg">
        <header class="flex items-start justify-between gap-4 border-b border-border px-6 py-4">
          <div>
            <h3 class="m-0 text-base font-semibold tracking-tight text-foreground">合并效果预览</h3>
            <p class="m-0 mt-0.5 text-xs text-muted-foreground">仅供预览，确认前不会修改任何族谱数据。</p>
          </div>
          <button
            type="button"
            class="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            aria-label="关闭预览"
            @click="showMergePreview = false"
          >
            <X class="size-4" />
          </button>
        </header>

        <div v-if="previewLoading" class="flex flex-1 items-center justify-center text-sm text-muted-foreground">
          正在生成合并后的族谱...
        </div>
        <template v-else-if="mergePreview && previewSettings && previewLayout">
          <section class="flex flex-col gap-2 border-b border-border bg-muted/30 px-6 py-3.5 text-xs">
            <div class="flex flex-wrap items-center gap-2 text-foreground">
              <span class="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">主谱</span>
              <strong class="font-semibold">{{ person.name }}</strong>
              <i class="not-italic text-muted-foreground">合并为同一人</i>
              <strong class="font-semibold">{{ mergePreview.targetPerson.name }}</strong>
              <span class="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">目标谱</span>
            </div>
            <p class="m-0 text-muted-foreground">
              预计新增 {{ mergePreview.addedPeople }} 人、{{ mergePreview.addedFamilies }} 个家庭，目标锚点不会重复复制。
            </p>
            <ul v-if="mergePreview.blockers.length" class="m-0 list-disc space-y-1 pl-4 text-destructive">
              <li v-for="issue in mergePreview.blockers" :key="issue">{{ issue }}</li>
            </ul>
            <ul v-if="mergePreview.warnings.length" class="m-0 list-disc space-y-1 pl-4 text-warning">
              <li v-for="issue in mergePreview.warnings" :key="issue">{{ issue }}</li>
            </ul>
          </section>
          <div class="min-h-0 flex-1 overflow-hidden bg-background">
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

        <footer class="flex items-center justify-end gap-2.5 border-t border-border bg-card px-6 py-3.5">
          <BaseButton variant="secondary" @click="showMergePreview = false">返回调整</BaseButton>
          <BaseButton variant="danger" :disabled="!canExecuteMerge" @click="confirmPreviewMerge">
            确认物理合并
          </BaseButton>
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
