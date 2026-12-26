<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { resolveKinshipTermExtended, type Gender, type Person, type PublicationData } from '@guiyuan/core'

const props = defineProps<{
  publication: PublicationData
  personId: string | null
}>()

const emit = defineEmits<{
  update: [personId: string, patch: Partial<Person>]
  addSpouse: [personId: string]
  addChild: [personId: string]
  delete: [personId: string]
}>()

const person = computed(() => (props.personId ? props.publication.people[props.personId] ?? null : null))
const allPeople = computed(() => Object.values(props.publication.people))
const canDelete = computed(() => allPeople.value.length > 1)

const compareTargetId = ref('')
watch(
  () => props.personId,
  () => {
    compareTargetId.value = ''
  },
)

const kinshipResult = computed(() => {
  if (!props.personId || !compareTargetId.value || props.personId === compareTargetId.value) return null
  return resolveKinshipTermExtended(props.publication, props.personId, compareTargetId.value)
})

function onField(field: keyof Person, value: string | boolean) {
  if (!props.personId) return
  emit('update', props.personId, { [field]: value } as Partial<Person>)
}
</script>

<template>
  <aside class="inspector">
    <template v-if="person && personId">
      <div class="inspector-header">
        <div>
          <h3>{{ person.name || '未命名人物' }}</h3>
          <p class="muted">点击画布卡片切换编辑对象</p>
        </div>
      </div>

      <div class="quick-actions">
        <button class="btn btn-primary" type="button" @click="emit('addSpouse', personId)">+ 配偶</button>
        <button class="btn btn-primary" type="button" @click="emit('addChild', personId)">+ 子女</button>
      </div>

      <div class="form-group">
        <label>姓名</label>
        <input
          class="input"
          :value="person.name"
          placeholder="输入姓名"
          @input="onField('name', ($event.target as HTMLInputElement).value)"
        />
      </div>

      <div class="form-group">
        <label>性别</label>
        <select
          class="input"
          :value="person.gender"
          @change="onField('gender', ($event.target as HTMLSelectElement).value as Gender)"
        >
          <option value="male">男</option>
          <option value="female">女</option>
          <option value="unknown">未知</option>
        </select>
      </div>

      <div class="form-row">
        <div class="form-group">
          <label>出生年份</label>
          <input
            class="input"
            :value="person.birth || ''"
            placeholder="如 1965"
            @input="onField('birth', ($event.target as HTMLInputElement).value)"
          />
        </div>
        <div class="form-group">
          <label>逝世年份</label>
          <input
            class="input"
            :value="person.death || ''"
            placeholder="在世留空"
            @input="onField('death', ($event.target as HTMLInputElement).value)"
          />
        </div>
      </div>

      <label class="checkbox-row">
        <input
          type="checkbox"
          :checked="Boolean(person.deceased)"
          @change="onField('deceased', ($event.target as HTMLInputElement).checked)"
        />
        <span>已故</span>
      </label>

      <div class="form-group">
        <label>备注 / 生平简记</label>
        <textarea
          class="input"
          rows="3"
          :value="person.note || ''"
          placeholder="记录字号、籍贯或生平"
          @input="onField('note', ($event.target as HTMLTextAreaElement).value)"
        />
      </div>

      <div class="kinship-box">
        <label>称谓速算（TA 称呼对方）</label>
        <select v-model="compareTargetId" class="input">
          <option value="">选择另一位家庭成员…</option>
          <option v-for="other in allPeople.filter(p => p.id !== personId)" :key="other.id" :value="other.id">
            {{ other.name }}
          </option>
        </select>
        <p v-if="kinshipResult" class="kinship-result">
          <strong>{{ kinshipResult.term }}</strong>
          <span>（{{ kinshipResult.description }}）</span>
        </p>
      </div>

      <div class="danger-zone">
        <button class="btn btn-danger" type="button" :disabled="!canDelete" @click="emit('delete', personId)">
          删除该人物
        </button>
      </div>
    </template>

    <div v-else class="empty-state">
      <p>在左侧画布中点击任意人物卡片即可开始编辑。</p>
    </div>
  </aside>
</template>

<style scoped>
.inspector {
  width: 300px;
  flex-shrink: 0;
  border-left: 1px solid var(--border);
  background: var(--surface);
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  overflow-y: auto;
}

.inspector-header h3 {
  margin: 0;
  font-size: 16px;
}

.muted {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--text-muted);
}

.quick-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.form-group label,
.kinship-box label {
  font-size: 12px;
  font-weight: 500;
  color: var(--text-muted);
}

.form-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.checkbox-row {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  cursor: pointer;
}

.kinship-box {
  padding-top: 10px;
  border-top: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.kinship-result {
  margin: 4px 0 0;
  font-size: 13px;
}

.danger-zone {
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px solid var(--border);
}

.empty-state {
  margin: auto;
  text-align: center;
  color: var(--text-muted);
  font-size: 13px;
}
</style>
