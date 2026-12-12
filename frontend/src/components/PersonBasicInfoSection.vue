<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue'
import AppSelect from './AppSelect.vue'
import { type Gender, type Person, PUBLICATION_CONTEXT_KEY } from '../types/family'
import { parseYear, resolvePersonYear } from '../lib/dateUtils'
import { textLooksLunar } from '../lib/chineseCalendar'
import { buildDateHint } from '../lib/personDateHint'

type BasicEditableField = 'birth' | 'death' | 'birthYear' | 'deathYear' | 'birthCalendar' | 'deathCalendar' | 'age'

const props = defineProps<{
  person: Person
}>()

const emit = defineEmits<{
  (e: 'update-person-field', p: { field: BasicEditableField; value: string | number | undefined }): void
  (e: 'update-person-gender', g: Gender): void
}>()

const publicationContext = inject(PUBLICATION_CONTEXT_KEY, null)
const autoAge = ref<string>('')

const genderOptions = [
  { value: 'male', label: '男' },
  { value: 'female', label: '女' },
  { value: 'unknown', label: '未知' },
]

const birthDateHint = computed(() =>
  buildDateHint(props.person.birth, props.person.birthYear, props.person.birthCalendar),
)
const deathDateHint = computed(() =>
  buildDateHint(props.person.death, props.person.deathYear, props.person.deathCalendar),
)

function updateField(field: 'age', event: Event) {
  const target = event.target as HTMLInputElement
  emit('update-person-field', { field, value: target.value })
}

function updateDateTextField(field: 'birth' | 'death', event: Event) {
  const value = (event.target as HTMLInputElement).value
  emit('update-person-field', { field, value })
  const yearField = field === 'birth' ? 'birthYear' : 'deathYear'
  const calendarField = field === 'birth' ? 'birthCalendar' : 'deathCalendar'
  const trimmed = value.trim()
  if (!trimmed) {
    emit('update-person-field', { field: yearField, value: undefined })
    emit('update-person-field', { field: calendarField, value: undefined })
    return
  }
  const parsed = parseYear(trimmed)
  if (parsed !== null) {
    emit('update-person-field', { field: yearField, value: parsed })
  }
  if (textLooksLunar(trimmed)) {
    emit('update-person-field', { field: calendarField, value: 'lunar' })
  }
}

function toggleDateCalendar(field: 'birthCalendar' | 'deathCalendar', current: 'solar' | 'lunar') {
  emit('update-person-field', { field, value: current === 'solar' ? 'lunar' : 'solar' })
}

function updatePersonGender(genderVal: string) {
  emit('update-person-gender', genderVal as Gender)
}

watch(
  [() => props.person.birth, () => props.person.death, () => props.person.birthYear, () => props.person.deathYear],
  ([b, d, byInput, dyInput]) => {
    const by = resolvePersonYear(byInput, b)
    if (!by) {
      autoAge.value = ''
      return
    }
    const dy = resolvePersonYear(dyInput, d)
    if (dy && dy > by && dy - by < 150) {
      autoAge.value = String(dy - by)
      if (!publicationContext?.isApplyingServerPerson?.value) {
        emit('update-person-field', { field: 'age', value: String(dy - by) })
      }
    } else if (!d && dy === null) {
      autoAge.value = String(new Date().getFullYear() - by)
    } else {
      autoAge.value = ''
    }
  },
  { immediate: true },
)
</script>

<template>
  <div class="ped-row">
    <label class="ped-field">
      <span class="ped-field-label">生年</span>
      <input
        :value="person.birth"
        type="text"
        class="ped-inp"
        placeholder="例：1934-05-12 或 民国二十三年"
        @input="updateDateTextField('birth', $event)"
      />
      <span v-if="birthDateHint" class="ped-date-hint">
        <span>{{ birthDateHint.text }}</span>
        <button
          v-if="birthDateHint.showToggle"
          type="button"
          class="ped-date-cal-pill"
          title="点击切换输入按公历或农历解读"
          @click="toggleDateCalendar('birthCalendar', birthDateHint.calendar)"
        >
          {{ birthDateHint.calendar === 'lunar' ? '按农历' : '按公历' }}
        </button>
      </span>
    </label>
    <label class="ped-field">
      <span class="ped-field-label">卒年</span>
      <input
        :value="person.death"
        type="text"
        class="ped-inp"
        placeholder="健在留空"
        @input="updateDateTextField('death', $event)"
      />
      <span v-if="deathDateHint" class="ped-date-hint">
        <span>{{ deathDateHint.text }}</span>
        <button
          v-if="deathDateHint.showToggle"
          type="button"
          class="ped-date-cal-pill"
          title="点击切换输入按公历或农历解读"
          @click="toggleDateCalendar('deathCalendar', deathDateHint.calendar)"
        >
          {{ deathDateHint.calendar === 'lunar' ? '按农历' : '按公历' }}
        </button>
      </span>
    </label>
  </div>
  <div class="ped-row">
    <label class="ped-field">
      <span class="ped-field-label">性别</span>
      <AppSelect
        :modelValue="person.gender"
        :options="genderOptions"
        placeholder="选择性别"
        @update:model-value="updatePersonGender"
      />
    </label>
    <label class="ped-field">
      <span class="ped-field-label">{{ person.death ? '享年' : '年龄' }}</span>
      <input
        :value="person.age"
        type="text"
        class="ped-inp"
        :placeholder="autoAge || '自动推算'"
        @input="updateField('age', $event)"
      />
    </label>
  </div>
</template>

<style scoped>
.ped-row {
  display: flex;
  gap: 14px;
}

.ped-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
  min-width: 0;
}

.ped-field-label {
  font-size: 11.5px;
  color: var(--color-neutral-7);
  font-weight: 500;
}

.ped-inp {
  width: 100%;
  padding: 8px 12px;
  border-radius: var(--radius-md);
  background: var(--color-panel-bg);
  border: 1px solid var(--color-card-stroke);
  font-size: 13.5px;
  color: var(--color-neutral-10);
  box-sizing: border-box;
  outline: none !important;
  box-shadow: none !important;
  transition: border-color var(--duration-fast) var(--ease-breath);
}

.ped-inp:focus,
.ped-inp:focus-visible {
  outline: none !important;
  border-color: var(--color-accent);
  box-shadow: none !important;
}

.ped-inp::placeholder {
  color: var(--color-neutral-5);
}

.ped-date-hint {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 11px;
  color: var(--color-neutral-6);
  line-height: 1.3;
  margin-top: 2px;
}

.ped-date-cal-pill {
  border: 1px solid var(--color-card-stroke);
  background: var(--color-panel-bg);
  color: var(--color-neutral-8);
  border-radius: 999px;
  padding: 1px 8px;
  font-size: 10.5px;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
}

.ped-date-cal-pill:hover {
  border-color: var(--color-accent);
  color: var(--color-accent);
}
</style>
