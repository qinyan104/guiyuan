<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useChildDragAndDrop } from '../composables/useChildDragAndDrop'
import AppSelect from './AppSelect.vue'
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

function getGenderClass(g: Gender) {
  return g === 'male' ? 'is-male' : g === 'female' ? 'is-female' : 'is-unknown'
}
</script>

<template>
  <!-- Spouses -->
  <div class="ped-rel-row">
    <span class="ped-rel-label">配偶</span>
    <div class="ped-rel-body">
      <template v-if="spouse">
        <button class="ped-person-chip" :class="getGenderClass(spouse.gender)" @click="$emit('select-person', spouse.id)">
          <span class="ped-person-avatar-circle">{{ spouse.name.charAt(0) }}</span>
          <span class="ped-person-name">{{ spouse.name }}</span>
        </button>
        <button
          v-for="extra in extraSpouses ?? []"
          :key="extra.id"
          class="ped-person-chip"
          :class="getGenderClass(extra.gender)"
          @click="$emit('select-person', extra.id)"
        >
          <span class="ped-person-avatar-circle">{{ extra.name.charAt(0) }}</span>
          <span class="ped-person-name">{{ extra.name }}</span>
          <span class="ped-rel-tag">再婚</span>
        </button>
        <button class="ped-add-btn" title="添加再婚/继室配偶" @click="$emit('add-remarriage-spouse')">+ 再婚</button>
        <button v-if="allPeople && allPeople.length > 1" type="button" class="ped-aux-btn" @click="toggleTool('link-spouse')">
          关联已有
        </button>
        <button class="ped-aux-btn ped-aux-btn--danger" @click="$emit('remove-spouse')">解除关联</button>
      </template>
      <template v-else-if="canAddSpouse">
        <button class="ped-add-btn" @click="$emit('add-spouse')">+ 添加配偶</button>
        <button v-if="allPeople && allPeople.length > 1" type="button" class="ped-aux-btn" @click="toggleTool('link-spouse')">
          关联已有
        </button>
      </template>
      <span v-else class="ped-nil">—</span>

      <div v-if="activeTool === 'link-spouse'" class="ped-inline-box">
        <input
          v-model="candidateQuery"
          type="text"
          class="ped-inline-input"
          placeholder="搜索已有族人姓名..."
        />
        <AppSelect
          v-model="selectedCandidateId"
          class="ped-inline-select"
          aria-label="选择配偶"
          placeholder="选择配偶..."
          :options="[{ value: '', label: '选择配偶...' }, ...candidateOptions]"
        />
        <div class="ped-inline-actions">
          <button type="button" class="ped-aux-btn ped-aux-btn--primary" :disabled="!selectedCandidateId" @click="submitLinkSpouse">
            确认关联
          </button>
          <button type="button" class="ped-aux-btn" @click="activeTool = 'none'">取消</button>
        </div>
      </div>
    </div>
  </div>

  <!-- Parents -->
  <div class="ped-rel-row">
    <span class="ped-rel-label">父母</span>
    <div class="ped-rel-body">
      <template v-if="parentFamilies && parentFamilies.length > 1">
        <div v-for="pf in parentFamilies" :key="pf.familyId" class="ped-multi-parent-row">
          <button v-for="p in pf.parents" :key="p.id" class="ped-person-chip" :class="getGenderClass(p.gender)" @click="$emit('select-person', p.id)">
            <span class="ped-person-avatar-circle">{{ p.name.charAt(0) }}</span>
            <span class="ped-person-name">{{ p.name }}</span>
          </button>
          <span v-if="pf.relationType !== 'biological'" class="ped-rel-tag">{{ childRelationLabel(pf.relationType) }}</span>
          <button
            class="ped-aux-btn"
            :class="{ 'ped-aux-btn--active': pf.isPrimary }"
            :disabled="pf.isPrimary"
            @click="$emit('set-primary-parent-family', pf.familyId)"
          >
            {{ pf.isPrimary ? '主显示' : '设为主系' }}
          </button>
        </div>
      </template>
      <template v-else-if="parents.length">
        <button v-for="p in parents" :key="p.id" class="ped-person-chip" :class="getGenderClass(p.gender)" @click="$emit('select-person', p.id)">
          <span class="ped-person-avatar-circle">{{ p.name.charAt(0) }}</span>
          <span class="ped-person-name">{{ p.name }}</span>
        </button>
        <button class="ped-aux-btn ped-aux-btn--danger" @click="$emit('remove-parents')">解除关联</button>
      </template>
      <button v-else-if="!hasCompleteParents" class="ped-add-btn" @click="$emit('add-parents')">
        {{ parentActionLabel || '+ 添加父母' }}
      </button>
      <span v-else class="ped-nil">—</span>
      <button v-if="allPeople && allPeople.length > 1" type="button" class="ped-aux-btn" title="将此人及其后代整体改挂到指定长辈名下" @click="toggleTool('reparent')">
        改挂父母
      </button>

      <div v-if="activeTool === 'reparent'" class="ped-inline-box">
        <input
          v-model="candidateQuery"
          type="text"
          class="ped-inline-input"
          placeholder="搜索新父母姓名..."
        />
        <AppSelect
          v-model="selectedCandidateId"
          class="ped-inline-select"
          aria-label="选择目标父母"
          placeholder="选择目标父/母..."
          :options="[{ value: '', label: '选择目标父/母...' }, ...candidateOptions]"
        />
        <div class="ped-inline-actions">
          <button type="button" class="ped-aux-btn ped-aux-btn--primary" :disabled="!selectedCandidateId" @click="submitReparent">
            确认改挂
          </button>
          <button type="button" class="ped-aux-btn" @click="activeTool = 'none'">取消</button>
        </div>
      </div>
    </div>
  </div>

  <!-- Children -->
  <div class="ped-rel-row">
    <span class="ped-rel-label">子女</span>
    <div class="ped-rel-body">
      <template v-if="childItems.length">
        <div v-for="c in childItems" :key="c.person.id" class="ped-child-chip-group">
          <button
            class="ped-person-chip ped-person-chip--drag"
            :class="[getGenderClass(c.person.gender), { 'is-drag-over': dragOverChildId === c.person.id, 'is-dragging': draggingChildId === c.person.id }]"
            draggable="true"
            title="可拖拽排序"
            @dragstart="handleChildDragStart(c.person.id, $event)"
            @dragover="handleChildDragOver(c.person.id, $event)"
            @dragleave="handleChildDragLeave"
            @drop="handleChildDrop(c.person.id, $event)"
            @dragend="handleChildDragEnd"
            @click="$emit('select-person', c.person.id)"
          >
            <span class="ped-drag-handle" title="拖拽排序">
              <svg width="9" height="12" viewBox="0 0 10 14" fill="currentColor">
                <circle cx="3" cy="3" r="1.2" />
                <circle cx="7" cy="3" r="1.2" />
                <circle cx="3" cy="7" r="1.2" />
                <circle cx="7" cy="7" r="1.2" />
                <circle cx="3" cy="11" r="1.2" />
                <circle cx="7" cy="11" r="1.2" />
              </svg>
            </span>
            <span class="ped-person-index-badge">{{ c.index + 1 }}</span>
            <span class="ped-person-avatar-circle">{{ c.person.name.charAt(0) }}</span>
            <span class="ped-person-name">{{ c.person.name }}</span>
          </button>
          <button
            type="button"
            class="ped-rel-cycle-btn"
            :class="{ 'is-non-bio': c.relationType && c.relationType !== 'biological' }"
            title="点击切换子女关系（亲生/过继嗣子/收养/兼祧）"
            @click="cycleChildRelation(c.person.id, c.relationType)"
          >
            {{ childRelationLabel(c.relationType) }}
          </button>
        </div>
      </template>
      <button class="ped-add-btn" @click="$emit('add-child', 'male')">+ 添子</button>
      <button class="ped-add-btn" @click="$emit('add-child', 'female')">+ 添女</button>
      <button type="button" class="ped-add-btn" title="一次录入多位子女" @click="toggleTool('batch-children')">+ 批量速录</button>

      <div v-if="activeTool === 'batch-children'" class="ped-inline-box">
        <input
          v-model="batchChildrenInput"
          type="text"
          class="ped-inline-input"
          placeholder="例：周明德、周明远、周蕙兰(女)"
          @keydown.enter.prevent="submitBatchChildren"
        />
        <div class="ped-inline-actions">
          <button type="button" class="ped-aux-btn ped-aux-btn--primary" :disabled="!batchChildrenInput.trim()" @click="submitBatchChildren">
            批量添加
          </button>
          <button type="button" class="ped-aux-btn" @click="activeTool = 'none'">取消</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* ── Rel Rows ── */
.ped-rel-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 4px 0;
}

.ped-rel-row + .ped-rel-row {
  border-top: 1px dashed var(--color-card-stroke);
  padding-top: 10px;
}

.ped-rel-label {
  width: 36px;
  flex-shrink: 0;
  font-size: var(--text-copy-13);
  font-weight: 600;
  color: var(--color-neutral-9);
  padding-top: 4px;
}

.ped-rel-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.ped-add-btn {
  font-size: var(--text-label-12);
  color: var(--color-accent);
  border: none;
  background: transparent;
  cursor: pointer;
  font-family: inherit;
  padding: 4px 8px;
  border-radius: var(--radius-sm);
  transition: all var(--duration-fast);
}

.ped-add-btn:hover {
  background: var(--color-accent-muted);
}

.ped-nil {
  font-size: var(--text-label-12);
  color: var(--color-neutral-5);
  padding: 4px 0;
}

.ped-aux-btn {
  font-size: 11px;
  padding: 4px 8px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-card-stroke);
  background: var(--color-panel-bg);
  color: var(--color-neutral-7);
  cursor: pointer;
  white-space: nowrap;
  transition: all var(--duration-fast);
}

.ped-aux-btn:hover {
  border-color: var(--color-neutral-5);
  background: var(--color-neutral-3);
  color: var(--color-neutral-10);
}

.ped-aux-btn--danger {
  color: var(--color-error);
}

.ped-aux-btn--danger:hover {
  background: var(--color-error-muted);
  border-color: var(--color-error-muted);
}

/* ── Person Chips ── */
.ped-person-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px 4px 6px;
  border-radius: var(--radius-md);
  border: 1px solid var(--color-card-stroke);
  background: var(--color-panel-bg);
  cursor: pointer;
  font-family: inherit;
  font-size: 12.5px;
  color: var(--color-neutral-10);
  transition: all var(--duration-fast);
}

.ped-person-chip:hover {
  border-color: var(--color-accent);
  background: var(--color-accent-muted);
}

.ped-person-chip--drag {
  cursor: grab;
}

.ped-person-chip--drag:active {
  cursor: grabbing;
}

.ped-drag-handle {
  display: inline-flex;
  align-items: center;
  color: var(--color-neutral-4);
  margin-right: -2px;
  cursor: grab;
}

.ped-person-chip--drag:hover .ped-drag-handle {
  color: var(--color-neutral-6);
}

.ped-person-avatar-circle {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--color-neutral-3);
  font-size: 10.5px;
  font-weight: 600;
  color: var(--color-neutral-7);
  flex-shrink: 0;
}

.ped-person-index-badge {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--color-neutral-3);
  font-size: 9.5px;
  font-weight: 700;
  color: var(--color-neutral-6);
  flex-shrink: 0;
}

.ped-person-name {
  font-weight: 500;
  max-width: 80px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.is-drag-over {
  border-color: var(--color-accent);
  box-shadow: 0 0 0 2px var(--color-accent);
}

.is-dragging {
  opacity: 0.5;
}

.ped-rel-tag {
  font-size: var(--text-caption-10);
  padding: 1px 4px;
  border-radius: var(--radius-sm);
  background: var(--color-accent-muted);
  color: var(--color-accent);
  font-weight: 600;
}

.ped-multi-parent-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  width: 100%;
}

.ped-aux-btn--active {
  border-color: var(--color-accent);
  color: var(--color-accent);
}

.ped-child-chip-group {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.ped-rel-cycle-btn {
  font-size: 10.5px;
  padding: 2px 6px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-card-stroke);
  background: var(--color-panel-bg);
  color: var(--color-neutral-6);
  cursor: pointer;
}

.ped-rel-cycle-btn.is-non-bio {
  border-color: var(--color-accent);
  background: var(--color-accent-muted);
  color: var(--color-accent);
  font-weight: 600;
}

.ped-inline-box {
  flex-basis: 100%;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-card-stroke);
  background: var(--color-neutral-1);
}

.ped-inline-input {
  width: 100%;
  padding: 6px 8px;
  font-size: var(--text-label-12);
  font-family: inherit;
  color: var(--color-neutral-10);
  background: var(--color-panel-bg);
  border: 1px solid var(--color-card-stroke);
  border-radius: var(--radius-sm);
}

.ped-inline-select {
  width: 100%;
}

.ped-inline-actions {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
}

.ped-aux-btn--primary {
  border-color: var(--color-accent);
  background: var(--color-accent);
  color: var(--color-text-on-accent);
}

.ped-aux-btn--primary:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
</style>
