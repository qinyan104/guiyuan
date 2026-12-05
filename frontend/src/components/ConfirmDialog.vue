<script setup lang="ts">
/**
 * ConfirmDialog — 统一确认弹窗组件
 *
 * 使用：
 *   <ConfirmDialog v-model="show" title="确认删除" message="此操作不可撤销"
 *     tone="danger" confirm-label="删除" @confirm="handleDelete" />
 *
 * Props:
 *   - size: "sm" | "md" (default) | "lg"
 *   - tone: "default" | "danger" | "warning"
 *   - confirmLabel: 确认按钮文字（默认 "确认"）
 *   - cancelLabel: 取消按钮文字（默认 "取消"）
 */
import { ref, toRef, watch } from 'vue'
import AppIcon from './AppIcon.vue'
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

useFocusTrap(dialogRef, active, () => onCancel())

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
      <div v-if="modelValue" class="confirm-overlay" @click.self="onCancel">
        <div
          ref="dialogRef"
          class="confirm-dialog"
          role="dialog"
          aria-modal="true"
          :aria-label="title"
          tabindex="-1"
          :class="{
            [`tone-${tone || 'default'}`]: true,
            'dialog-sm': size === 'sm',
            'dialog-lg': size === 'lg',
          }"
        >
          <div v-if="tone === 'danger'" class="confirm-icon confirm-icon--danger">
            <AppIcon name="alert-circle" :size="28" :stroke-width="1.5" />
          </div>
          <div v-else-if="tone === 'warning'" class="confirm-icon confirm-icon--warning">
            <AppIcon name="alert-triangle" :size="28" :stroke-width="1.5" />
          </div>
          <h3 class="confirm-title">{{ title }}</h3>
          <p class="confirm-message">{{ message }}</p>
          <div class="confirm-actions">
            <button
              class="btn btn--ghost"
              data-role="cancel"
              type="button"
              @click="onCancel"
            >
              {{ cancelLabel || "取消" }}
            </button>
            <button
              class="btn"
              :class="tone === 'danger' ? 'btn--danger' : tone === 'warning' ? 'btn--secondary' : 'btn--primary'"
              data-role="confirm"
              type="button"
              @click="onConfirm"
            >
              {{ confirmLabel || "确认" }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
/* ── Overlay ── */
.confirm-overlay {
  position: fixed;
  inset: 0;
  z-index: var(--z-critical);
  background: var(--overlay-scrim);
  backdrop-filter: blur(var(--overlay-blur));
  -webkit-backdrop-filter: blur(var(--overlay-blur));
  display: flex;
  align-items: center;
  justify-content: center;
}

/* ── Dialog ── */
.confirm-dialog {
  width: 100%;
  max-width: 400px;
  background: var(--color-panel-glass-bg);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border: 1px solid var(--color-card-stroke);
  border-radius: var(--radius-2xl);
  padding: 32px;
  box-shadow: var(--shadow-whisper);
  margin: 16px;
  outline: none;
}

.confirm-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  margin: 0 auto 16px;
  position: relative;
}

.confirm-icon--danger {
  background: var(--color-error-muted);
  color: var(--color-error);
  box-shadow: 0 0 0 4px var(--color-error-muted);
}

.confirm-icon--warning {
  background: var(--color-warning-muted);
  color: var(--color-warning);
  box-shadow: 0 0 0 4px var(--color-warning-muted);
}

.confirm-title {
  margin: 0 0 12px;
  font-family: var(--font-serif);
  font-size: var(--text-title-20);
  font-weight: 600;
  color: var(--color-neutral-10);
  text-align: center;
}

.confirm-message {
  margin: 0 0 24px;
  font-size: var(--text-copy-14);
  color: var(--color-neutral-7);
  text-align: center;
  line-height: 1.6;
}

.confirm-actions {
  display: flex;
  gap: 10px;
}

.confirm-actions > * {
  flex: 1;
  justify-content: center;
}

/* ── Tone variants ── */
.tone-danger .confirm-title {
  color: var(--color-error);
}

.tone-warning .confirm-title {
  color: var(--color-warning);
}

/* ── Size variants ── */
.dialog-sm {
  max-width: 320px;
  padding: 24px;
}

.dialog-lg {
  max-width: 520px;
  padding: 40px;
}

/* ── Transition ── */
.confirm-dialog-enter-active {
  transition: opacity var(--duration-normal) var(--ease-spring-gentle);
}

.confirm-dialog-enter-active .confirm-dialog {
  transition: transform var(--duration-normal) var(--ease-spring-gentle),
              opacity var(--duration-normal) var(--ease-spring-gentle);
}

.confirm-dialog-leave-active {
  transition: opacity var(--duration-fast) var(--ease-breath);
}

.confirm-dialog-leave-active .confirm-dialog {
  transition: transform var(--duration-fast) var(--ease-breath),
              opacity var(--duration-fast) var(--ease-breath);
}

.confirm-dialog-enter-from { opacity: 0; }
.confirm-dialog-enter-from .confirm-dialog { opacity: 0; transform: translateY(16px) scale(0.94); }
.confirm-dialog-leave-to { opacity: 0; }
.confirm-dialog-leave-to .confirm-dialog { opacity: 0; transform: translateY(8px) scale(0.98); }

@media (prefers-reduced-motion: reduce) {
  .confirm-dialog-enter-active,
  .confirm-dialog-leave-active,
  .confirm-dialog-enter-active .confirm-dialog,
  .confirm-dialog-leave-active .confirm-dialog {
    transition: none;
  }
}
</style>
