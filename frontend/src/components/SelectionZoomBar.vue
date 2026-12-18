<script setup lang="ts">
import { CheckCircle2, Crosshair, GitBranch, Maximize2, Minus, Pencil, Plus } from 'lucide-vue-next'
import type { KinshipTerm } from '../lib/kinship'

const props = withDefaults(
  defineProps<{
    focusFamilyLabel: string
    zoom: number
    hasSelectedPerson: boolean
    selectedPersonName: string
    selectedPersonMeta: string
    relationshipToSelected: KinshipTerm | null
    canFocusSelectedBranch: boolean
    canEdit?: boolean
  }>(),
  {
    canEdit: true,
  },
)

defineEmits<{
  (event: 'open-editor'): void
  (event: 'reveal-selected-person'): void
  (event: 'focus-selected-branch'): void
  (event: 'adjust-zoom', delta: number): void
  (event: 'reset-canvas-view'): void
}>()
</script>

<template>
  <!-- Top-Right: Focus branch chip OR single-row selected person bar (aligned 36px height with Top-Left toolbar) -->
  <div class="pointer-events-auto absolute top-14 right-3 z-[25] flex max-w-[calc(100%-24px)] justify-end md:top-3 md:max-w-[min(640px,calc(100%-380px))]">
    <div
      v-if="!hasSelectedPerson"
      class="hidden h-9 max-w-[240px] items-center gap-2 rounded-xl border border-border/80 bg-card/95 px-3 shadow-xs backdrop-blur-md sm:inline-flex"
      :title="`当前宗支：${focusFamilyLabel}`"
    >
      <GitBranch class="size-3.5 shrink-0 text-muted-foreground" />
      <span class="shrink-0 text-xs text-muted-foreground">宗支</span>
      <span class="h-3.5 w-px shrink-0 bg-border/70" aria-hidden="true" />
      <strong class="truncate text-xs font-medium text-foreground">{{ focusFamilyLabel }}</strong>
    </div>

    <div
      v-else
      class="inline-flex h-9 max-w-full items-center gap-2 rounded-xl border border-border/80 bg-card/95 p-1 pl-3 shadow-xs backdrop-blur-md"
    >
      <div
        class="flex min-w-0 items-center gap-2"
        :title="[selectedPersonName, selectedPersonMeta, relationshipToSelected?.description].filter(Boolean).join(' · ')"
      >
        <strong class="truncate text-xs font-semibold text-foreground">{{ selectedPersonName }}</strong>
        <span
          v-if="relationshipToSelected"
          class="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground"
        >
          {{ relationshipToSelected.term }}
        </span>
        <span
          v-if="selectedPersonMeta"
          class="hidden max-w-[180px] truncate text-xs text-muted-foreground xl:inline"
        >
          {{ selectedPersonMeta }}
        </span>
      </div>

      <span class="h-4 w-px shrink-0 bg-border/70" aria-hidden="true" />

      <div class="flex shrink-0 items-center gap-1">
        <button
          :class="
            props.canEdit
              ? 'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border-0 bg-primary px-2.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90'
              : 'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted'
          "
          type="button"
          :title="props.canEdit ? undefined : '只读状态：以此建谱或获得编辑权限后可编辑人物'"
          @click="$emit('open-editor')"
        >
          <Pencil class="size-3" />
          <span>编辑</span>
        </button>
        <button
          class="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border/80 bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
          type="button"
          title="定位并居中选中人物"
          @click="$emit('reveal-selected-person')"
        >
          <Crosshair class="size-3 text-muted-foreground" />
          <span>定位</span>
        </button>
        <button
          v-if="canFocusSelectedBranch"
          class="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border/80 bg-muted/60 px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
          type="button"
          @click="$emit('focus-selected-branch')"
        >
          <CheckCircle2 class="size-3 text-muted-foreground" />
          <span>设为主支</span>
        </button>
      </div>
    </div>
  </div>

  <!-- Bottom-Right: Slim understated zoom & fit dock (36px height) -->
  <div
    class="pointer-events-auto absolute right-4 bottom-4 z-[25] inline-flex h-9 items-center gap-0.5 rounded-xl border border-border/80 bg-card/95 p-1 shadow-xs backdrop-blur-md"
    role="group"
    aria-label="画布缩放"
  >
    <button
      class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      type="button"
      title="缩小画布"
      aria-label="缩小"
      @click="$emit('adjust-zoom', -0.05)"
    >
      <Minus class="size-3.5" />
    </button>
    <span class="min-w-10 select-none px-1 text-center text-xs font-medium tabular-nums text-foreground">
      {{ Math.round(zoom * 100) }}%
    </span>
    <button
      class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      type="button"
      title="放大画布"
      aria-label="放大"
      @click="$emit('adjust-zoom', 0.05)"
    >
      <Plus class="size-3.5" />
    </button>
    <span class="mx-0.5 h-3.5 w-px bg-border" aria-hidden="true" />
    <button
      class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      type="button"
      title="全览 / 居中适应全谱"
      aria-label="全览"
      @click="$emit('reset-canvas-view')"
    >
      <Maximize2 class="size-3.5" />
    </button>
  </div>
</template>
