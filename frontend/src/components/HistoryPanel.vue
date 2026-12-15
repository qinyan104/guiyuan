<script setup lang="ts">
import { Redo2, Undo2, X } from 'lucide-vue-next'
import BaseEmptyState from './BaseEmptyState.vue'
import BaseTag from './BaseTag.vue'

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
      class="history-panel fixed left-4 top-[74px] z-[24] flex max-h-[calc(100vh-100px)] w-[min(304px,calc(100vw-24px))] flex-col overflow-hidden rounded-xl border border-border bg-card/95 p-4 shadow-lg backdrop-blur-md"
      @mousedown.stop
    >
      <div class="mb-3 flex shrink-0 items-center justify-between gap-2">
        <h2 class="m-0 text-sm font-semibold text-foreground">操作历史</h2>
        <button
          class="inline-flex size-7 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          type="button"
          aria-label="关闭"
          @click="$emit('close')"
        >
          <X class="size-4" />
        </button>
      </div>

      <div class="mb-3 flex shrink-0 items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 px-2.5 py-2">
        <div class="flex items-center gap-1.5">
          <span
            class="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2 py-0.5 text-[11px] text-muted-foreground"
            title="当前可撤销步数"
          >
            撤销
            <strong
              class="font-semibold tabular-nums"
              :class="historyPastCount > 0 ? 'text-foreground' : 'text-muted-foreground'"
            >
              {{ historyPastCount }}
            </strong>
          </span>
          <span
            class="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2 py-0.5 text-[11px] text-muted-foreground"
            title="当前可重做步数"
          >
            重做
            <strong
              class="font-semibold tabular-nums"
              :class="historyFutureCount > 0 ? 'text-foreground' : 'text-muted-foreground'"
            >
              {{ historyFutureCount }}
            </strong>
          </span>
        </div>

        <div class="flex items-center gap-1">
          <button
            class="inline-flex size-7 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-35"
            :disabled="!canUndo"
            type="button"
            title="撤销 (Ctrl+Z)"
            aria-label="撤销"
            @click="$emit('undo')"
          >
            <Undo2 class="size-3.5" />
          </button>
          <button
            class="inline-flex size-7 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-35"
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

      <div v-if="visibleHistoryEntries.length" class="min-h-0 flex-1 overflow-y-auto pr-1">
        <div class="flex flex-col">
          <article
            v-for="(entry, index) in visibleHistoryEntries"
            :key="entry.id"
            class="flex gap-2.5 rounded-xl px-2 py-1.5 transition-colors"
            :class="index === 0 ? 'bg-muted/60' : 'hover:bg-muted/40'"
          >
            <div class="flex w-3 shrink-0 flex-col items-center pt-1.5">
              <span
                class="size-2 shrink-0 rounded-full"
                :class="index === 0 ? 'bg-primary' : 'bg-muted-foreground/50'"
              />
              <div
                v-if="index < visibleHistoryEntries.length - 1"
                class="mt-1 min-h-4 w-px flex-1 bg-border"
              />
            </div>
            <div class="min-w-0 flex-1">
              <div class="mb-0.5 flex items-center gap-1.5">
                <span class="text-[11px] tabular-nums text-muted-foreground">{{ entry.time }}</span>
                <BaseTag v-if="index === 0" size="sm" variant="accent">最新</BaseTag>
              </div>
              <strong class="block text-xs font-medium leading-snug text-foreground">
                {{ entry.label }}
              </strong>
            </div>
          </article>
        </div>
      </div>

      <BaseEmptyState
        v-else
        size="sm"
        dashed
        icon="clock"
        title="暂无操作记录"
        description="在画布中修改或编修后将在此记录"
      />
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
