<script setup lang="ts">
import { onBeforeUnmount, useSlots, watchEffect } from 'vue'
import { Badge } from '@/components/ui/badge'
import { useAdminHeader } from '../composables/useAdminHeader'

/**
 * PoeticHeader — 统一工作区页头桥接组件
 *
 * 在 AdminLayout 内渲染时，自动将页面标题、简洁统计徽标与主操作按钮合并进顶部栏，
 * 消除重复页头与冗长副标题占位；在独立挂载（如单元测试）时优雅退回紧凑单行页头。
 */
const props = defineProps<{
  eyebrow?: string
  title: string
  badge?: string
  titleItalic?: string
  description?: string
}>()

const slots = useSlots()
const adminHeader = useAdminHeader()
const owner = Symbol('poetic-header')

watchEffect(() => {
  if (!adminHeader) return
  adminHeader.setMeta(owner, {
    title: props.title,
    badge: props.badge ?? '',
    hasActions: Boolean(slots.extra),
  })
})

onBeforeUnmount(() => {
  adminHeader?.clearMeta(owner)
})
</script>

<template>
  <Teleport
    v-if="adminHeader && $slots.extra && adminHeader.actionsTarget.value"
    :to="adminHeader.actionsTarget.value"
  >
    <slot name="extra" />
  </Teleport>

  <header
    v-else-if="!adminHeader"
    class="poetic-header mb-4 flex flex-col justify-between gap-2.5 sm:flex-row sm:items-center"
  >
    <div class="flex min-w-0 items-center gap-2">
      <h1 class="m-0 truncate text-lg font-semibold tracking-tight text-foreground">
        {{ title }}
      </h1>
      <Badge v-if="badge" variant="secondary" size="sm" class="shrink-0 font-normal tabular-nums">
        {{ badge }}
      </Badge>
    </div>
    <div v-if="$slots.extra" class="flex shrink-0 flex-wrap items-center gap-2">
      <slot name="extra" />
    </div>
  </header>
</template>
