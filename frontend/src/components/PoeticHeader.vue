<script setup lang="ts">
/**
 * PoeticHeader — 统一 shadcn-vue 风格页头（所有工作区/管理视图共用，保证切页位置纹丝不动）
 */
defineProps<{
  eyebrow?: string
  title: string
  titleItalic?: string
  description?: string
}>()
</script>

<template>
  <header class="poetic-header mb-5 flex flex-col justify-between gap-3 border-b border-border pb-4 sm:flex-row sm:items-center">
    <div class="min-w-0">
      <h1 class="m-0 text-xl font-semibold tracking-tight text-foreground">
        {{ title }}
      </h1>
      <p v-if="description" class="mt-1 mb-0 text-xs text-muted-foreground sm:text-sm">
        {{ description }}
      </p>
    </div>
    <div v-if="$slots.extra" class="flex shrink-0 flex-wrap items-center gap-2">
      <slot name="extra" />
    </div>
  </header>
</template>
