<script setup lang="ts">
import { Clock, Redo2, Undo2, X } from 'lucide-vue-next'

interface HistoryDisplayEntry {
  id: string
  label: string
  time: string
}

defineProps<{
  open: boolean
  canUndo: boolean
  canRedo: boolean
  historyPastCount: number
  historyFutureCount: number
  visibleHistoryEntries: HistoryDisplayEntry[]
}>()

defineEmits<{
  (event: 'close'): void
  (event: 'undo'): void
  (event: 'redo'): void
}>()
</script>

<template>
  <Transition name="float-panel">
    <section
      v-if="open"
      class="history-panel absolute left-3 top-14 z-[24] flex max-h-[calc(100%-72px)] w-[min(304px,calc(100%-24px))] flex-col overflow-hidden rounded-xl border border-border/80 bg-card/98 shadow-md backdrop-blur-md"
      @mousedown.stop
      @wheel.stop
    >
      <header class="flex shrink-0 items-center justify-between gap-2 border-b border-border/60 px-4 py-3">
        <h2 class="m-0 text-sm font-semibold text-foreground">操作历史</h2>
        <button
          class="floating-panel__close inline-flex size-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          type="button"
          aria-label="关闭"
          @click="$emit('close')"
        >
          <X class="size-4" />
        </button>
      </header>

      <div class="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-muted/30 px-4 py-2">
        <div class="flex items-center gap-3 text-xs text-muted-foreground">
          <span title="当前可撤销步数">
            可撤销
            <strong
              class="ml-0.5 font-semibold tabular-nums"
              :class="historyPastCount > 0 ? 'text-foreground' : 'text-muted-foreground'"
            >
              {{ historyPastCount }}
            </strong>
          </span>
          <span title="当前可重做步数">
            可重做
            <strong
              class="ml-0.5 font-semibold tabular-nums"
              :class="historyFutureCount > 0 ? 'text-foreground' : 'text-muted-foreground'"
            >
              {{ historyFutureCount }}
            </strong>
          </span>
        </div>

        <div class="flex items-center gap-1">
          <button
            class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md border border-border bg-card text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40"
            :disabled="!canUndo"
            type="button"
            title="撤销 (Ctrl+Z)"
            aria-label="撤销"
            @click="$emit('undo')"
          >
            <Undo2 class="size-3.5" />
          </button>
          <button
            class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md border border-border bg-card text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40"
            :disabled="!canRedo"
            type="button"
            title="重做 (Ctrl+Y)"
            aria-label="重做"
            @click="$emit('redo')"
          >
            <Redo2 class="size-3.5" />
          </button>
        </div>
      </div>

      <div v-if="visibleHistoryEntries.length" class="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2.5">
        <div class="flex flex-col">
          <article
            v-for="(entry, index) in visibleHistoryEntries"
            :key="entry.id"
            class="flex gap-2.5 rounded-lg px-2.5 py-2 transition-colors"
            :class="index === 0 ? 'bg-muted/60' : 'hover:bg-muted/40'"
          >
            <div class="flex w-3 shrink-0 flex-col items-center pt-1.5">
              <span
                class="size-1.5 shrink-0 rounded-full"
                :class="index === 0 ? 'bg-foreground' : 'bg-muted-foreground/40'"
              />
              <div
                v-if="index < visibleHistoryEntries.length - 1"
                class="mt-1.5 min-h-4 w-px flex-1 bg-border"
              />
            </div>
            <div class="min-w-0 flex-1">
              <div class="mb-0.5 flex items-center gap-1.5">
                <span class="text-[11px] tabular-nums text-muted-foreground">{{ entry.time }}</span>
                <span
                  v-if="index === 0"
                  class="rounded-full bg-foreground/10 px-1.5 py-0.5 text-[10px] font-medium leading-none text-foreground"
                >
                  最新
                </span>
              </div>
              <strong class="block text-xs font-medium leading-snug text-foreground">
                {{ entry.label }}
              </strong>
            </div>
          </article>
        </div>
      </div>

      <div v-else class="flex flex-col items-center justify-center gap-1.5 px-6 py-10 text-center">
        <Clock class="size-5 text-muted-foreground/60" />
        <p class="m-0 text-xs font-medium text-foreground">暂无操作记录</p>
        <p class="m-0 text-[11px] text-muted-foreground">在画布中修改人物或版式后将自动记录</p>
      </div>
    </section>
  </Transition>
</template>

<style scoped>
.float-panel-enter-active,
.float-panel-leave-active {
  transition:
    opacity var(--duration-fast) ease,
    transform var(--duration-fast) ease;
}

.float-panel-enter-from,
.float-panel-leave-to {
  opacity: 0;
  transform: translateY(-8px) scale(0.98);
}
</style>
