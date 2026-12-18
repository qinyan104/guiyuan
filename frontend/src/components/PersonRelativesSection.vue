<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { GripVertical } from 'lucide-vue-next'
import { useChildDragAndDrop } from '../composables/useChildDragAndDrop'
import AppSelect from './AppSelect.vue'
import BaseButton from './BaseButton.vue'
import type { ChildRelationType, Gender, Person } from '../types/family'

export interface ChildOrderItem {
  person: Person
  index: number
  isFirst: boolean
  isLast: boolean
  relationType?: ChildRelationType
}

export interface ParentFamilyItem {
  familyId: string
  parents: Person[]
  relationType: ChildRelationType
  isPrimary: boolean
}

const props = defineProps<{
  spouse: Person | null
  extraSpouses?: Person[]
  parents: Person[]
  parentFamilies?: ParentFamilyItem[]
  children: Person[]
  childItems: ChildOrderItem[]
  canAddSpouse: boolean
  hasCompleteParents: boolean
  parentActionLabel: string
  allPeople?: Person[]
  currentPersonId?: string
}>()

const emit = defineEmits<{
  (e: 'select-person', id: string): void
  (e: 'add-spouse'): void
  (e: 'add-remarriage-spouse'): void
  (e: 'link-existing-spouse', p: { spousePersonId: string; remarried?: boolean }): void
  (e: 'add-child', g: Gender): void
  (e: 'add-children-batch', rawInput: string): void
  (e: 'add-parents'): void
  (e: 'reparent-person', targetParentPersonId: string): void
  (e: 'remove-spouse'): void
  (e: 'remove-parents'): void
  (e: 'move-child', p: { childId: string; direction: -1 | 1 }): void
  (e: 'set-child-relation', p: { childId: string; relationType: ChildRelationType }): void
  (e: 'set-primary-parent-family', familyId: string): void
}>()

type InlineToolMode = 'none' | 'batch-children' | 'link-spouse' | 'reparent'
const activeTool = ref<InlineToolMode>('none')
const batchChildrenInput = ref('')
const candidateQuery = ref('')
const selectedCandidateId = ref('')
const linkAsRemarried = ref(false)

watch(
  () => props.currentPersonId,
  () => {
    activeTool.value = 'none'
    batchChildrenInput.value = ''
    candidateQuery.value = ''
    selectedCandidateId.value = ''
    linkAsRemarried.value = false
  },
)

const candidatePeople = computed(() => {
  const list = (props.allPeople ?? []).filter(p => p.id !== props.currentPersonId)
  const q = candidateQuery.value.trim().toLowerCase()
  if (!q) return list.slice(0, 60)
  return list.filter(p => p.name.toLowerCase().includes(q) || (p.note ?? '').toLowerCase().includes(q)).slice(0, 60)
})

const candidateOptions = computed(() =>
  candidatePeople.value.map(cand => ({
    value: cand.id,
    label: `${cand.name}${cand.birth ? `（${cand.birth}）` : ''}`,
  })),
)

function toggleTool(mode: InlineToolMode) {
  activeTool.value = activeTool.value === mode ? 'none' : mode
  candidateQuery.value = ''
  selectedCandidateId.value = ''
  linkAsRemarried.value = Boolean(props.spouse)
}

function submitBatchChildren() {
  const text = batchChildrenInput.value.trim()
  if (!text) return
  emit('add-children-batch', text)
  batchChildrenInput.value = ''
  activeTool.value = 'none'
}

function submitLinkSpouse() {
  if (!selectedCandidateId.value) return
  emit('link-existing-spouse', {
    spousePersonId: selectedCandidateId.value,
    remarried: Boolean(props.spouse) || linkAsRemarried.value,
  })
  activeTool.value = 'none'
  selectedCandidateId.value = ''
}

function submitReparent() {
  if (!selectedCandidateId.value) return
  emit('reparent-person', selectedCandidateId.value)
  activeTool.value = 'none'
  selectedCandidateId.value = ''
}

const CHILD_RELATION_CYCLE: ChildRelationType[] = ['biological', 'adoptive', 'foster', 'co_heir']
const CHILD_RELATION_LABELS: Record<ChildRelationType, string> = {
  biological: '亲生',
  adoptive: '嗣',
  foster: '养',
  co_heir: '祧',
}

function cycleChildRelation(childId: string, current?: ChildRelationType) {
  const idx = CHILD_RELATION_CYCLE.indexOf(current ?? 'biological')
  const next = CHILD_RELATION_CYCLE[(idx + 1) % CHILD_RELATION_CYCLE.length]
  emit('set-child-relation', { childId, relationType: next })
}

function childRelationLabel(relationType?: ChildRelationType): string {
  return CHILD_RELATION_LABELS[relationType ?? 'biological']
}

const {
  draggingChildId,
  dragOverChildId,
  handleDragStart: handleChildDragStart,
  handleDragOver: handleChildDragOver,
  handleDragLeave: handleChildDragLeave,
  handleDrop: handleChildDrop,
  handleDragEnd: handleChildDragEnd,
} = useChildDragAndDrop(
  () => props.childItems,
  payload => emit('move-child', payload),
)

function avatarToneClass(g: Gender): string {
  if (g === 'female') return 'bg-[var(--color-female-muted)] text-[var(--color-female)]'
  if (g === 'male') return 'bg-[var(--color-male-muted)] text-[var(--color-male)]'
  return 'bg-muted text-muted-foreground'
}
</script>

<template>
  <!-- Spouses -->
  <div class="flex items-start gap-3 py-1.5">
    <span class="w-9 shrink-0 pt-1.5 text-xs font-medium text-muted-foreground">配偶</span>
    <div class="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
      <template v-if="spouse">
        <button
          type="button"
          class="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-card pl-1.5 pr-2.5 text-xs font-medium text-foreground transition-colors hover:border-foreground/30 hover:bg-accent"
          @click="$emit('select-person', spouse.id)"
        >
          <span
            class="flex size-4.5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold"
            :class="avatarToneClass(spouse.gender)"
          >
            {{ spouse.name.charAt(0) }}
          </span>
          <span class="max-w-20 truncate">{{ spouse.name }}</span>
        </button>

        <button
          v-for="extra in extraSpouses ?? []"
          :key="extra.id"
          type="button"
          class="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-card pl-1.5 pr-2 text-xs font-medium text-foreground transition-colors hover:border-foreground/30 hover:bg-accent"
          @click="$emit('select-person', extra.id)"
        >
          <span
            class="flex size-4.5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold"
            :class="avatarToneClass(extra.gender)"
          >
            {{ extra.name.charAt(0) }}
          </span>
          <span class="max-w-20 truncate">{{ extra.name }}</span>
          <span class="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">再婚</span>
        </button>

        <button
          type="button"
          class="inline-flex h-7 cursor-pointer items-center rounded-md border-0 bg-transparent px-2 text-xs font-medium text-foreground transition-colors hover:bg-accent"
          title="添加再婚/继室配偶"
          @click="$emit('add-remarriage-spouse')"
        >
          + 再婚
        </button>
        <button
          v-if="allPeople && allPeople.length > 1"
          type="button"
          class="inline-flex h-7 cursor-pointer items-center rounded-md border border-border bg-card px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          @click="toggleTool('link-spouse')"
        >
          关联已有
        </button>
        <button
          type="button"
          class="inline-flex h-7 cursor-pointer items-center rounded-md border border-transparent bg-transparent px-2 text-[11px] font-medium text-destructive transition-colors hover:bg-destructive/10"
          @click="$emit('remove-spouse')"
        >
          解除关联
        </button>
      </template>

      <template v-else-if="canAddSpouse">
        <button
          type="button"
          class="inline-flex h-7 cursor-pointer items-center rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
          @click="$emit('add-spouse')"
        >
          + 添加配偶
        </button>
        <button
          v-if="allPeople && allPeople.length > 1"
          type="button"
          class="inline-flex h-7 cursor-pointer items-center rounded-md border border-border bg-card px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          @click="toggleTool('link-spouse')"
        >
          关联已有
        </button>
      </template>
      <span v-else class="py-1 text-xs text-muted-foreground">—</span>

      <div
        v-if="activeTool === 'link-spouse'"
        class="mt-1.5 flex basis-full flex-col gap-2 rounded-lg border border-border bg-muted/30 p-3"
      >
        <input
          v-model="candidateQuery"
          data-plain
          type="text"
          class="h-8 w-full rounded-md border border-input bg-card px-2.5 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/15"
          placeholder="搜索已有族人姓名..."
        />
        <AppSelect
          v-model="selectedCandidateId"
          class="w-full"
          aria-label="选择配偶"
          placeholder="选择配偶..."
          :options="[{ value: '', label: '选择配偶...' }, ...candidateOptions]"
        />
        <div class="flex justify-end gap-2">
          <BaseButton size="sm" variant="secondary" @click="activeTool = 'none'">取消</BaseButton>
          <BaseButton size="sm" variant="primary" :disabled="!selectedCandidateId" @click="submitLinkSpouse">
            确认关联
          </BaseButton>
        </div>
      </div>
    </div>
  </div>

  <!-- Parents -->
  <div class="flex items-start gap-3 border-t border-border/70 py-2.5">
    <span class="w-9 shrink-0 pt-1.5 text-xs font-medium text-muted-foreground">父母</span>
    <div class="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
      <template v-if="parentFamilies && parentFamilies.length > 1">
        <div v-for="pf in parentFamilies" :key="pf.familyId" class="flex w-full flex-wrap items-center gap-1.5">
          <button
            v-for="p in pf.parents"
            :key="p.id"
            type="button"
            class="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-card pl-1.5 pr-2.5 text-xs font-medium text-foreground transition-colors hover:border-foreground/30 hover:bg-accent"
            @click="$emit('select-person', p.id)"
          >
            <span
              class="flex size-4.5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold"
              :class="avatarToneClass(p.gender)"
            >
              {{ p.name.charAt(0) }}
            </span>
            <span class="max-w-20 truncate">{{ p.name }}</span>
          </button>
          <span
            v-if="pf.relationType !== 'biological'"
            class="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-foreground"
          >
            {{ childRelationLabel(pf.relationType) }}
          </span>
          <button
            type="button"
            class="inline-flex h-6 cursor-pointer items-center rounded-md border px-2 text-[11px] font-medium transition-colors disabled:cursor-default"
            :class="
              pf.isPrimary
                ? 'border-primary bg-primary/10 text-primary'
                : 'border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground'
            "
            :disabled="pf.isPrimary"
            @click="$emit('set-primary-parent-family', pf.familyId)"
          >
            {{ pf.isPrimary ? '主显示' : '设为主系' }}
          </button>
        </div>
      </template>

      <template v-else-if="parents.length">
        <button
          v-for="p in parents"
          :key="p.id"
          type="button"
          class="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-card pl-1.5 pr-2.5 text-xs font-medium text-foreground transition-colors hover:border-foreground/30 hover:bg-accent"
          @click="$emit('select-person', p.id)"
        >
          <span
            class="flex size-4.5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold"
            :class="avatarToneClass(p.gender)"
          >
            {{ p.name.charAt(0) }}
          </span>
          <span class="max-w-20 truncate">{{ p.name }}</span>
        </button>
        <button
          type="button"
          class="inline-flex h-7 cursor-pointer items-center rounded-md border border-transparent bg-transparent px-2 text-[11px] font-medium text-destructive transition-colors hover:bg-destructive/10"
          @click="$emit('remove-parents')"
        >
          解除关联
        </button>
      </template>

      <button
        v-else-if="!hasCompleteParents"
        type="button"
        class="inline-flex h-7 cursor-pointer items-center rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
        @click="$emit('add-parents')"
      >
        {{ parentActionLabel || '+ 添加父母' }}
      </button>
      <span v-else class="py-1 text-xs text-muted-foreground">—</span>

      <button
        v-if="allPeople && allPeople.length > 1"
        type="button"
        class="inline-flex h-7 cursor-pointer items-center rounded-md border border-border bg-card px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        title="将此人及其后代整体改挂到指定长辈名下"
        @click="toggleTool('reparent')"
      >
        改挂父母
      </button>

      <div
        v-if="activeTool === 'reparent'"
        class="mt-1.5 flex basis-full flex-col gap-2 rounded-lg border border-border bg-muted/30 p-3"
      >
        <input
          v-model="candidateQuery"
          data-plain
          type="text"
          class="h-8 w-full rounded-md border border-input bg-card px-2.5 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/15"
          placeholder="搜索新父母姓名..."
        />
        <AppSelect
          v-model="selectedCandidateId"
          class="w-full"
          aria-label="选择目标父母"
          placeholder="选择目标父/母..."
          :options="[{ value: '', label: '选择目标父/母...' }, ...candidateOptions]"
        />
        <div class="flex justify-end gap-2">
          <BaseButton size="sm" variant="secondary" @click="activeTool = 'none'">取消</BaseButton>
          <BaseButton size="sm" variant="primary" :disabled="!selectedCandidateId" @click="submitReparent">
            确认改挂
          </BaseButton>
        </div>
      </div>
    </div>
  </div>

  <!-- Children -->
  <div class="flex items-start gap-3 border-t border-border/70 pt-2.5 pb-1">
    <span class="w-9 shrink-0 pt-1.5 text-xs font-medium text-muted-foreground">子女</span>
    <div class="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
      <template v-if="childItems.length">
        <div v-for="c in childItems" :key="c.person.id" class="inline-flex items-center gap-1">
          <button
            type="button"
            class="inline-flex h-7 cursor-grab items-center gap-1.5 rounded-md border border-border bg-card pl-1.5 pr-2.5 text-xs font-medium text-foreground transition-colors hover:border-foreground/30 hover:bg-accent active:cursor-grabbing"
            :class="[
              dragOverChildId === c.person.id ? 'border-primary ring-2 ring-primary/30' : '',
              draggingChildId === c.person.id ? 'opacity-50' : '',
            ]"
            draggable="true"
            title="可拖拽排序"
            @dragstart="handleChildDragStart(c.person.id, $event)"
            @dragover="handleChildDragOver(c.person.id, $event)"
            @dragleave="handleChildDragLeave"
            @drop="handleChildDrop(c.person.id, $event)"
            @dragend="handleChildDragEnd"
            @click="$emit('select-person', c.person.id)"
          >
            <GripVertical class="size-3 shrink-0 text-muted-foreground" />
            <span class="text-[10px] font-medium tabular-nums text-muted-foreground">
              {{ c.index + 1 }}
            </span>
            <span
              class="flex size-4.5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold"
              :class="avatarToneClass(c.person.gender)"
            >
              {{ c.person.name.charAt(0) }}
            </span>
            <span class="max-w-20 truncate">{{ c.person.name }}</span>
          </button>
          <button
            type="button"
            class="inline-flex h-6 cursor-pointer items-center rounded-md border px-1.5 text-[10px] font-medium transition-colors"
            :class="
              c.relationType && c.relationType !== 'biological'
                ? 'border-primary/40 bg-primary/10 font-semibold text-primary'
                : 'border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground'
            "
            title="点击切换子女关系（亲生/过继嗣子/收养/兼祧）"
            @click="cycleChildRelation(c.person.id, c.relationType)"
          >
            {{ childRelationLabel(c.relationType) }}
          </button>
        </div>
      </template>

      <button
        type="button"
        class="inline-flex h-7 cursor-pointer items-center rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
        @click="$emit('add-child', 'male')"
      >
        + 添子
      </button>
      <button
        type="button"
        class="inline-flex h-7 cursor-pointer items-center rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
        @click="$emit('add-child', 'female')"
      >
        + 添女
      </button>
      <button
        type="button"
        class="inline-flex h-7 cursor-pointer items-center rounded-md border-0 bg-transparent px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        title="一次录入多位子女"
        @click="toggleTool('batch-children')"
      >
        + 批量速录
      </button>

      <div
        v-if="activeTool === 'batch-children'"
        class="mt-1.5 flex basis-full flex-col gap-2 rounded-lg border border-border bg-muted/30 p-3"
      >
        <input
          v-model="batchChildrenInput"
          data-plain
          type="text"
          class="h-8 w-full rounded-md border border-input bg-card px-2.5 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/15"
          placeholder="例：周明德、周明远、周蕙兰(女)"
          @keydown.enter.prevent="submitBatchChildren"
        />
        <div class="flex justify-end gap-2">
          <BaseButton size="sm" variant="secondary" @click="activeTool = 'none'">取消</BaseButton>
          <BaseButton size="sm" variant="primary" :disabled="!batchChildrenInput.trim()" @click="submitBatchChildren">
            批量添加
          </BaseButton>
        </div>
      </div>
    </div>
  </div>
</template>
