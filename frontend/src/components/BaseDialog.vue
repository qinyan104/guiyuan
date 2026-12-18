<script setup lang="ts">
/**
 * 归源 · 基础弹窗（统一采用 shadcn-vue Dialog 视觉令牌与 Lucide 图标）
 *
 * 保留 Vue 原生 Teleport + useFocusTrap，确保同步挂载、焦点锁定与现有测试契约 100% 兼容。
 */
import { X } from 'lucide-vue-next'
import { onUnmounted, ref, toRef, watch } from 'vue'
import { Button } from '@/components/ui/button'
import { useFocusTrap } from '../composables/useFocusTrap'
import { cn } from '@/lib/utils'

const props = withDefaults(
  defineProps<{
    visible: boolean
    title?: string
    /** 点击遮罩层关闭 */
    closeOnOverlay?: boolean
    /** 最大宽度 */
    maxWidth?: string
    /** z-index 层级 token 名 */
    zIndex?: string
  }>(),
  {
    title: undefined,
    closeOnOverlay: true,
    maxWidth: '520px',
    zIndex: 'var(--z-modal)',
  },
)

const emit = defineEmits<{
  (event: 'update:visible', value: boolean): void
  (event: 'close'): void
}>()

const dialogRef = ref<HTMLElement | null>(null)
const visibleRef = toRef(props, 'visible')
let previousBodyOverflow: string | null = null

useFocusTrap(dialogRef, visibleRef, () => close())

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

function close() {
  emit('update:visible', false)
  emit('close')
}

function handleOverlayClick() {
  if (props.closeOnOverlay) close()
}

watch(
  () => props.visible,
  v => {
    if (v) lockBodyScroll()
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
    <Transition name="base-dialog">
      <div
        v-if="visible"
        data-slot="dialog-overlay"
        class="base-dialog-overlay fixed inset-0 flex items-center justify-center bg-black/40 p-6 backdrop-blur-[2px]"
        :style="{ zIndex }"
        @click.self="handleOverlayClick"
      >
        <div
          ref="dialogRef"
          data-slot="dialog-content"
          role="dialog"
          aria-modal="true"
          :aria-label="title || undefined"
          :style="{ maxWidth }"
          tabindex="-1"
          :class="cn(
            'base-dialog relative w-full max-h-[calc(100vh-3rem)] overflow-y-auto rounded-xl border border-border bg-popover text-popover-foreground shadow-lg outline-none',
          )"
        >
          <header
            v-if="title || $slots.header"
            data-slot="dialog-header"
            class="base-dialog__header flex items-center justify-between gap-3 px-6 pt-5"
          >
            <slot name="header">
              <h3 data-slot="dialog-title" class="base-dialog__title m-0 text-base font-semibold tracking-tight text-foreground">
                {{ title }}
              </h3>
            </slot>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              class="base-dialog__close size-7 shrink-0 rounded-sm text-muted-foreground hover:text-foreground"
              aria-label="关闭"
              @click="close"
            >
              <X class="size-4" aria-hidden="true" />
            </Button>
          </header>

          <div class="base-dialog__body px-6 pt-4 pb-6">
            <slot />
          </div>

          <footer
            v-if="$slots.footer"
            data-slot="dialog-footer"
            class="base-dialog__footer flex items-center justify-end gap-2 px-6 pb-5"
          >
            <slot name="footer" />
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.base-dialog-enter-active {
  transition: opacity var(--duration-panel) var(--ease-breath);
}

.base-dialog-enter-active .base-dialog {
  transition:
    transform var(--duration-panel) var(--ease-breath),
    opacity var(--duration-panel) var(--ease-breath);
}

.base-dialog-leave-active {
  transition: opacity var(--duration-fast) var(--ease-breath);
}

.base-dialog-leave-active .base-dialog {
  transition:
    transform var(--duration-fast) var(--ease-breath),
    opacity var(--duration-fast) var(--ease-breath);
}

.base-dialog-enter-from,
.base-dialog-leave-to {
  opacity: 0;
}

.base-dialog-enter-from .base-dialog {
  opacity: 0;
  transform: translateY(12px) scale(0.96);
}

.base-dialog-leave-to .base-dialog {
  opacity: 0;
  transform: translateY(8px) scale(0.98);
}

@media (prefers-reduced-motion: reduce) {
  .base-dialog-enter-active,
  .base-dialog-leave-active,
  .base-dialog-enter-active .base-dialog,
  .base-dialog-leave-active .base-dialog {
    transition: none;
  }
}
</style>
