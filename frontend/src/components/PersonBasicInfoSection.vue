<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue'
import AppSelect from './AppSelect.vue'
import { type Gender, type Person, PUBLICATION_CONTEXT_KEY } from '../types/family'
import { parseYear, resolvePersonYear } from '../lib/dateUtils'
import { textLooksLunar } from '../lib/chineseCalendar'
import { buildDateHint } from '../lib/personDateHint'

type BasicEditableField =
  | 'birth'
  | 'death'
  | 'birthYear'
  | 'deathYear'
  | 'birthCalendar'
  | 'deathCalendar'
  | 'deceased'
  | 'age'

const props = defineProps<{
  person: Person
}>()

const emit = defineEmits<{
  (e: 'update-person-field', p: { field: BasicEditableField; value: string | number | boolean | undefined }): void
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
  if (field === 'death') {
    emit('update-person-field', { field: 'deceased', value: trimmed.length > 0 })
  }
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
  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
    <label class="flex min-w-0 flex-col gap-1.5">
      <span class="text-xs font-medium text-muted-foreground">生年</span>
      <input
        :value="person.birth"
        data-plain
        type="text"
        class="h-9 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground hover:border-ring/50 focus:border-ring focus:ring-2 focus:ring-ring/15"
        placeholder="例：1934-05-12 或 民国二十三年"
        @input="updateDateTextField('birth', $event)"
      />
      <span v-if="birthDateHint" class="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span>{{ birthDateHint.text }}</span>
        <button
          v-if="birthDateHint.showToggle"
          type="button"
          class="shrink-0 cursor-pointer whitespace-nowrap rounded-md border border-border bg-card px-1.5 py-0.5 text-[10px] font-medium text-foreground transition-colors hover:bg-accent"
          title="点击切换输入按公历或农历解读"
          @click="toggleDateCalendar('birthCalendar', birthDateHint.calendar)"
        >
          {{ birthDateHint.calendar === 'lunar' ? '按农历' : '按公历' }}
        </button>
      </span>
    </label>

    <label class="flex min-w-0 flex-col gap-1.5">
      <span class="text-xs font-medium text-muted-foreground">卒年</span>
      <input
        :value="person.death"
        data-plain
        type="text"
        class="h-9 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground hover:border-ring/50 focus:border-ring focus:ring-2 focus:ring-ring/15"
        placeholder="健在留空"
        @input="updateDateTextField('death', $event)"
      />
      <span v-if="deathDateHint" class="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span>{{ deathDateHint.text }}</span>
        <button
          v-if="deathDateHint.showToggle"
          type="button"
          class="shrink-0 cursor-pointer whitespace-nowrap rounded-md border border-border bg-card px-1.5 py-0.5 text-[10px] font-medium text-foreground transition-colors hover:bg-accent"
          title="点击切换输入按公历或农历解读"
          @click="toggleDateCalendar('deathCalendar', deathDateHint.calendar)"
        >
          {{ deathDateHint.calendar === 'lunar' ? '按农历' : '按公历' }}
        </button>
      </span>
    </label>
  </div>

  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
    <label class="flex min-w-0 flex-col gap-1.5">
      <span class="text-xs font-medium text-muted-foreground">性别</span>
      <AppSelect
        :modelValue="person.gender"
        :options="genderOptions"
        placeholder="选择性别"
        @update:model-value="updatePersonGender"
      />
    </label>
    <label class="flex min-w-0 flex-col gap-1.5">
      <span class="text-xs font-medium text-muted-foreground">{{ person.death ? '享年' : '年龄' }}</span>
      <input
        :value="person.age"
        data-plain
        type="text"
        class="h-9 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground hover:border-ring/50 focus:border-ring focus:ring-2 focus:ring-ring/15"
        :placeholder="autoAge || '自动推算'"
        @input="updateField('age', $event)"
      />
    </label>
  </div>
</template>
