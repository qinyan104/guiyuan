<script setup lang="ts">
import { CheckCircle2, Crosshair, GitBranch, Minus, Pencil, Plus } from 'lucide-vue-next'
import type { KinshipTerm } from '../lib/kinship'

defineProps<{
  focusFamilyLabel: string
  zoom: number
  hasSelectedPerson: boolean
  selectedPersonName: string
  selectedPersonMeta: string
  relationshipToSelected: KinshipTerm | null
  canFocusSelectedBranch: boolean
}>()

defineEmits<{
  (event: 'open-editor'): void
  (event: 'reveal-selected-person'): void
  (event: 'focus-selected-branch'): void
  (event: 'adjust-zoom', delta: number): void
}>()
</script>

<template>
  <div
    class="pointer-events-auto fixed bottom-3 left-3 right-3 z-[25] flex flex-wrap items-center justify-start gap-2.5 lg:absolute lg:bottom-auto lg:left-auto lg:right-4 lg:top-4 lg:max-w-[min(720px,calc(100%-32px))] lg:justify-end"
  >
    <div
      v-if="!hasSelectedPerson"
      class="inline-flex min-h-10 max-w-[260px] items-center gap-2 rounded-full border border-border bg-card/95 px-3.5 py-1.5 shadow-sm backdrop-blur-md"
    >
      <GitBranch class="size-3.5 shrink-0 text-primary" />
      <span class="text-[11px] font-medium text-muted-foreground">宗支</span>
      <strong class="truncate text-xs font-semibold text-foreground">{{ focusFamilyLabel }}</strong>
    </div>

    <div
      v-if="hasSelectedPerson"
      class="flex w-full items-center justify-between gap-2 rounded-xl border border-border bg-card/95 p-1.5 pl-3 shadow-sm backdrop-blur-md lg:w-auto lg:max-w-[min(560px,calc(100vw-220px))]"
    >
      <div class="flex min-w-0 flex-col justify-center gap-0.5 lg:max-w-[300px]">
        <div class="flex min-w-0 items-baseline gap-2">
          <strong class="truncate text-xs font-semibold text-foreground">{{ selectedPersonName }}</strong>
          <span class="shrink-0 text-[11px] text-muted-foreground">{{ focusFamilyLabel }}</span>
        </div>
        <em v-if="selectedPersonMeta" class="truncate text-[11px] not-italic text-muted-foreground">
          {{ selectedPersonMeta }}
        </em>
        <div v-if="relationshipToSelected" class="mt-0.5 flex min-w-0 items-center gap-1.5">
          <span class="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
            {{ relationshipToSelected.term }}
          </span>
          <span class="truncate text-[11px] text-muted-foreground">
            {{ relationshipToSelected.description }}
          </span>
        </div>
      </div>

      <div class="flex shrink-0 items-center gap-1">
        <button
          class="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border-0 bg-primary px-3 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
          type="button"
          @click="$emit('open-editor')"
        >
          <Pencil class="size-3.5" />
          <span>编辑</span>
        </button>
        <button
          class="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
          type="button"
          @click="$emit('reveal-selected-person')"
        >
          <Crosshair class="size-3.5 text-muted-foreground" />
          <span>定位</span>
        </button>
        <button
          v-if="canFocusSelectedBranch"
          class="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-border bg-muted px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted/80"
          type="button"
          @click="$emit('focus-selected-branch')"
        >
          <CheckCircle2 class="size-3.5 text-primary" />
          <span>设为主支</span>
        </button>
      </div>
    </div>

    <div
      class="ml-auto inline-flex min-h-9 items-center gap-0.5 rounded-full border border-border bg-card/95 p-1 shadow-sm backdrop-blur-md lg:ml-0"
    >
      <button
        class="inline-flex size-7 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        type="button"
        title="缩小画布"
        aria-label="缩小"
        @click="$emit('adjust-zoom', -0.05)"
      >
        <Minus class="size-3.5" />
      </button>
      <span class="min-w-11 select-none px-1 text-center text-xs font-semibold tabular-nums text-foreground">
        {{ Math.round(zoom * 100) }}%
      </span>
      <button
        class="inline-flex size-7 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        type="button"
        title="放大画布"
        aria-label="放大"
        @click="$emit('adjust-zoom', 0.05)"
      >
        <Plus class="size-3.5" />
      </button>
    </div>
  </div>
</template>
