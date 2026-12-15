<script setup lang="ts">
/**
 * ConfirmDialog — 统一确认弹窗组件（统一采用 shadcn-vue Dialog 视觉令牌 + Button）
 */
import { computed, ref, toRef, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import BaseButton from './BaseButton.vue'
import { useFocusTrap } from '../composables/useFocusTrap'
import { cn } from '@/lib/utils'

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

useFocusTrap(dialogRef, active, () => onCancel())

const sizeClass = computed(() => {
  if (props.size === 'sm') return 'dialog-sm max-w-[320px] p-6'
  if (props.size === 'lg') return 'dialog-lg max-w-[520px] p-10'
  return 'max-w-[400px] p-8'
})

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
  v => {
    document.body.style.overflow = v ? 'hidden' : ''
  },
)
</script>

<template>
  <Teleport to="body">
    <Transition name="confirm-dialog">
      <div
        v-if="modelValue"
        data-slot="dialog-overlay"
        class="confirm-overlay fixed inset-0 z-[9000] flex items-center justify-center bg-black/35 backdrop-blur-xs"
        @click.self="onCancel"
      >
        <div
          ref="dialogRef"
          data-slot="dialog-content"
          role="dialog"
          aria-modal="true"
          :aria-label="title"
          tabindex="-1"
          :class="cn(
            'confirm-dialog m-4 w-full rounded-xl border border-border bg-popover/95 text-popover-foreground shadow-xl backdrop-blur-md outline-none',
            `tone-${tone || 'default'}`,
            sizeClass,
          )"
        >
          <div
            v-if="tone === 'danger'"
            class="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-destructive/12 text-destructive ring-4 ring-destructive/10"
          >
            <AppIcon name="alert-circle" :size="28" :stroke-width="1.5" />
          </div>
          <div
            v-else-if="tone === 'warning'"
            class="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-warning/15 text-warning ring-4 ring-warning/10"
          >
            <AppIcon name="alert-triangle" :size="28" :stroke-width="1.5" />
          </div>

          <h3
            data-slot="dialog-title"
            :class="cn(
              'confirm-title m-0 mb-2.5 text-center text-base font-semibold tracking-tight text-foreground',
              tone === 'danger' && 'text-destructive',
              tone === 'warning' && 'text-warning',
            )"
          >
            {{ title }}
          </h3>

          <p
            data-slot="dialog-description"
            class="confirm-message m-0 mb-6 text-center text-sm leading-relaxed text-muted-foreground"
          >
            {{ message }}
          </p>

          <div class="confirm-actions flex gap-2.5">
            <BaseButton
              variant="ghost"
              data-role="cancel"
              class="flex-1 justify-center"
              @click="onCancel"
            >
              {{ cancelLabel || '取消' }}
            </BaseButton>
            <BaseButton
              :variant="tone === 'danger' ? 'danger' : tone === 'warning' ? 'secondary' : 'primary'"
              data-role="confirm"
              class="flex-1 justify-center"
              @click="onConfirm"
            >
              {{ confirmLabel || '确认' }}
            </BaseButton>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.confirm-dialog-enter-active {
  transition: opacity var(--duration-normal) var(--ease-spring-gentle);
}

.confirm-dialog-enter-active .confirm-dialog {
  transition:
    transform var(--duration-normal) var(--ease-spring-gentle),
    opacity var(--duration-normal) var(--ease-spring-gentle);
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
  transform: translateY(16px) scale(0.94);
}

.confirm-dialog-leave-to .confirm-dialog {
  opacity: 0;
  transform: translateY(8px) scale(0.98);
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
