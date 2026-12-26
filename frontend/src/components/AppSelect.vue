<script setup lang="ts">
import { Check, ChevronDown } from 'lucide-vue-next'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { cn } from '@/lib/utils'

export interface AppSelectOption {
  value: string
  label: string
  hint?: string
  disabled?: boolean
}

const props = withDefaults(
  defineProps<{
    modelValue?: string
    options?: (string | AppSelectOption)[]
    placeholder?: string
    disabled?: boolean
    variant?: 'default' | 'compact' | 'inline' | 'privacy'
    searchable?: boolean
    searchPlaceholder?: string
    ariaLabel?: string
  }>(),
  {
    modelValue: '',
    options: () => [],
    placeholder: '请选择',
    disabled: false,
    variant: 'default',
    searchable: false,
    searchPlaceholder: '搜索姓名...',
    ariaLabel: undefined,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  change: [value: string]
}>()

const isOpen = ref(false)
const container = ref<HTMLElement | null>(null)
const triggerRef = ref<HTMLElement | null>(null)
const dropdownRef = ref<HTMLElement | null>(null)
const listRef = ref<HTMLElement | null>(null)
const searchInputRef = ref<HTMLInputElement | null>(null)
const searchQuery = ref('')
const highlightIndex = ref(-1)
const dropdownStyle = ref<Record<string, string>>({})

const normalizedOptions = computed<AppSelectOption[]>(() =>
  props.options.map(opt => (typeof opt === 'string' ? { value: opt, label: opt, disabled: false } : opt)),
)

const filteredOptions = computed<AppSelectOption[]>(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!props.searchable || !q) return normalizedOptions.value
  return normalizedOptions.value.filter(opt => opt.label.toLowerCase().includes(q))
})

const selectedLabel = computed(() => {
  const opt = normalizedOptions.value.find(o => o.value === props.modelValue)
  return opt ? opt.label : ''
})

const triggerVariantClass = computed(() => {
  switch (props.variant) {
    case 'compact':
      return 'h-8 px-2.5 py-1 text-xs'
    case 'inline':
      return 'h-7 px-1.5 py-1 text-sm border-transparent bg-transparent shadow-none hover:border-border hover:bg-secondary'
    case 'privacy':
      return 'h-7 min-w-[90px] px-2 py-1 text-xs'
    default:
      return 'h-9 px-3 py-2 text-sm'
  }
})

function updatePosition() {
  if (!triggerRef.value) return
  const rect = triggerRef.value.getBoundingClientRect()
  const spaceBelow = window.innerHeight - rect.bottom
  const spaceAbove = rect.top
  const preferUp = spaceBelow < 220 && spaceAbove > spaceBelow
  const availableSpace = (preferUp ? spaceAbove : spaceBelow) - 12
  const maxHeight = Math.min(280, Math.max(120, availableSpace))
  const width = Math.max(rect.width, 180)
  const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12))

  dropdownStyle.value = {
    position: 'fixed',
    left: `${left}px`,
    width: `${width}px`,
    maxHeight: `${maxHeight}px`,
    ...(preferUp
      ? { bottom: `${window.innerHeight - rect.top + 4}px`, top: 'auto', transformOrigin: 'bottom center' }
      : { top: `${rect.bottom + 4}px`, bottom: 'auto', transformOrigin: 'top center' }),
  }
}

function scrollOptionIntoList(idx: number) {
  const listEl = listRef.value
  const opt = dropdownRef.value?.querySelectorAll('.app-select__option')[idx] as HTMLElement | undefined
  if (!listEl || !opt) return
  const optTop = opt.offsetTop
  const optBottom = optTop + opt.offsetHeight
  if (optTop < listEl.scrollTop) {
    listEl.scrollTop = optTop
  } else if (optBottom > listEl.scrollTop + listEl.clientHeight) {
    listEl.scrollTop = optBottom - listEl.clientHeight
  }
}

function toggle() {
  if (props.disabled) return
  const nextOpen = !isOpen.value
  if (nextOpen) {
    updatePosition()
    searchQuery.value = ''
    highlightIndex.value = filteredOptions.value.findIndex(o => o.value === props.modelValue)
  }
  isOpen.value = nextOpen
  if (nextOpen) {
    nextTick(() => {
      updatePosition()
      if (highlightIndex.value >= 0) scrollOptionIntoList(highlightIndex.value)
      if (props.searchable) searchInputRef.value?.focus({ preventScroll: true })
    })
  }
}

function select(opt: AppSelectOption) {
  if (opt.disabled) return
  emit('update:modelValue', opt.value)
  emit('change', opt.value)
  isOpen.value = false
}

function handleKeydown(e: KeyboardEvent) {
  if (!isOpen.value) {
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
      e.preventDefault()
      updatePosition()
      isOpen.value = true
      highlightIndex.value = 0
      nextTick(updatePosition)
    }
    return
  }
  switch (e.key) {
    case 'Escape':
      isOpen.value = false
      break
    case 'ArrowDown':
      e.preventDefault()
      highlightIndex.value = Math.min(highlightIndex.value + 1, filteredOptions.value.length - 1)
      break
    case 'ArrowUp':
      e.preventDefault()
      highlightIndex.value = Math.max(highlightIndex.value - 1, 0)
      break
    case 'Enter':
      e.preventDefault()
      if (highlightIndex.value >= 0 && highlightIndex.value < filteredOptions.value.length) {
        select(filteredOptions.value[highlightIndex.value])
      }
      break
    case 'Tab':
      isOpen.value = false
      break
  }
}

function handleDocumentClick(e: MouseEvent) {
  const target = e.target as Node
  if (container.value && !container.value.contains(target) && !dropdownRef.value?.contains(target)) {
    isOpen.value = false
  }
}

function handleScroll() {
  if (isOpen.value) updatePosition()
}

watch(highlightIndex, idx => {
  if (idx < 0 || !isOpen.value) return
  nextTick(() => {
    scrollOptionIntoList(idx)
  })
})

watch(isOpen, v => {
  if (v) {
    window.addEventListener('scroll', handleScroll, true)
    window.addEventListener('resize', handleScroll)
  } else {
    window.removeEventListener('scroll', handleScroll, true)
    window.removeEventListener('resize', handleScroll)
  }
})

onMounted(() => document.addEventListener('click', handleDocumentClick))
onUnmounted(() => {
  document.removeEventListener('click', handleDocumentClick)
  window.removeEventListener('scroll', handleScroll, true)
  window.removeEventListener('resize', handleScroll)
})
</script>

<template>
  <div
    ref="container"
    data-slot="select"
    :class="cn('app-select relative inline-block outline-none', variant, { open: isOpen, disabled: props.disabled })"
    @keydown="handleKeydown"
  >
    <button
      ref="triggerRef"
      data-slot="select-trigger"
      type="button"
      :disabled="props.disabled"
      :aria-label="props.ariaLabel"
      aria-haspopup="listbox"
      :aria-expanded="isOpen"
      :class="cn(
        'app-select__trigger flex w-full items-center justify-between gap-2 rounded-md border border-input bg-card text-left text-foreground whitespace-nowrap select-none transition-[color,box-shadow,border-color,background-color] outline-none cursor-pointer hover:border-ring/50 hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/15 disabled:cursor-not-allowed disabled:opacity-45',
        triggerVariantClass,
        isOpen && 'border-ring ring-2 ring-ring/15',
      )"
      @click="toggle"
    >
      <span
        :class="cn(
          'app-select__value flex-1 min-w-0 truncate',
          !selectedLabel && 'placeholder font-normal text-muted-foreground',
        )"
      >
        {{ selectedLabel || props.placeholder }}
      </span>
      <ChevronDown
        :class="cn('app-select__arrow size-3.5 shrink-0 text-muted-foreground transition-transform duration-150', isOpen && 'rotate-180')"
        aria-hidden="true"
      />
    </button>

    <Teleport to="body">
      <Transition name="app-select-drop">
        <div
          v-if="isOpen"
          ref="dropdownRef"
          data-slot="select-content"
          :class="cn(
            'app-select__dropdown z-[2100] flex flex-col overflow-hidden rounded-xl border border-border bg-popover/95 p-1 text-popover-foreground shadow-md backdrop-blur-md',
            variant,
          )"
          :style="dropdownStyle"
          role="listbox"
        >
          <div v-if="searchable" class="app-select__search-wrap mb-1 shrink-0 border-b border-border/70 px-1 pt-1 pb-1.5" @click.stop>
            <input
              ref="searchInputRef"
              v-model="searchQuery"
              data-slot="input"
              data-plain
              type="text"
              class="app-select__search-input h-8 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-ring"
              :placeholder="searchPlaceholder"
              @keydown="handleKeydown"
            />
          </div>
          <div ref="listRef" class="app-select__list min-h-0 flex-1 overflow-y-auto">
            <div v-if="filteredOptions.length === 0" class="app-select__empty p-3 text-center text-xs text-muted-foreground">
              无匹配项
            </div>
            <div
              v-for="(opt, i) in filteredOptions"
              :key="opt.value"
              data-slot="select-item"
              :class="cn(
                'app-select__option flex cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-sm text-foreground select-none transition-colors hover:bg-accent hover:text-accent-foreground',
                opt.value === props.modelValue && 'selected font-medium text-primary',
                i === highlightIndex && 'highlighted bg-accent text-accent-foreground',
                opt.disabled && 'disabled pointer-events-none opacity-45',
                opt.hint && 'has-hint items-start whitespace-normal py-2',
                (variant === 'compact' || variant === 'privacy') && !opt.hint && 'py-1 text-xs',
              )"
              role="option"
              :aria-selected="opt.value === props.modelValue"
              @click="select(opt)"
            >
              <span class="app-select__option-main flex min-w-0 flex-col gap-0.5">
                <span class="app-select__option-label">{{ opt.label }}</span>
                <span v-if="opt.hint" class="app-select__option-hint text-xs font-normal leading-snug text-muted-foreground">
                  {{ opt.hint }}
                </span>
              </span>
              <Check v-if="opt.value === props.modelValue" class="size-3.5 shrink-0 text-primary" aria-hidden="true" />
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style>
.app-select-drop-enter-active,
.app-select-drop-leave-active {
  transition: opacity var(--duration-fast) var(--ease-breath), transform var(--duration-fast) var(--ease-breath);
}
.app-select-drop-enter-from,
.app-select-drop-leave-to {
  opacity: 0;
}
.app-select-drop-enter-from {
  transform: translateY(-4px) scale(0.98);
}
.app-select-drop-leave-to {
  transform: translateY(-2px) scale(0.98);
}
</style>
