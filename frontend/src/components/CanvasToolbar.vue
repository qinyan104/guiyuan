<script setup lang="ts">
import { CheckCircle2, CornerUpLeft, History, LayoutPanelLeft, Maximize2, Redo2, Undo2, Users } from 'lucide-vue-next'
import { cn } from '@/lib/utils'

defineProps<{
  layoutPanelOpen: boolean
  historyOpen: boolean
  validationOpen: boolean
  canReturnToMainBranch: boolean
  canUndo: boolean
  canRedo: boolean
}>()

defineEmits<{
  (event: 'undo'): void
  (event: 'redo'): void
  (event: 'reset-canvas-view'): void
  (event: 'return-main-branch'): void
  (event: 'toggle-layout'): void
  (event: 'toggle-history'): void
  (event: 'toggle-validation'): void
  (event: 'open-kinship'): void
}>()

const btnBase =
  'tool-btn inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-muted-foreground transition-colors outline-none whitespace-nowrap hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/30 disabled:pointer-events-none disabled:opacity-40'
</script>

<template>
  <div
    class="floating-toolbar floating-toolbar--left absolute top-4 left-4 z-25 flex max-w-[calc(100%-2rem)] flex-wrap items-center gap-2"
    role="toolbar"
    aria-label="画布工具"
  >
    <div
      class="inline-flex items-center gap-0.5 rounded-xl border border-border bg-card/95 p-1 shadow-sm backdrop-blur-md"
      role="group"
      aria-label="画布操作"
    >
      <button
        :class="cn(btnBase, 'w-8 px-0')"
        :disabled="!canUndo"
        type="button"
        title="撤销 (Ctrl+Z)"
        aria-label="撤销"
        @click="$emit('undo')"
      >
        <Undo2 class="size-3.5" />
      </button>
      <button
        :class="cn(btnBase, 'w-8 px-0')"
        :disabled="!canRedo"
        type="button"
        title="重做 (Ctrl+Y / Ctrl+Shift+Z)"
        aria-label="重做"
        @click="$emit('redo')"
      >
        <Redo2 class="size-3.5" />
      </button>
      <button
        :class="btnBase"
        type="button"
        title="全览 / 居中适应全谱"
        aria-label="全览"
        @click="$emit('reset-canvas-view')"
      >
        <Maximize2 class="size-3.5" />
        全览
      </button>
      <button
        v-if="canReturnToMainBranch"
        :class="cn(btnBase, 'text-warning hover:text-warning')"
        type="button"
        title="返回父系主谱"
        aria-label="返回父系主谱"
        @click="$emit('return-main-branch')"
      >
        <CornerUpLeft class="size-3.5" />
        回主谱
      </button>
    </div>

    <div
      class="inline-flex items-center gap-0.5 rounded-xl border border-border bg-card/95 p-1 shadow-sm backdrop-blur-md"
      role="group"
      aria-label="设置与工具"
    >
      <button
        :class="cn(btnBase, layoutPanelOpen && 'tool-btn--active bg-primary text-primary-foreground shadow-2xs hover:bg-primary/90 hover:text-primary-foreground')"
        type="button"
        title="版式设置"
        :aria-pressed="layoutPanelOpen"
        @click="$emit('toggle-layout')"
      >
        <LayoutPanelLeft class="size-3.5" />
        版式
      </button>
      <button
        :class="cn(btnBase, historyOpen && 'tool-btn--active bg-primary text-primary-foreground shadow-2xs hover:bg-primary/90 hover:text-primary-foreground')"
        type="button"
        title="历史记录"
        :aria-pressed="historyOpen"
        @click="$emit('toggle-history')"
      >
        <History class="size-3.5" />
        历史
      </button>
      <button
        :class="cn(btnBase, validationOpen && 'tool-btn--active bg-primary text-primary-foreground shadow-2xs hover:bg-primary/90 hover:text-primary-foreground')"
        type="button"
        title="谱图质量校验"
        :aria-pressed="validationOpen"
        @click="$emit('toggle-validation')"
      >
        <CheckCircle2 class="size-3.5" />
        校验
      </button>
      <button
        :class="btnBase"
        type="button"
        title="推算两位成员之间的亲属称谓"
        @click="$emit('open-kinship')"
      >
        <Users class="size-3.5" />
        称谓
      </button>
    </div>
  </div>
</template>
