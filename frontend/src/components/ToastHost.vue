<script setup lang="ts">
/**
 * ToastHost — 全局轻提示（已统一使用 shadcn-vue 语义令牌与 Lucide 图标）
 */
import { CheckCircle2, XCircle } from 'lucide-vue-next'
import { useToast } from '../composables/useToast'
import { cn } from '@/lib/utils'

const { toast } = useToast()
</script>

<template>
  <Teleport to="body">
    <Transition name="toast-fade">
      <div
        v-if="toast"
        role="status"
        aria-live="polite"
        :class="cn(
          'toast fixed top-6 left-1/2 z-[9100] flex -translate-x-1/2 items-center gap-2.5 rounded-xl border px-5 py-3 text-sm font-medium shadow-lg backdrop-blur-md pointer-events-none',
          toast.type,
          toast.type === 'success'
            ? 'border-success/30 bg-popover/95 text-success'
            : 'border-destructive/30 bg-popover/95 text-destructive',
        )"
      >
        <CheckCircle2 v-if="toast.type === 'success'" class="size-4 shrink-0" aria-hidden="true" />
        <XCircle v-else class="size-4 shrink-0" aria-hidden="true" />
        <span>{{ toast.message }}</span>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.toast-fade-enter-active,
.toast-fade-leave-active {
  transition: opacity var(--duration-slow) ease, transform var(--duration-slow) ease;
}

.toast-fade-enter-from,
.toast-fade-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(-12px);
}
</style>
