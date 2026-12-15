<script setup lang="ts">
/**
 * ConfirmDialog — 统一确认弹窗组件（标准 shadcn AlertDialog 风格）
 */
import { computed, onUnmounted, ref, toRef, watch } from 'vue'
import { Button, type ButtonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useFocusTrap } from '../composables/useFocusTrap'

const props = defineProps<{
  modelValue: boolean
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'danger' | 'warning' | 'default'
  size?: 'sm' | 'md' | 'lg'
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  confirm: []
  cancel: []
}>()

const dialogRef = ref<HTMLElement | null>(null)
const active = toRef(props, 'modelValue')
let previousBodyOverflow: string | null = null

useFocusTrap(dialogRef, active, () => onCancel())

const sizeClass = computed(() => {
  if (props.size === 'sm') return 'dialog-sm max-w-[360px] p-5'
  if (props.size === 'lg') return 'dialog-lg max-w-[520px] p-6'
  return 'max-w-[440px] p-6'
})

const confirmVariant = computed<ButtonVariants['variant']>(() => {
  if (props.tone === 'danger') return 'destructive'
  return 'default'
})

function lockBodyScroll() {
  if (previousBodyOverflow === null) {
    previousBodyOverflow = document.body.style.overflow
  }
  document.body.style.overflow = 'hidden'
}

function restoreBodyScroll() {
  if (previousBodyOverflow !== null) {
    document.body.style.overflow = previousBodyOverflow
    previousBodyOverflow = null
  }
}

function onConfirm() {
  emit('confirm')
  emit('update:modelValue', false)
}

function onCancel() {
  emit('cancel')
  emit('update:modelValue', false)
}

watch(
  () => props.modelValue,
  visible => {
    if (visible) lockBodyScroll()
    else restoreBodyScroll()
  },
  { immediate: true },
)

onUnmounted(() => {
  restoreBodyScroll()
})
</script>

<template>
  <Teleport to="body">
    <Transition name="confirm-dialog">
      <div
        v-if="modelValue"
        data-slot="dialog-overlay"
        class="confirm-overlay fixed inset-0 z-[9000] flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
        @click.self="onCancel"
      >
        <div
          ref="dialogRef"
          data-slot="dialog-content"
          role="alertdialog"
          aria-modal="true"
          :aria-label="title"
          tabindex="-1"
          :class="cn(
            'confirm-dialog w-full rounded-xl border border-border bg-popover text-popover-foreground shadow-lg outline-none',
            `tone-${tone || 'default'}`,
            sizeClass,
          )"
        >
          <div class="space-y-2">
            <h3
              data-slot="dialog-title"
              class="confirm-title m-0 text-base font-semibold leading-snug tracking-tight text-foreground"
            >
              {{ title }}
            </h3>

            <p
              v-if="message"
              data-slot="dialog-description"
              class="confirm-message m-0 text-sm leading-relaxed text-muted-foreground"
            >
              {{ message }}
            </p>
          </div>

          <div class="confirm-actions mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-role="cancel"
              class="h-9 px-4"
              @click="onCancel"
            >
              {{ cancelLabel || '取消' }}
            </Button>
            <Button
              type="button"
              :variant="confirmVariant"
              size="sm"
              data-role="confirm"
              class="h-9 px-4"
              @click="onConfirm"
            >
              {{ confirmLabel || '确认' }}
            </Button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.confirm-dialog-enter-active {
  transition: opacity var(--duration-normal) var(--ease-breath);
}

.confirm-dialog-enter-active .confirm-dialog {
  transition:
    transform var(--duration-normal) var(--ease-breath),
    opacity var(--duration-normal) var(--ease-breath);
}

.confirm-dialog-leave-active {
  transition: opacity var(--duration-fast) var(--ease-breath);
}

.confirm-dialog-leave-active .confirm-dialog {
  transition:
    transform var(--duration-fast) var(--ease-breath),
    opacity var(--duration-fast) var(--ease-breath);
}

.confirm-dialog-enter-from,
.confirm-dialog-leave-to {
  opacity: 0;
}

.confirm-dialog-enter-from .confirm-dialog {
  opacity: 0;
  transform: translateY(8px) scale(0.97);
}

.confirm-dialog-leave-to .confirm-dialog {
  opacity: 0;
  transform: translateY(4px) scale(0.98);
}

@media (prefers-reduced-motion: reduce) {
  .confirm-dialog-enter-active,
  .confirm-dialog-leave-active,
  .confirm-dialog-enter-active .confirm-dialog,
  .confirm-dialog-leave-active .confirm-dialog {
    transition: none;
  }
}
</style>
