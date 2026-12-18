<script setup lang="ts">
/**
 * ToastHost — 全局轻提示（极简悬浮 Toast，与 FeedbackStrip 视觉统一）
 */
import { AlertCircle, CheckCircle2 } from 'lucide-vue-next'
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
          'toast pointer-events-none fixed top-4 left-1/2 z-[9100] flex -translate-x-1/2 items-center gap-2 rounded-xl border bg-card/95 px-3.5 py-2 text-xs font-medium text-foreground shadow-lg backdrop-blur-md',
          toast.type,
          toast.type === 'success' ? 'border-border' : 'border-destructive/35',
        )"
      >
        <CheckCircle2 v-if="toast.type === 'success'" class="size-4 shrink-0 text-success" aria-hidden="true" />
        <AlertCircle v-else class="size-4 shrink-0 text-destructive" aria-hidden="true" />
        <span>{{ toast.message }}</span>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.toast-fade-enter-active,
.toast-fade-leave-active {
  transition:
    opacity var(--duration-fast) ease,
    transform var(--duration-fast) ease;
}

.toast-fade-enter-from,
.toast-fade-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(-8px);
}
</style>
